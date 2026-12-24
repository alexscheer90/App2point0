/**
 * Write one backup of the durable SQLite store (push subscriptions, alert
 * records, feed health and the recent error log).
 *
 * Run with `npm run backup:data`. Set DATA_DB_PATH to point at a database other
 * than the default in data/, and DATA_BACKUP_DIR to change the backup folder.
 */
import { closeDatabase, createDatabaseBackup, getDatabasePath } from "../server/lib/sqliteDb";

const result = await createDatabaseBackup();
await closeDatabase();

if (!result) {
  console.error(`Backup failed. Could not open or copy ${getDatabasePath()}.`);
  process.exit(1);
}

console.log(`Backup written: ${result.path}`);
