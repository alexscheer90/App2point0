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
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  DATABASE_RECOVERY_NOTICE,
  classifyDatabaseOpenFailure,
} from "./databaseFailure.mjs";

const require = createRequire(import.meta.url);
const { DatabaseSync } = require("node:sqlite");

const dbPath = String(workerData?.dbPath ?? "");
const defaultBusyTimeoutMs = Number(workerData?.busyTimeoutMs ?? 50);
const defaultRetries = Number(workerData?.retries ?? 5);
const securityFlagRetentionDays = Number(workerData?.securityFlagRetentionDays ?? 30);
const defaultBackupDir = String(workerData?.defaultBackupDir ?? "");

let db = null;
let openError = null;
let openFailure = null;
let chain = Promise.resolve();

function sanitizeOpenErrorMessage(message) {
  let text = String(message ?? "Unknown database error");
  const resolved = path.resolve(dbPath);
  text = text.split(resolved).join("<database>");
  text = text.split(path.dirname(resolved)).join("<data-directory>");
  text = text.split(dbPath).join("<database>");
  return text.slice(0, 500);
}

function sqliteError(message, errcode, errstr) {
  const error = new Error(message);
  error.code = "ERR_SQLITE_ERROR";
  error.errcode = errcode;
  error.errstr = errstr;
  return error;
}

function isQuickCheckOk(rows) {
  return (
    Array.isArray(rows) &&
    rows.length === 1 &&
    String(rows[0]?.quick_check ?? "").toLowerCase() === "ok"
  );
}

function hasWalHeader(filePath) {
  try {
    const fd = fs.openSync(filePath, "r");
    try {
      const header = Buffer.alloc(20);
      const bytes = fs.readSync(fd, header, 0, 20, 0);
      return bytes === 20 && header[18] === 2 && header[19] === 2;
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return false;
  }
}

/**
 * Check an existing database before SQLite opens it for writing. The read-only
 * immutable connection reads the file without creating or changing WAL/SHM
 * files, so a corrupt database stays byte-for-byte intact on failure.
 */
function preflightImmutable(dbStat) {
  if (dbStat.size === 0) return;
  const fd = fs.openSync(dbPath, "r");
  try {
    const header = Buffer.alloc(16);
    const bytes = fs.readSync(fd, header, 0, 16, 0);
    if (bytes < 16 || header.toString("latin1") !== "SQLite format 3\0") {
      throw sqliteError("file is not a database", 26, "file is not a database");
    }
  } finally {
    fs.closeSync(fd);
  }
  const immutableUri = `${pathToFileURL(dbPath).href}?immutable=1`;
  let check = null;
  try {
    check = new DatabaseSync(immutableUri, { readOnly: true });
    const result = check.prepare("PRAGMA quick_check").all();
    if (!isQuickCheckOk(result)) {
      throw sqliteError("database disk image is malformed", 11, "database disk image is malformed");
    }
  } finally {
    try {
      check?.close();
    } catch {
      // The read-only validation connection did not change any file.
    }
  }
}

function removeValidationDirectory(directory) {
  if (!directory) return;
  // This directory was created by this worker under the OS temporary folder.
  // It holds validation copies only; production files are never inside it.
  try {
    fs.rmSync(directory, { recursive: true, force: true });
  } catch {
    // A leftover validation copy is harmless and can be cleaned by the host.
  }
}

/**
 * When a WAL file is present, validate an exact temporary copy of the database
 * and its journal files. A corrupt WAL or database fails on the copy only.
 */
function preflightWalCopy(dbStat) {
  const walPath = `${dbPath}-wal`;
  if (!fs.existsSync(walPath)) return null;
  const validationDir = fs.mkdtempSync(path.join(os.tmpdir(), "maction-db-preflight-"));
  try {
    const copyPath = path.join(validationDir, "validation.sqlite");
    fs.copyFileSync(dbPath, copyPath);
    for (const suffix of ["-wal", "-shm"]) {
      if (fs.existsSync(`${dbPath}${suffix}`)) {
        fs.copyFileSync(`${dbPath}${suffix}`, `${copyPath}${suffix}`);
      }
    }
    let check = null;
    try {
      check = new DatabaseSync(copyPath);
      if (!hasWalHeader(copyPath)) check.exec("PRAGMA journal_mode = WAL;");
      const result = check.prepare("PRAGMA quick_check").all();
      if (!isQuickCheckOk(result)) {
        throw sqliteError("database disk image is malformed", 11, "database disk image is malformed");
      }
    } finally {
      try {
        check?.close();
      } catch {
        // Only the temporary validation copy is closed here.
      }
    }
    return validationDir;
  } catch (error) {
    removeValidationDirectory(validationDir);
    throw error;
  }
}

function openDatabase() {
  let candidate = null;
  let validationDir = null;
  try {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    let existing = null;
    try {
      existing = fs.statSync(dbPath);
    } catch (error) {
      if (!error || error.code !== "ENOENT") throw error;
    }
    if (existing) {
      if (!existing.isFile()) {
        throw sqliteError("unable to open database file", 14, "path is not a regular file");
      }
      if (existing.size > 0) preflightImmutable(existing);
      validationDir = preflightWalCopy(existing);
    }

    candidate = new DatabaseSync(dbPath);
    // An existing WAL database already has the right journal mode. Avoid an
    // unnecessary header write; new or rollback-journal stores switch to WAL.
    if (!existing || existing.size === 0 || !hasWalHeader(dbPath)) {
      candidate.exec("PRAGMA journal_mode = WAL;");
    }
    candidate.exec(`PRAGMA busy_timeout = ${Math.max(0, defaultBusyTimeoutMs)};`);
    candidate.exec("PRAGMA foreign_keys = ON;");
    db = candidate;
    candidate = null;
    openError = null;
    openFailure = null;
  } catch (error) {
    candidate = null;
    // Do not close a failed candidate or touch production WAL/SHM files here.
    // Explicit closes after certain SQLite failures removed WAL/SHM in testing;
    // the worker is terminated after reporting the failure and thread exit
    // leaves the original files intact. Recovery is always explicit and
    // administrator-authorized.
    db = null;
    openError = error instanceof Error ? error.message : String(error);
    const details = classifyDatabaseOpenFailure(error);
    openFailure = {
      ...details,
      message: sanitizeOpenErrorMessage(openError),
      notice: DATABASE_RECOVERY_NOTICE,
      detectedAt: new Date().toISOString(),
    };
  } finally {
    removeValidationDirectory(validationDir);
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
  openFailure,
});
