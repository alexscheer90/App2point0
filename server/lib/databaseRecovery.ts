/**
 * Administrator-authorized, non-destructive database recovery.
 *
 * Nothing in this file runs automatically. A restore requires:
 *   1. explicit administrator authorization (IMPORT_API_KEY in the CLI),
 *   2. the exact confirmation phrase RESTORE_WITH_VERIFIED_BACKUP,
 *   3. a backup that passes SQLite integrity verification,
 *   4. a verified recovery snapshot of the existing database and journal
 *      files before any original file is moved.
 *
 * Original files are moved into a private recovery directory, never deleted.
 * The restored copy is staged and verified before original files are touched.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
interface SyncStatement {
  all(...params: unknown[]): unknown[];
  get(...params: unknown[]): unknown;
  run(...params: unknown[]): unknown;
}
interface SyncDatabase {
  prepare(sql: string): SyncStatement;
  exec(sql: string): void;
  close(): void;
}
const { DatabaseSync } = require("node:sqlite") as {
  DatabaseSync: new (location: string, options?: { readOnly?: boolean }) => SyncDatabase;
};

export const RESTORE_CONFIRMATION = "RESTORE_WITH_VERIFIED_BACKUP";
export const RECOVERY_DIRECTORY_NAME = "recovery";

export class DatabaseRecoveryAuthorizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatabaseRecoveryAuthorizationError";
  }
}

export class DatabaseBackupVerificationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatabaseBackupVerificationError";
  }
}

export interface VerifiedDatabaseFile {
  ok: boolean;
  path: string;
  integrity: string;
  sizeBytes: number;
  sha256: string | null;
  error?: string;
}

export interface PreservedDatabaseFile {
  name: string;
  originalPath: string;
  preservedPath: string;
  sizeBytes: number;
  sha256: string;
}

export interface DatabaseRestoreResult {
  restoredAt: string;
  databasePath: string;
  backupPath: string;
  backupSha256: string;
  backupSizeBytes: number;
  recoveryDirectory: string;
  manifestPath: string;
  preservedFiles: PreservedDatabaseFile[];
  verification: string;
}

export interface RestoreVerifiedBackupOptions {
  dbPath: string;
  backupPath: string;
  /** Set only by an explicit administrator action. Never inferred. */
  adminAuthorized: boolean;
  /** Must equal RESTORE_WITH_VERIFIED_BACKUP. */
  confirmation: string;
  /** Optional parent folder for the preserved original files. */
  preserveDir?: string;
}

