/**
 * Classify SQLite open failures without touching any database files.
 *
 * Corruption needs administrator recovery from a verified backup. Permission,
 * filesystem and connectivity failures are treated as temporary conditions:
 * the store stays unavailable and the same files are retried later.
 */
export const DATABASE_RECOVERY_NOTICE =
  "Existing database and journal files were preserved. Automatic recovery is disabled. Explicit administrator authorization and a verified backup are required before any database replacement or restoration.";

const CORRUPTION_RE =
  /SQLITE_CORRUPT|SQLITE_NOTADB|database disk image is malformed|malformed|not a database|file is encrypted/i;
const PERMISSION_RE =
  /SQLITE_PERM|SQLITE_READONLY|readonly database|read-only database|attempt to write a readonly|permission denied|EACCES|EPERM/i;
const CONNECTIVITY_RE =
  /SQLITE_BUSY|SQLITE_LOCKED|SQLITE_PROTOCOL|database (?:is |table is )?locked|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|ENOTCONN|ESTALE|EBUSY/i;
const FILESYSTEM_RE =
  /SQLITE_CANTOPEN|SQLITE_IOERR|SQLITE_FULL|SQLITE_NOMEM|unable to open database file|disk I\/O|no space|read-only file system|not a directory|is a directory|ENOENT|ENOTDIR|EISDIR|EIO|EROFS|ENOSPC|EMFILE|ENFILE/i;

const SQLITE_BASE_NAMES = {
  3: "SQLITE_PERM",
  5: "SQLITE_BUSY",
  6: "SQLITE_LOCKED",
  7: "SQLITE_NOMEM",
  8: "SQLITE_READONLY",
  10: "SQLITE_IOERR",
  11: "SQLITE_CORRUPT",
  13: "SQLITE_FULL",
  14: "SQLITE_CANTOPEN",
  26: "SQLITE_NOTADB",
};

/**
 * @param {unknown} error Error from `node:sqlite` or the file system.
 * @returns {{kind: "corruption"|"permission"|"filesystem"|"connectivity"|"unknown", code: string|null, errcode: number|null, codeName: string, temporary: boolean, requiresAdminAuthorization: boolean, automaticRecovery: false, originalFilesPreserved: true}}
 */
export function classifyDatabaseOpenFailure(error) {
  const message = error?.message ? String(error.message) : String(error ?? "Unknown database error");
  const errstr = error?.errstr ? String(error.errstr) : "";
  const rawCode = error?.code ? String(error.code).trim() : "";
  const rawErrcode = Number(error?.errcode);
  const errcode = Number.isFinite(rawErrcode) ? rawErrcode : null;
  const baseCode = errcode === null ? null : errcode & 0xff;
  const text = `${message} ${errstr} ${rawCode}`;
  const make = (kind, codeName, temporary, requiresAdminAuthorization) => ({
    kind,
    code: rawCode || null,
    errcode,
    codeName,
    temporary,
    requiresAdminAuthorization,
    automaticRecovery: false,
    originalFilesPreserved: true,
  });

  if (baseCode === 11 || baseCode === 26 || CORRUPTION_RE.test(text)) {
    let codeName = "SQLITE_CORRUPT";
    if (baseCode === 26 || /NOTADB|not a database/i.test(text)) codeName = "SQLITE_NOTADB";
    return make("corruption", codeName, false, true);
  }

  if (baseCode === 3 || baseCode === 8 || PERMISSION_RE.test(text)) {
    return make(
      "permission",
      baseCode === 8 || /readonly|read-only/i.test(text) ? "SQLITE_READONLY" : "SQLITE_PERM",
      true,
      false,
    );
  }

  if (baseCode === 5 || baseCode === 6 || CONNECTIVITY_RE.test(text)) {
    const codeName =
      baseCode === 6 ? "SQLITE_LOCKED" : baseCode === 5 ? "SQLITE_BUSY" : "CONNECTION_ERROR";
    return make("connectivity", codeName, true, false);
  }

  if ([7, 10, 13, 14].includes(baseCode) || FILESYSTEM_RE.test(text)) {
    const codeName = SQLITE_BASE_NAMES[baseCode] || "FILESYSTEM_ERROR";
    return make("filesystem", codeName, true, false);
  }

  // Unknown failures are never treated as corruption and never trigger
  // recovery. Retrying the same files after a cooldown is non-destructive.
  return make("unknown", "UNKNOWN_ERROR", true, false);
}
