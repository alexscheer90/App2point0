import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {
  dbAll,
  dbExec,
  dbGet,
  dbRun,
  dbTransaction,
  getDatabaseGeneration,
  getDatabasePath,
} from "./sqliteDb";

/**
 * Short-lived deletion markers for installations.
 *
 * A successful privacy deletion records a hash of the installation key in the
 * database and in a small sidecar file next to the database. A stale or
 * in-flight registration that still carries the old key is then ignored
 * instead of recreating a deleted subscription, beta row or Live Activity.
 *
 * The sidecar file survives a manual restore of an older database backup
 * because that procedure replaces the SQLite file, not its directory. On
 * startup, rows in a restored copy whose key matches a marker are removed.
 *
 * Markers expire after 120 days, matching the longest-lived deleted usage data.
 * The database holds only a one-way hash. The sidecar holds the same hash
 * alongside the deletion time, never a secret, push token or beta ID.
 */

const MARKER_RETENTION_MS = 120 * 24 * 60 * 60 * 1000;
const SIDECAR_FILENAME = "installation-deletions.jsonl";
let schemaPromise: Promise<void> | null = null;
let schemaGeneration = -1;

const sidecarMarkers = new Map<string, number>();
let loadedSidecarPath: string | null = null;
let sidecarChain: Promise<void> = Promise.resolve();

function markerKey(installKey: string): string {
  return crypto
    .createHash("sha256")
    .update(`mobile-maction-deleted-install:v1:${installKey}`)
    .digest("hex");
}

function sidecarPath(): string {
  return path.join(path.dirname(getDatabasePath()), SIDECAR_FILENAME);
}

function pruneMarkerMap(now = Date.now()): number {
  const cutoff = now - MARKER_RETENTION_MS;
  let removed = 0;
  for (const [hash, deletedAt] of Array.from(sidecarMarkers.entries())) {
    if (deletedAt < cutoff) {
      sidecarMarkers.delete(hash);
      removed += 1;
    }
  }
  return removed;
}

async function rewriteSidecar(): Promise<void> {
  const file = sidecarPath();
  const lines = Array.from(sidecarMarkers.entries()).map(([hash, at]) =>
    JSON.stringify({ hash, at: new Date(at).toISOString() }),
  );
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(temp, lines.length > 0 ? `${lines.join("\n")}\n` : "", {
    mode: 0o600,
  });
  await fs.rename(temp, file);
}

async function loadSidecar(): Promise<void> {
  const file = sidecarPath();
  const now = Date.now();
  if (loadedSidecarPath !== file) {
    sidecarMarkers.clear();
    loadedSidecarPath = file;
  }
  let changed = pruneMarkerMap(now) > 0;
  try {
    const raw = await fs.readFile(file, "utf8").catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return "";
      throw error;
    });
    for (const line of raw.split("\n")) {
      if (!line.trim()) continue;
      try {
        const parsed = JSON.parse(line) as { hash?: unknown; at?: unknown };
        const hash = typeof parsed.hash === "string" ? parsed.hash : "";
        const at = typeof parsed.at === "string" ? Date.parse(parsed.at) : NaN;
        if (!/^[a-f0-9]{64}$/.test(hash) || !Number.isFinite(at)) continue;
        if (at < now - MARKER_RETENTION_MS) {
          changed = true;
          continue;
        }
        if (!sidecarMarkers.has(hash)) {
          sidecarMarkers.set(hash, at);
          changed = true;
        }
      } catch {
        // Ignore a damaged line.
      }
    }
    if (changed) {
      await new Promise<void>((resolve) => {
        sidecarChain = sidecarChain.then(rewriteSidecar).catch(() => {}).finally(resolve);
      });
    }
  } catch {
    // A sidecar read fault falls back to the database marker table.
  }
}

async function ensureSchema(): Promise<void> {
  const generation = getDatabaseGeneration();
  if (!schemaPromise || schemaGeneration !== generation) {
    schemaGeneration = generation;
    schemaPromise = (async () => {
      await dbExec(`
        CREATE TABLE IF NOT EXISTS installation_deletions (
          install_key_hash TEXT PRIMARY KEY,
          deleted_at TEXT NOT NULL
        );
      `);
      await dbExec(
        "CREATE INDEX IF NOT EXISTS idx_installation_deletions_deleted_at ON installation_deletions (deleted_at)",
      );
    })().catch((error) => {
      schemaPromise = null;
      throw error;
    });
  }
  await schemaPromise;
}

