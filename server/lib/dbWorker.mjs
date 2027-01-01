/**
 * SQLite worker thread.
 *
 * Every database call runs here, off the main event loop. Requests are handled
 * one at a time in arrival order (the write queue). A busy database is retried
 * a bounded number of times with a short async backoff, so the HTTP and
 * WebSocket loops stay responsive when another process holds the write lock.
 */
import { parentPort, workerData } from "node:worker_threads";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const { DatabaseSync } = require("node:sqlite");

const dbPath = String(workerData?.dbPath ?? "");
const defaultBusyTimeoutMs = Number(workerData?.busyTimeoutMs ?? 50);
const defaultRetries = Number(workerData?.retries ?? 5);
const securityFlagRetentionDays = Number(workerData?.securityFlagRetentionDays ?? 30);
const defaultBackupDir = String(workerData?.defaultBackupDir ?? "");

let db = null;
let openError = null;
let chain = Promise.resolve();

function openDatabase(allowRecovery = true) {
  try {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    db = new DatabaseSync(dbPath);
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec(`PRAGMA busy_timeout = ${Math.max(0, defaultBusyTimeoutMs)};`);
    db.exec("PRAGMA foreign_keys = ON;");
  } catch (error) {
    openError = error instanceof Error ? error.message : String(error);
    db = null;
    // A truncated or unreadable file can remain after an interrupted write on
    // an ephemeral filesystem. Move it aside once, then start a fresh store,
    // so one bad file does not keep the whole server unavailable forever.
    const recoverable = /unable to open|SQLITE_CANTOPEN|SQLITE_NOTADB|malformed|not a database|readonly/i.test(
      openError,
    );
    if (allowRecovery && recoverable && fs.existsSync(dbPath)) {
      for (const suffix of ["", "-wal", "-shm"]) {
        try {
          fs.rmSync(`${dbPath}${suffix}`, { force: true });
        } catch {
          // The next open attempt reports the real error.
        }
      }
      openError = null;
      openDatabase(false);
    }
  }
}

function isBusy(error) {
  if (!error) return false;
  const code = Number(error.errcode ?? 0);
  if (code === 5 || code === 6) return true;
  const text = `${error.message ?? ""} ${error.errstr ?? ""}`;
  return /database (?:is |table is )?locked|SQLITE_BUSY/i.test(text);
}

function serializeError(error) {
  return {
    name: error?.name ? String(error.name) : "Error",
    message: error?.message ? String(error.message) : String(error),
    code: error?.code ? String(error.code) : "",
    errcode: error?.errcode ?? null,
    errstr: error?.errstr ? String(error.errstr) : "",
    busy: isBusy(error),
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withRetry(run, options = {}) {
  if (!db) {
    throw new Error(openError || "The durable store is not open.");
  }
  const retries = Math.max(0, Math.min(20, Number(options.retries ?? defaultRetries)));
  const busyTimeoutMs = Math.max(
    0,
    Math.min(2000, Number(options.busyTimeoutMs ?? defaultBusyTimeoutMs)),
  );
  const baseDelayMs = Math.max(1, Math.min(1000, Number(options.retryDelayMs ?? 25)));
  try {
    db.exec(`PRAGMA busy_timeout = ${busyTimeoutMs};`);
  } catch {
    // The connection is still usable even if this PRAGMA fails.
  }
  let attempt = 0;
  for (;;) {
    try {
      return run();
    } catch (error) {
      if (!isBusy(error) || attempt >= retries) throw error;
      await sleep(baseDelayMs * Math.pow(2, attempt));
      attempt += 1;
    }
  }
}

function runOne(sql, params, method) {
  const statement = db.prepare(sql);
  const values = Array.isArray(params) ? params : [];
  if (method === "get") return statement.get(...values) ?? null;
  if (method === "all") return statement.all(...values);
  const result = statement.run(...values);
  return {
    changes: Number(result.changes ?? 0),
    lastInsertRowid: Number(result.lastInsertRowid ?? 0),
  };
}

async function handle(message) {
  const options = message.options && typeof message.options === "object" ? message.options : {};
  switch (message.op) {
    case "exec":
      await withRetry(() => db.exec(String(message.sql ?? "")), options);
      return null;
    case "run":
      return withRetry(() => runOne(message.sql, message.params, "run"), options);
    case "get":
      return withRetry(() => runOne(message.sql, message.params, "get"), options);
    case "all":
      return withRetry(() => runOne(message.sql, message.params, "all"), options);
    case "transaction": {
      const statements = Array.isArray(message.statements) ? message.statements : [];
      return withRetry(() => {
        db.exec("BEGIN IMMEDIATE;");
        try {
          const results = [];
          for (const item of statements) {
            results.push(runOne(item.sql, item.params, item.method || "run"));
          }
          db.exec("COMMIT;");
          return results;
        } catch (error) {
          try {
            db.exec("ROLLBACK;");
          } catch {
            // The transaction is already closed.
          }
          throw error;
        }
      }, options);
    }
    case "backup": {
      return withRetry(() => {
        const targetDir =
          (typeof message.directory === "string" && message.directory.trim()) ||
          defaultBackupDir;
        fs.mkdirSync(targetDir, { recursive: true });
        const stamp = new Date().toISOString().replace(/[:.]/g, "-");
        const target = path.join(targetDir, `mobile-maction-${stamp}.sqlite`);
        const escaped = target.replace(/'/g, "''");
        // Expired security flags must not live on in a full backup.
        try {
          const hasFlags = db
            .prepare(
              "SELECT 1 AS found FROM sqlite_master WHERE type = 'table' AND name = 'security_flags' LIMIT 1",
            )
            .get();
          if (hasFlags) {
            const cutoff = new Date(
              Date.now() - securityFlagRetentionDays * 24 * 60 * 60 * 1000,
            ).toISOString();
            db.prepare("DELETE FROM security_flags WHERE received_at < ?").run(cutoff);
          }
        } catch {
          // A cleanup miss must not stop the backup.
        }
        db.exec(`VACUUM INTO '${escaped}'`);
        const backups = fs
          .readdirSync(targetDir)
          .filter((name) => /^mobile-maction-.*\.sqlite$/.test(name))
          .sort();
        for (const old of backups.slice(0, Math.max(0, backups.length - 7))) {
          try {
            fs.unlinkSync(path.join(targetDir, old));
          } catch {
            // Keep going; an old copy is not worth failing a backup.
          }
        }
        return { path: target, createdAt: new Date().toISOString() };
      }, options);
    }
    case "close": {
      try {
        if (db) {
          db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
          db.close();
        }
      } catch {
        // Closing a busy or already closed store is not fatal.
      }
      db = null;
      return null;
    }
    default:
      throw new Error(`Unknown database operation: ${String(message.op)}`);
  }
}

openDatabase();

parentPort.on("message", (message) => {
  // Serialize every operation. This is the write queue: a burst of writes is
  // handled in order and never overlaps on the single SQLite connection.
  if (!message || typeof message !== "object") return;
  const id = message.id;
  chain = chain
    .then(() => handle(message))
    .then((result) => {
      parentPort.postMessage({ id, ok: true, result });
    })
    .catch((error) => {
      parentPort.postMessage({ id, ok: false, error: serializeError(error) });
    });
});

parentPort.postMessage({
  type: "ready",
  ok: Boolean(db),
  error: openError,
});
