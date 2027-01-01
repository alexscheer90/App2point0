/**
 * Database-opening failure and safe recovery regression checks.
 *
 * - A corrupt database with existing WAL and SHM files is never deleted,
 *   moved or rewritten when the real server tries to open it.
 * - The server reports the failure classification to administrators while
 *   preserving every original file byte-for-byte.
 * - Corruption is not retried automatically on every request.
 * - Permission failures are classified separately and keep the file intact.
 * - Recovery refuses to run without administrator authorization, explicit
 *   confirmation and a verified backup.
 * - An authorized restore moves original files to a recovery folder, restores
 *   verified data and writes a manifest.
 *
 * Run with: npx tsx scripts/verify-database-recovery.ts
 */
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import {
  classifyDatabaseOpenFailure,
  DATABASE_RECOVERY_NOTICE,
} from "../server/lib/databaseFailure.mjs";
import {
  RESTORE_CONFIRMATION,
  restoreVerifiedBackup,
  verifyDatabaseFile,
} from "../server/lib/databaseRecovery";

const require = createRequire(import.meta.url);
interface SyncDatabase {
  exec(sql: string): void;
  prepare(sql: string): { run(...params: unknown[]): unknown; all(...params: unknown[]): unknown[] };
  close(): void;
}
const { DatabaseSync } = require("node:sqlite") as {
  DatabaseSync: new (location: string) => SyncDatabase;
};

const repoRoot = path.resolve(import.meta.dirname, "..");
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "maction-db-recovery-"));
const tsxBin = path.resolve(
  repoRoot,
  "node_modules",
  ".bin",
  process.platform === "win32" ? "tsx.cmd" : "tsx",
);
const children = new Set<ChildProcess>();

function jsonResponse(response: Response, body: string): any {
  try {
    return JSON.parse(body);
  } catch {
    throw new Error(`Expected JSON from ${response.url}, got: ${body.slice(0, 200)}`);
  }
}

async function requestJson(url: string, init: RequestInit = {}): Promise<any> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
  const body = await response.text();
  assert.equal(response.status, 200, `${url} returned ${response.status}: ${body.slice(0, 200)}`);
  return body ? jsonResponse(response, body) : null;
}

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      const port = typeof address === "object" && address ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });
}

function fileState(filePath: string) {
  try {
    const bytes = fs.readFileSync(filePath);
    return {
      exists: true,
      size: bytes.length,
      sha256: crypto.createHash("sha256").update(bytes).digest("hex"),
    };
  } catch {
    return { exists: false, size: 0, sha256: null };
  }
}

function databaseFileState(dbPath: string) {
  return {
    db: fileState(dbPath),
    wal: fileState(`${dbPath}-wal`),
    shm: fileState(`${dbPath}-shm`),
  };
}

interface RunningServer {
  child: ChildProcess;
  baseUrl: string;
  logs: string[];
}