/** True when this installation key was deleted recently. Never throws. */
export async function isInstallationDeleted(installKey: string): Promise<boolean> {
  if (!/^[a-f0-9]{64}$/.test(installKey)) return false;
  const hash = markerKey(installKey);
  try {
    await loadSidecar();
    if (sidecarMarkers.has(hash)) return true;
  } catch {
    // Fall through to the database marker.
  }
  try {
    await ensureSchema();
    const row = await dbGet<{ found: number }>(
      "SELECT 1 AS found FROM installation_deletions WHERE install_key_hash = ?",
      [hash],
    );
    return Boolean(row);
  } catch {
    // If the store cannot answer, do not treat the installation as deleted.
    return false;
  }
}

/** Record a successful deletion. Stores only one-way markers. */
export async function markInstallationDeleted(installKey: string): Promise<void> {
  if (!/^[a-f0-9]{64}$/.test(installKey)) return;
  const hash = markerKey(installKey);
  const now = new Date();
  const cutoff = new Date(now.getTime() - MARKER_RETENTION_MS).toISOString();
  await ensureSchema();
  await dbTransaction(
    [
      { sql: "DELETE FROM installation_deletions WHERE deleted_at < ?", params: [cutoff] },
      {
        sql: "INSERT INTO installation_deletions (install_key_hash, deleted_at) VALUES (?, ?) ON CONFLICT(install_key_hash) DO UPDATE SET deleted_at = excluded.deleted_at",
        params: [hash, now.toISOString()],
      },
    ],
    { retries: 3 },
  );

  try {
    await loadSidecar();
    sidecarMarkers.set(hash, now.getTime());
    pruneMarkerMap(now.getTime());
    await new Promise<void>((resolve) => {
      sidecarChain = sidecarChain
        .then(rewriteSidecar)
        .then(() => resolve())
        .catch(() => resolve());
    });
  } catch {
    // The database marker still protects normal operation. A sidecar write
    // fault must not undo a deletion that already removed the rows.
  }
}

/**
 * Remove rows from a restored database copy when their installation key has a
 * deletion marker. Call after opening the database on server start.
 */
export async function reconcileDeletedInstallationsOnStartup(): Promise<number> {
  await ensureSchema();
  await loadSidecar();
  const hashes = new Set<string>(sidecarMarkers.keys());
  try {
    const dbMarkers = await dbAll<{ install_key_hash: string }>(
      "SELECT install_key_hash FROM installation_deletions",
    );
    for (const row of dbMarkers) {
      if (typeof row.install_key_hash === "string") hashes.add(row.install_key_hash);
    }
  } catch {
    // No database markers.
  }
  if (hashes.size === 0) return 0;

  const keys = new Set<string>();
  for (const table of ["push_subscriptions", "live_activities", "beta_activity"]) {
    try {
      const rows = await dbAll<{ install_key: string | null }>(
        `SELECT DISTINCT install_key FROM ${table} WHERE install_key IS NOT NULL`,
      );
      for (const row of rows) {
        if (typeof row.install_key === "string" && hashes.has(markerKey(row.install_key))) {
          keys.add(row.install_key);
        }
      }
    } catch {
      // The table is created on first use.
    }
  }
  let removed = 0;
  for (const key of Array.from(keys)) {
    try {
      for (const table of ["notification_deliveries", "alert_deliveries"]) {
        try {
          const result = await dbRun(
            `DELETE FROM ${table} WHERE subscription_id IN (SELECT id FROM push_subscriptions WHERE install_key = ?)`,
            [key],
          );
          removed += Number(result.changes ?? 0);
        } catch {
          // Optional delivery table.
        }
      }
      for (const table of ["push_subscriptions", "live_activities", "beta_activity"]) {
        try {
          const result = await dbRun(`DELETE FROM ${table} WHERE install_key = ?`, [key]);
          removed += Number(result.changes ?? 0);
        } catch {
          // Table is created on first use.
        }
      }
    } catch {
      // Continue with other installations.
    }
  }
  return removed;
}

/** Test helper: remove all deletion markers. */
export async function clearInstallationDeletionsForTests(): Promise<void> {
  sidecarMarkers.clear();
  try {
    await fs.rm(sidecarPath(), { force: true });
  } catch {
    // Ignore.
  }
  try {
    await ensureSchema();
    await dbExec("DELETE FROM installation_deletions");
  } catch {
    // Store unavailable in this test context.
  }
}
