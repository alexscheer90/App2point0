/**
 * File lock that prevents two statistical refresh jobs from overlapping.
 * The scheduled workflow also sets GitHub Actions concurrency; this lock also
 * protects local/manual runs and other schedulers sharing the checkout.
 */

import { open, readFile, stat, unlink } from "node:fs/promises";
import path from "node:path";

const DEFAULT_STALE_MS = 6 * 60 * 60 * 1000;

export async function acquireRefreshLock(
  lockPath,
  { staleMs = DEFAULT_STALE_MS, now = Date.now(), owner = `pid-${process.pid}` } = {},
) {
  async function tryCreate() {
    const handle = await open(lockPath, "wx");
    await handle.writeFile(
      `${JSON.stringify({ owner, pid: process.pid, acquiredAt: new Date(now).toISOString() })}\n`,
    );
    await handle.close();
  }
  try {
    await tryCreate();
    return {
      acquired: true,
      owner,
      release: async () => {
        try {
          await unlink(lockPath);
        } catch {
          // Another cleanup already removed it.
        }
      },
    };
  } catch (error) {
    if (error?.code !== "EEXIST") throw error;
  }
  let stale = false;
  try {
    const info = await stat(lockPath);
    stale = now - info.mtimeMs > staleMs;
    if (!stale) {
      let holder = null;
      try {
        holder = JSON.parse(await readFile(lockPath, "utf8"));
      } catch {
        holder = null;
      }
      return { acquired: false, owner: holder?.owner || "unknown", reason: "locked", release: async () => {} };
    }
  } catch {
    // Lock disappeared between checks; retry once.
  }
  if (stale) {
    try {
      await unlink(lockPath);
    } catch {
      // Ignore; another process may have taken it.
    }
  }
  try {
    await tryCreate();
    return {
      acquired: true,
      owner,
      release: async () => {
        try {
          await unlink(lockPath);
        } catch {
          // Ignore cleanup errors.
        }
      },
    };
  } catch (error) {
    if (error?.code === "EEXIST") {
      return { acquired: false, owner: "unknown", reason: "locked", release: async () => {} };
    }
    throw error;
  }
}

/** Default lock file path inside the repository. */
export function refreshLockPath(root = process.cwd()) {
  return path.join(root, "scripts", ".refresh-sports.lock");
}