async function startServer(dbPath: string, label: string): Promise<RunningServer> {
  const port = await getFreePort();
  const logs: string[] = [];
  // Run the server directly in Node so SIGTERM reaches its shutdown handler
  // instead of a tsx wrapper process.
  const child = spawn(process.execPath, ["--import", "tsx", "server/index.ts"], {
    cwd: repoRoot,
    env: {
      ...process.env,
      NODE_ENV: "development",
      HOST: "127.0.0.1",
      PORT: String(port),
      DATA_DB_PATH: dbPath,
      DATA_BACKUP_DIR: path.join(tempDir, "backups"),
      PUSH_STORE_PATH: path.join(tempDir, "push-store.json"),
      IMPORT_API_KEY: "db-recovery-admin-key",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  children.add(child);
  const collect = (chunk: Buffer) => {
    logs.push(chunk.toString());
    if (logs.length > 200) logs.shift();
  };
  child.stdout?.on("data", collect);
  child.stderr?.on("data", collect);
  let exitCode: number | null = null;
  child.once("exit", (code) => {
    exitCode = code;
  });
  const baseUrl = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    if (exitCode !== null) {
      throw new Error(`${label} server exited early (${exitCode}): ${logs.join("")}`);
    }
    try {
      const response = await fetch(`${baseUrl}/api/health`, {
        signal: AbortSignal.timeout(1500),
      });
      if (response.ok) return { child, baseUrl, logs };
    } catch {
      // Keep waiting for the server to start.
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  child.kill("SIGKILL");
  throw new Error(`${label} server did not become ready: ${logs.join("")}`);
}

function stopServer(server: RunningServer, label: string): Promise<number | null> {
  return new Promise((resolve, reject) => {
    if (server.child.exitCode !== null) {
      resolve(server.child.exitCode);
      return;
    }
    const timer = setTimeout(() => {
      server.child.kill("SIGKILL");
      reject(new Error(`${label} server did not stop within 12s: ${server.logs.join("")}`));
    }, 12_000);
    server.child.once("exit", (code) => {
      clearTimeout(timer);
      resolve(code);
    });
    server.child.kill("SIGTERM");
  });
}

/** Create a valid SQLite file with a small table of test values. */
function createValidDatabase(filePath: string, values: string[]): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const db = new DatabaseSync(filePath);
  try {
    db.exec("PRAGMA page_size = 1024; PRAGMA journal_mode = WAL; CREATE TABLE items(value TEXT);");
    for (const value of values) {
      db.prepare("INSERT INTO items(value) VALUES (?)").run(value);
    }
  } finally {
    db.close();
  }
}

try {
  // -------------------------------------------------------------------------
  // 1. Failure classification distinguishes corruption from temporary causes.
  // -------------------------------------------------------------------------
  const notAdb = classifyDatabaseOpenFailure({
    code: "ERR_SQLITE_ERROR",
    errcode: 26,
    errstr: "file is not a database",
    message: "file is not a database",
  });
  assert.equal(notAdb.kind, "corruption");
  assert.equal(notAdb.requiresAdminAuthorization, true);
  assert.equal(notAdb.temporary, false);
  assert.equal(notAdb.originalFilesPreserved, true);
  assert.equal(notAdb.automaticRecovery, false);

  const malformed = classifyDatabaseOpenFailure({
    code: "ERR_SQLITE_ERROR",
    errcode: 11,
    errstr: "database disk image is malformed",
    message: "database disk image is malformed",
  });
  assert.equal(malformed.kind, "corruption");
  assert.equal(malformed.requiresAdminAuthorization, true);

  const readonly = classifyDatabaseOpenFailure({
    code: "ERR_SQLITE_ERROR",
    errcode: 8,
    errstr: "attempt to write a readonly database",
    message: "attempt to write a readonly database",
  });
  assert.equal(readonly.kind, "permission");
  assert.equal(readonly.temporary, true);
  assert.equal(readonly.requiresAdminAuthorization, false);

  const eacces = classifyDatabaseOpenFailure({
    code: "EACCES",
    message: "EACCES: permission denied, open '/var/data/mobile-maction.sqlite'",
  });
  assert.equal(eacces.kind, "permission");
  assert.equal(eacces.temporary, true);

  const cantopen = classifyDatabaseOpenFailure({
    code: "ERR_SQLITE_ERROR",
    errcode: 14,
    errstr: "unable to open database file",
    message: "unable to open database file",
  });
  assert.equal(cantopen.kind, "filesystem");
  assert.equal(cantopen.temporary, true);

  const full = classifyDatabaseOpenFailure({ code: "ENOSPC", message: "no space left on device" });
  assert.equal(full.kind, "filesystem");
  assert.equal(full.temporary, true);

  const busy = classifyDatabaseOpenFailure({
    code: "ERR_SQLITE_ERROR",
    errcode: 5,
    errstr: "database is locked",
    message: "database is locked",
  });
  assert.equal(busy.kind, "connectivity");
  assert.equal(busy.temporary, true);

  const timedOut = classifyDatabaseOpenFailure({
    code: "ETIMEDOUT",
    message: "connection timed out",
  });
  assert.equal(timedOut.kind, "connectivity");
  assert.equal(timedOut.temporary, true);

  const unknown = classifyDatabaseOpenFailure(new Error("unexpected condition"));
  assert.equal(unknown.kind, "unknown");
  assert.equal(unknown.originalFilesPreserved, true);
  assert.equal(unknown.automaticRecovery, false);
  assert.match(DATABASE_RECOVERY_NOTICE, /preserved/i);
  assert.match(DATABASE_RECOVERY_NOTICE, /Automatic recovery is disabled/);
  console.log("ok - open failures distinguish corruption, permission, filesystem and connectivity");

  // -------------------------------------------------------------------------
  // 2. Real server startup on a malformed database: no file loss or change.
  // -------------------------------------------------------------------------
  const corruptPath = path.join(tempDir, "corrupt-live.sqlite");
  createValidDatabase(corruptPath, ["live-row"]);
  const corruptBytes = fs.readFileSync(corruptPath);
  for (let index = 100; index < Math.min(800, corruptBytes.length); index += 1) {
    corruptBytes[index] = 0x41;
  }
  fs.writeFileSync(corruptPath, corruptBytes);
  fs.writeFileSync(`${corruptPath}-wal`, "WAL-ORIGINAL-SENTINEL-BYTES");
  fs.writeFileSync(`${corruptPath}-shm`, "SHM-ORIGINAL-SENTINEL");
  const beforeCorrupt = databaseFileState(corruptPath);
  assert.equal(beforeCorrupt.db.exists, true);
  assert.equal(beforeCorrupt.wal.exists, true);
  assert.equal(beforeCorrupt.shm.exists, true);

  const corruptServer = await startServer(corruptPath, "corrupt");
  let corruptExit: number | null = null;
  try {
    const health = await requestJson(`${corruptServer.baseUrl}/api/health`);
    assert.equal(health.ok, true, "health answers while the database is unavailable");
    assert.equal(health.storage?.durable, false);
    assert.equal(health.storage?.failureKind, "corruption");
    assert.equal(health.storage?.automaticRecovery, false);
    assert.equal(health.storage?.recoveryRequired, true);
    assert.equal(health.bootCount, null);
    assert.equal(typeof health.startupMs, "number");

    const diagnostics = await requestJson(`${corruptServer.baseUrl}/api/operations/diagnostics`, {
      headers: { Authorization: "Bearer db-recovery-admin-key" },
    });
    assert.equal(diagnostics.storage?.durable, false);
    assert.equal(diagnostics.storage?.openFailure?.kind, "corruption");
    assert.equal(diagnostics.storage?.openFailure?.codeName, "SQLITE_CORRUPT");
    assert.equal(diagnostics.storage?.openFailure?.temporary, false);
    assert.equal(diagnostics.storage?.openFailure?.requiresAdminAuthorization, true);
    assert.equal(diagnostics.storage?.openFailure?.automaticRecovery, false);
    assert.equal(diagnostics.storage?.openFailure?.originalFilesPreserved, true);
    assert.equal(diagnostics.storage?.openFailure?.attempts, 1);
    assert.match(String(diagnostics.storage?.openFailure?.notice), /Explicit administrator authorization/);
    assert.equal(diagnostics.storage?.recovery?.automaticRecovery, false);
    assert.equal(diagnostics.storage?.recovery?.originalFilesPreserved, true);
    assert.equal(diagnostics.storage?.recovery?.requiresAdminAuthorization, true);

    // Repeated requests and diagnostics must not retry or touch corrupt files.
    await requestJson(`${corruptServer.baseUrl}/api/status`);
    const diagnosticsAgain = await requestJson(
      `${corruptServer.baseUrl}/api/operations/diagnostics`,
      { headers: { Authorization: "Bearer db-recovery-admin-key" } },
    );
    assert.equal(
      diagnosticsAgain.storage?.openFailure?.attempts,
      1,
      "corruption is not retried automatically on every request",
    );
    assert.deepEqual(
      databaseFileState(corruptPath),
      beforeCorrupt,
      "database, WAL and SHM are byte-for-byte unchanged during failed startup and requests",
    );
    const logs = corruptServer.logs.join("");
    assert.match(logs, /ADMIN ALERT/);
    assert.match(logs, /corruption\/SQLITE_CORRUPT/);
    assert.match(logs, /Existing database and journal files were preserved/);
  } finally {
    corruptExit = await stopServer(corruptServer, "corrupt");
  }
  assert.equal(corruptExit, 0, "server shuts down cleanly with an unavailable database");
  assert.deepEqual(
    databaseFileState(corruptPath),
    beforeCorrupt,
    "database, WAL and SHM are unchanged after shutdown",
  );
  console.log("ok - corrupt database keeps its original database, WAL and SHM files intact");

  // -------------------------------------------------------------------------
  // 2b. A healthy database with uncheckpointed WAL data still opens normally
  //     after unsafe preflight validation (the copy check must not reject it).
  // -------------------------------------------------------------------------
  const walPath = path.join(tempDir, "live-wal.sqlite");
  // Exit without closing SQLite so the inserted row stays in an uncheckpointed WAL.
  const seed = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      [
        "import { createRequire } from 'node:module';",
        "const require = createRequire('file:///');",
        "const { DatabaseSync } = require('node:sqlite');",
        "const target = process.argv[1];",
        "const db = new DatabaseSync(target);",
        "db.exec(\"PRAGMA page_size = 1024; PRAGMA journal_mode = WAL; CREATE TABLE items(value TEXT); INSERT INTO items VALUES ('wal-uncheckpointed-row');\");",
        "process.exit(0);",
      ].join("\n"),
      walPath,
    ],
    { cwd: repoRoot, encoding: "utf8" },
  );
  assert.equal(seed.status, 0, `could not seed live WAL: ${seed.stderr}`);
  assert.equal(fs.existsSync(walPath), true, "seeded WAL database exists");
  assert.equal(fs.existsSync(`${walPath}-wal`), true, "uncheckpointed WAL file exists before startup");
  const walServer = await startServer(walPath, "live-wal");
  try {
    const health = await requestJson(`${walServer.baseUrl}/api/health`);
    assert.equal(health.storage?.durable, true, "a healthy WAL database opens successfully");
    assert.equal(health.bootCount, 1);
  } finally {
    const exitCode = await stopServer(walServer, "live-wal");
    assert.equal(exitCode, 0);
  }
  const walDb = new DatabaseSync(walPath);
  try {
    const rows = walDb.prepare("SELECT value FROM items").all() as Array<{ value: string }>;
    assert.ok(
      rows.some((row) => row.value === "wal-uncheckpointed-row"),
      "uncheckpointed WAL data survives the preflight copy check and server restart",
    );
  } finally {
    walDb.close();
  }
  console.log("ok - healthy database with a live WAL opens normally and keeps its data");

  // -------------------------------------------------------------------------
  // 3. Permission failure is classified separately and preserves the file.
  // -------------------------------------------------------------------------
  const permissionPath = path.join(tempDir, "permission-live.sqlite");
  createValidDatabase(permissionPath, ["permission-row"]);
  const beforePermission = fileState(permissionPath);
  const beforePermissionMtime = fs.statSync(permissionPath).mtimeMs;
  if (typeof process.getuid === "function" && process.getuid() !== 0) {
    fs.chmodSync(permissionPath, 0o000);
    let permissionExit: number | null = null;
    try {
      const permissionServer = await startServer(permissionPath, "permission");
      try {
        const health = await requestJson(`${permissionServer.baseUrl}/api/health`);
        assert.equal(health.storage?.durable, false);
        assert.equal(health.storage?.failureKind, "permission");
        const diagnostics = await requestJson(
          `${permissionServer.baseUrl}/api/operations/diagnostics`,
          { headers: { Authorization: "Bearer db-recovery-admin-key" } },
        );
        assert.equal(diagnostics.storage?.openFailure?.kind, "permission");
        assert.equal(diagnostics.storage?.openFailure?.temporary, true);
        assert.equal(diagnostics.storage?.openFailure?.requiresAdminAuthorization, false);
        assert.equal(diagnostics.storage?.openFailure?.originalFilesPreserved, true);
        const lockedStat = fs.statSync(permissionPath);
        assert.equal(lockedStat.isFile(), true, "an unreadable database file still exists");
        assert.equal(lockedStat.size, beforePermission.size, "the unreadable database size is unchanged");
        assert.equal(lockedStat.mtimeMs, beforePermissionMtime, "the unreadable database was not rewritten");
      } finally {
        permissionExit = await stopServer(permissionServer, "permission");
      }
    } finally {
      fs.chmodSync(permissionPath, 0o600);
    }
    assert.equal(permissionExit, 0);
    assert.deepEqual(fileState(permissionPath), beforePermission);
    console.log("ok - permission failure is temporary and preserves the database file");
  } else {
    console.log("ok - permission classification checked; integration skipped as root");
  }

  // -------------------------------------------------------------------------
  // 4. Authorized recovery requires auth, confirmation and a verified backup.
  // -------------------------------------------------------------------------
  const recoveryDir = path.join(tempDir, "recovery-tests");
  fs.mkdirSync(recoveryDir, { recursive: true });
  const sourcePath = path.join(recoveryDir, "source.sqlite");
  createValidDatabase(sourcePath, ["safe-subscription", "safe-live-activity", "safe-sports-cache"]);
  const backupPath = path.join(recoveryDir, "verified-backup.sqlite");
  fs.copyFileSync(sourcePath, backupPath);
  const backupState = fileState(backupPath);
  const backupVerification = verifyDatabaseFile(backupPath);
  assert.equal(backupVerification.ok, true, "the backup passes integrity verification");
  assert.equal(backupVerification.integrity, "ok");

  const liveDir = path.join(recoveryDir, "live");
  fs.mkdirSync(liveDir, { recursive: true });
  const livePath = path.join(liveDir, "live.sqlite");
  fs.writeFileSync(livePath, "corrupt production database bytes");
  fs.writeFileSync(`${livePath}-wal`, "ORIGINAL-WAL-CONTENT-123456");
  fs.writeFileSync(`${livePath}-shm`, "ORIGINAL-SHM-CONTENT");
  const beforeRecovery = databaseFileState(livePath);
  const preserveDir = path.join(liveDir, "recovery");

  assert.throws(
    () =>
      restoreVerifiedBackup({
        dbPath: livePath,
        backupPath,
        adminAuthorized: false,
        confirmation: RESTORE_CONFIRMATION,
        preserveDir,
      }),
    /Administrator authorization is required/,
  );
  assert.throws(
    () =>
      restoreVerifiedBackup({
        dbPath: livePath,
        backupPath,
        adminAuthorized: true,
        confirmation: "RESTORE",
        preserveDir,
      }),
    /confirmation phrase/,
  );
  assert.deepEqual(
    databaseFileState(livePath),
    beforeRecovery,
    "unauthorized calls do not change any file",
  );
  assert.equal(fs.existsSync(preserveDir), false, "unauthorized calls create no recovery folder");

  const badBackupPath = path.join(recoveryDir, "bad-backup.sqlite");
  fs.writeFileSync(badBackupPath, "not a valid backup");
  assert.throws(
    () =>
      restoreVerifiedBackup({
        dbPath: livePath,
        backupPath: badBackupPath,
        adminAuthorized: true,
        confirmation: RESTORE_CONFIRMATION,
        preserveDir,
      }),
    /Backup verification failed/,
  );
  assert.deepEqual(
    databaseFileState(livePath),
    beforeRecovery,
    "a failed backup check does not change any original file",
  );
  assert.equal(fs.existsSync(preserveDir), false);

  // CLI refuses without IMPORT_API_KEY, then succeeds with explicit auth.
  const cliBaseEnv = { ...process.env };
  delete cliBaseEnv.IMPORT_API_KEY;
  const cliNoAuth = spawnSync(
    tsxBin,
    [
      "scripts/recover-database.ts",
      "--database",
      livePath,
      "--backup",
      backupPath,
      "--confirm",
      RESTORE_CONFIRMATION,
      "--preserve-dir",
      preserveDir,
    ],
    { cwd: repoRoot, env: cliBaseEnv, encoding: "utf8" },
  );
  assert.notEqual(cliNoAuth.status, 0, "CLI refuses without administrator authorization");
  assert.match(`${cliNoAuth.stdout}${cliNoAuth.stderr}`, /Administrator authorization is required/);
  assert.deepEqual(databaseFileState(livePath), beforeRecovery);

  const verifyCli = spawnSync(
    tsxBin,
    ["scripts/recover-database.ts", "--verify-backup", backupPath],
    { cwd: repoRoot, env: cliBaseEnv, encoding: "utf8" },
  );
  assert.equal(verifyCli.status, 0, `verify CLI failed: ${verifyCli.stderr}`);
  assert.match(verifyCli.stdout, /No files were changed/);

  const cliRestore = spawnSync(
    tsxBin,
    [
      "scripts/recover-database.ts",
      "--database",
      livePath,
      "--backup",
      backupPath,
      "--confirm",
      RESTORE_CONFIRMATION,
      "--preserve-dir",
      preserveDir,
    ],
    {
      cwd: repoRoot,
      env: { ...process.env, IMPORT_API_KEY: "recovery-admin-key" },
      encoding: "utf8",
    },
  );
  assert.equal(cliRestore.status, 0, `authorized restore failed: ${cliRestore.stdout}${cliRestore.stderr}`);
  assert.match(cliRestore.stdout, /Database restored from verified backup/);

  const restoredVerification = verifyDatabaseFile(livePath);
  assert.equal(restoredVerification.ok, true, "the restored database passes integrity verification");
  const restoredDb = new DatabaseSync(livePath);
  try {
    const rows = restoredDb.prepare("SELECT value FROM items ORDER BY rowid").all() as Array<{
      value: string;
    }>;
    assert.deepEqual(
      rows.map((row) => row.value),
      ["safe-subscription", "safe-live-activity", "safe-sports-cache"],
      "the restored database contains the verified backup rows",
    );
  } finally {
    restoredDb.close();
  }

  assert.equal(fs.existsSync(`${livePath}-wal`), false, "old WAL is not left beside the restored file");
  assert.equal(fs.existsSync(`${livePath}-shm`), false, "old SHM is not left beside the restored file");
  assert.deepEqual(fileState(backupPath), backupState, "the backup file is unchanged");

  const recoveryFolders = fs.readdirSync(preserveDir).filter((name) =>
    fs.statSync(path.join(preserveDir, name)).isDirectory(),
  );
  assert.equal(recoveryFolders.length, 1, "one recovery snapshot folder is created");
  const snapshotDir = path.join(preserveDir, recoveryFolders[0]);
  const manifest = JSON.parse(fs.readFileSync(path.join(snapshotDir, "manifest.json"), "utf8"));
  assert.equal(manifest.action, "restore_verified_backup");
  assert.equal(manifest.restored, true);
  assert.equal(manifest.verification, "PRAGMA integrity_check: ok");
  assert.equal(manifest.authorization?.administratorAuthorized, true);
  assert.equal(manifest.preservedFiles?.length, 3, "database, WAL and SHM are preserved");
  assert.equal(manifest.backupSha256, backupState.sha256);

  const preservedDb = fileState(path.join(snapshotDir, "live.sqlite"));
  const preservedWal = fileState(path.join(snapshotDir, "live.sqlite-wal"));
  const preservedShm = fileState(path.join(snapshotDir, "live.sqlite-shm"));
  assert.equal(preservedDb.sha256, beforeRecovery.db.sha256, "original database bytes are preserved");
  assert.equal(preservedWal.sha256, beforeRecovery.wal.sha256, "original WAL bytes are preserved");
  assert.equal(preservedShm.sha256, beforeRecovery.shm.sha256, "original SHM bytes are preserved");
  console.log("ok - authorized restore requires admin confirmation and preserves all original files");

  console.log("All database recovery regression checks passed.");
} finally {
  for (const child of children) {
    if (child.exitCode === null) {
      try {
        child.kill("SIGKILL");
      } catch {
        // The child already stopped.
      }
    }
  }
  fs.rmSync(tempDir, { recursive: true, force: true });
}