export function sha256File(filePath: string): string {
  const hash = crypto.createHash("sha256");
  const fd = fs.openSync(filePath, "r");
  try {
    const buffer = Buffer.allocUnsafe(1024 * 1024);
    for (;;) {
      const bytes = fs.readSync(fd, buffer, 0, buffer.length, null);
      if (bytes <= 0) break;
      hash.update(buffer.subarray(0, bytes));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest("hex");
}

function fsyncFile(filePath: string): void {
  const fd = fs.openSync(filePath, "r");
  try {
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

function readOnlyImmutableUrl(filePath: string): string {
  return `${pathToFileURL(path.resolve(filePath)).href}?immutable=1`;
}

/**
 * Verify that one SQLite file passes PRAGMA integrity_check. This opens the
 * file read-only and immutable, so verification never creates or changes
 * journal files next to the backup.
 */
export function verifyDatabaseFile(filePath: string): VerifiedDatabaseFile {
  const resolved = path.resolve(filePath);
  let sizeBytes = 0;
  let sha256: string | null = null;
  try {
    const stat = fs.statSync(resolved);
    if (!stat.isFile()) {
      return {
        ok: false,
        path: resolved,
        integrity: "not a regular file",
        sizeBytes: 0,
        sha256: null,
        error: "The backup path is not a regular file.",
      };
    }
    sizeBytes = stat.size;
    if (sizeBytes === 0) {
      return {
        ok: false,
        path: resolved,
        integrity: "empty file",
        sizeBytes,
        sha256: null,
        error: "The database file is empty.",
      };
    }
    const walPath = `${resolved}-wal`;
    if (fs.existsSync(walPath) && fs.statSync(walPath).size > 0) {
      return {
        ok: false,
        path: resolved,
        integrity: "uncheckpointed WAL present",
        sizeBytes,
        sha256: null,
        error:
          "Use a single consistent backup file (for example from `npm run backup:data`). A file with a separate WAL is not accepted.",
      };
    }
    sha256 = sha256File(resolved);
    let check: SyncDatabase | null = null;
    try {
      check = new DatabaseSync(readOnlyImmutableUrl(resolved), { readOnly: true });
      const rows = check.prepare("PRAGMA integrity_check").all() as Array<Record<string, unknown>>;
      const first = rows[0] ? String(Object.values(rows[0])[0] ?? "") : "";
      if (rows.length !== 1 || first.toLowerCase() !== "ok") {
        const details = rows
          .slice(0, 3)
          .map((row) => String(Object.values(row)[0] ?? ""))
          .join("; ");
        return {
          ok: false,
          path: resolved,
          integrity: "failed",
          sizeBytes,
          sha256,
          error: `SQLite integrity_check failed${details ? `: ${details}` : ""}.`,
        };
      }
      return { ok: true, path: resolved, integrity: "ok", sizeBytes, sha256 };
    } finally {
      try {
        check?.close();
      } catch {
        // The read-only immutable check does not change the verified file.
      }
    }
  } catch (error) {
    return {
      ok: false,
      path: resolved,
      integrity: "error",
      sizeBytes,
      sha256,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

function createUniqueRecoveryDirectory(dbPath: string, preserveDir?: string): string {
  const parent = preserveDir
    ? path.resolve(preserveDir)
    : path.join(path.dirname(dbPath), RECOVERY_DIRECTORY_NAME);
  fs.mkdirSync(parent, { recursive: true, mode: 0o700 });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const candidate = path.join(parent, attempt === 0 ? stamp : `${stamp}-${attempt}`);
    try {
      fs.mkdirSync(candidate, { mode: 0o700 });
      return candidate;
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code !== "EEXIST") throw error;
    }
  }
  throw new Error("Could not create a unique recovery directory.");
}

function writeManifest(manifestPath: string, data: unknown): void {
  fs.writeFileSync(manifestPath, `${JSON.stringify(data, null, 2)}\n`, {
    encoding: "utf8",
    flag: "wx",
    mode: 0o600,
  });
  fsyncFile(manifestPath);
}

/**
 * Restore one verified backup after explicit administrator authorization.
 * Existing database, WAL and SHM files are preserved in a timestamped folder.
 */
export function restoreVerifiedBackup(options: RestoreVerifiedBackupOptions): DatabaseRestoreResult {
  if (options.adminAuthorized !== true) {
    throw new DatabaseRecoveryAuthorizationError(
      "Administrator authorization is required. Set IMPORT_API_KEY in the environment. No files were changed.",
    );
  }
  if (options.confirmation !== RESTORE_CONFIRMATION) {
    throw new DatabaseRecoveryAuthorizationError(
      `Explicit confirmation phrase ${RESTORE_CONFIRMATION} is required. No files were changed.`,
    );
  }

  const dbPath = path.resolve(options.dbPath);
  const backupPath = path.resolve(options.backupPath);
  if (!options.dbPath || !options.backupPath) {
    throw new Error("Both the database path and backup path are required. No files were changed.");
  }
  if (dbPath === backupPath) {
    throw new DatabaseBackupVerificationError("The backup path must differ from the database path.");
  }
  const databaseDir = path.dirname(dbPath);
  let dirStat: fs.Stats;
  try {
    dirStat = fs.statSync(databaseDir);
  } catch {
    throw new Error(`Database directory does not exist: ${databaseDir}. No files were changed.`);
  }
  if (!dirStat.isDirectory()) {
    throw new Error(`Database directory is not a folder: ${databaseDir}. No files were changed.`);
  }

  const backupCheck = verifyDatabaseFile(backupPath);
  if (!backupCheck.ok || !backupCheck.sha256) {
    throw new DatabaseBackupVerificationError(
      `Backup verification failed: ${backupCheck.error || backupCheck.integrity}. No files were changed.`,
    );
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const suffixList = ["", "-wal", "-shm"];
  const originals: Array<{ suffix: string; originalPath: string; stat: fs.Stats; sha256: string }> = [];
  for (const suffix of suffixList) {
    const originalPath = `${dbPath}${suffix}`;
    let stat: fs.Stats;
    try {
      stat = fs.statSync(originalPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === "ENOENT") continue;
      throw error;
    }
    if (!stat.isFile()) {
      throw new Error(`Refusing to move a non-file database entry: ${originalPath}. No files were changed.`);
    }
    originals.push({ suffix, originalPath, stat, sha256: sha256File(originalPath) });
  }

  // Stage and verify the backup next to the database before touching originals.
  const stagedPath = path.join(databaseDir, `.${path.basename(dbPath)}.restore-${stamp}.tmp`);
  try {
    fs.copyFileSync(backupPath, stagedPath, fs.constants.COPYFILE_EXCL);
    fsyncFile(stagedPath);
    const stagedCheck = verifyDatabaseFile(stagedPath);
    if (!stagedCheck.ok || stagedCheck.sha256 !== backupCheck.sha256) {
      throw new DatabaseBackupVerificationError(
        `The staged backup did not verify: ${stagedCheck.error || "checksum mismatch"}. No original files were changed.`,
      );
    }
  } catch (error) {
    try {
      fs.rmSync(stagedPath, { force: true });
    } catch {
      // The staged temporary file belongs to this operation.
    }
    if (error instanceof DatabaseBackupVerificationError) throw error;
    throw new DatabaseBackupVerificationError(
      `Could not stage the backup: ${error instanceof Error ? error.message : String(error)}. No original files were changed.`,
    );
  }

  let recoveryDirectory: string | null = null;
  const movedOriginals: Array<{ originalPath: string; preservedPath: string }> = [];
  const preservedFiles: PreservedDatabaseFile[] = [];
  let manifestPath = "";
  try {
    recoveryDirectory = createUniqueRecoveryDirectory(dbPath, options.preserveDir);
    manifestPath = path.join(recoveryDirectory, "manifest.json");

    // Move (never delete) original files into the recovery directory.
    for (const original of originals) {
      const preservedPath = path.join(recoveryDirectory, path.basename(original.originalPath));
      fs.renameSync(original.originalPath, preservedPath);
      movedOriginals.push({ originalPath: original.originalPath, preservedPath });
      const movedSha = sha256File(preservedPath);
      if (movedSha !== original.sha256) {
        throw new Error("Preserved file checksum changed while moving it.");
      }
      preservedFiles.push({
        name: path.basename(original.originalPath),
        originalPath: original.originalPath,
        preservedPath,
        sizeBytes: original.stat.size,
        sha256: original.sha256,
      });
    }

    writeManifest(manifestPath, {
      action: "restore_verified_backup",
      startedAt: new Date().toISOString(),
      databaseFileName: path.basename(dbPath),
      backupFileName: path.basename(backupPath),
      backupSha256: backupCheck.sha256,
      backupSizeBytes: backupCheck.sizeBytes,
      verification: "PRAGMA integrity_check: ok",
      authorization: {
        administratorAuthorized: true,
        confirmation: RESTORE_CONFIRMATION,
        method: "IMPORT_API_KEY environment and explicit confirmation phrase",
      },
      preservedFiles,
      restored: false,
    });

    // Atomically put the pre-verified staged copy in place.
    fs.renameSync(stagedPath, dbPath);
    const restoredCheck = verifyDatabaseFile(dbPath);
    if (!restoredCheck.ok) {
      throw new Error(
        `Restored database failed verification: ${restoredCheck.error || restoredCheck.integrity}`,
      );
    }

    fs.writeFileSync(
      manifestPath,
      `${JSON.stringify(
        {
          action: "restore_verified_backup",
          completedAt: new Date().toISOString(),
          databaseFileName: path.basename(dbPath),
          backupFileName: path.basename(backupPath),
          backupSha256: backupCheck.sha256,
          backupSizeBytes: backupCheck.sizeBytes,
          verification: "PRAGMA integrity_check: ok",
          authorization: {
            administratorAuthorized: true,
            confirmation: RESTORE_CONFIRMATION,
            method: "IMPORT_API_KEY environment and explicit confirmation phrase",
          },
          preservedFiles,
          restored: true,
        },
        null,
        2,
      )}\n`,
      { encoding: "utf8", mode: 0o600 },
    );
    fsyncFile(manifestPath);
    fsyncFile(dbPath);

    return {
      restoredAt: new Date().toISOString(),
      databasePath: dbPath,
      backupPath,
      backupSha256: backupCheck.sha256,
      backupSizeBytes: backupCheck.sizeBytes,
      recoveryDirectory,
      manifestPath,
      preservedFiles,
      verification: "PRAGMA integrity_check: ok",
    };
  } catch (error) {
    // Roll back so original production files remain in place if anything
    // failed after they were moved. The staged copy is never deleted if it
    // may hold data; only an unused temporary file is removed.
    try {
      if (fs.existsSync(dbPath) && recoveredIsRestoredCopy(dbPath, backupCheck.sha256)) {
        const failedDir = recoveryDirectory ?? createUniqueRecoveryDirectory(dbPath, options.preserveDir);
        fs.renameSync(dbPath, path.join(failedDir, "failed-restored-copy.sqlite"));
      }
    } catch {
      // Keep going with rollback of preserved originals.
    }
    for (const moved of movedOriginals.reverse()) {
      try {
        if (fs.existsSync(moved.preservedPath) && !fs.existsSync(moved.originalPath)) {
          fs.renameSync(moved.preservedPath, moved.originalPath);
        }
      } catch {
        // The preserved copy remains in the recovery folder for manual recovery.
      }
    }
    try {
      if (fs.existsSync(stagedPath)) fs.rmSync(stagedPath, { force: true });
    } catch {
      // The staged temporary file belongs to this operation.
    }
    throw error;
  }
}

function recoveredIsRestoredCopy(dbPath: string, backupSha256: string): boolean {
  try {
    return sha256File(dbPath) === backupSha256;
  } catch {
    return false;
  }
}
