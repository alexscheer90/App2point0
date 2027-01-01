/**
 * Administrator-authorized database restore from a verified backup.
 *
 * This script never runs automatically. It refuses to change files unless:
 *   - IMPORT_API_KEY is set in the environment (administrator authorization),
 *   - the exact confirmation phrase RESTORE_WITH_VERIFIED_BACKUP is supplied,
 *   - the backup passes PRAGMA integrity_check,
 *   - the existing database, WAL and SHM files are moved to a recovery folder.
 *
 * Stop the production service before restoring. Verify a backup first with:
 *   npm run recover:data -- --verify-backup /path/to/backup.sqlite
 * Then restore with:
 *   IMPORT_API_KEY=... npm run recover:data -- --database /var/data/mobile-maction.sqlite \
 *     --backup /var/data/backups/mobile-maction-XXXX.sqlite \
 *     --confirm RESTORE_WITH_VERIFIED_BACKUP
 */
import path from "node:path";
import {
  RECOVERY_DIRECTORY_NAME,
  RESTORE_CONFIRMATION,
  restoreVerifiedBackup,
  verifyDatabaseFile,
} from "../server/lib/databaseRecovery";

function argumentValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  if (index < 0) return undefined;
  const value = process.argv[index + 1];
  if (!value || value.startsWith("--")) return undefined;
  return value;
}

function printUsage(): void {
  console.error(
    [
      "Usage:",
      "  npm run recover:data -- --verify-backup <backup.sqlite>",
      "  IMPORT_API_KEY=<admin-key> npm run recover:data -- --backup <backup.sqlite> --confirm RESTORE_WITH_VERIFIED_BACKUP [--database <path>] [--preserve-dir <folder>]",
      "",
      "The service must be stopped before a restore. Any existing database, WAL and SHM files are preserved.",
    ].join("\n"),
  );
}

const verifyOnly = process.argv.includes("--verify-backup");
const backupArg = argumentValue("--backup") ?? argumentValue("--verify-backup");
const databaseArg = argumentValue("--database");
const confirmation = argumentValue("--confirm") ?? "";
const preserveArg = argumentValue("--preserve-dir");
const dbPath =
  databaseArg ||
  process.env.DATA_DB_PATH?.trim() ||
  path.join(process.cwd(), "data", "mobile-maction.sqlite");

if (!backupArg) {
  printUsage();
  process.exit(2);
}

if (verifyOnly) {
  const result = verifyDatabaseFile(backupArg);
  if (!result.ok) {
    console.error(`Backup verification failed: ${result.error || result.integrity}`);
    process.exit(1);
  }
  console.log(
    `Backup verified: ${result.path} (${result.sizeBytes} bytes, integrity ${result.integrity}, sha256 ${result.sha256}). No files were changed.`,
  );
  process.exit(0);
}

const adminAuthorized = Boolean(process.env.IMPORT_API_KEY?.trim());
if (!adminAuthorized) {
  console.error(
    "Administrator authorization is required. Set IMPORT_API_KEY in the environment. No files were changed.",
  );
  process.exit(1);
}
if (confirmation !== RESTORE_CONFIRMATION) {
  console.error(
    `Explicit confirmation phrase ${RESTORE_CONFIRMATION} is required. No files were changed.`,
  );
  process.exit(1);
}

try {
  const result = restoreVerifiedBackup({
    dbPath,
    backupPath: backupArg,
    adminAuthorized: true,
    confirmation,
    preserveDir: preserveArg || undefined,
  });
  console.log(`Database restored from verified backup: ${result.backupPath}`);
  console.log(`Restored database: ${result.databasePath} (integrity ${result.verification})`);
  console.log(`Preserved originals: ${result.recoveryDirectory}`);
  console.log(`Preserved file count: ${result.preservedFiles.length}`);
  console.log(`Manifest: ${result.manifestPath}`);
  console.log(`Default recovery folder name: ${RECOVERY_DIRECTORY_NAME}`);
  console.log("Start the service only after confirming the restored data is correct.");
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
