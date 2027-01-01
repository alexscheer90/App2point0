/**
 * Central provider response cache.
 *
 * All supplemental providers share one cache directory, separate from the
 * user-facing API runtime. It stores parsed responses keyed by provider, parse
 * mode and URL, uses TTLs, validates stale entries with ETag / Last-Modified,
 * deduplicates concurrent requests, and falls back to a stale entry when the
 * network fails. That keeps refreshes incremental and keeps external database
 * traffic out of ordinary app requests.
 */

import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

export const DEFAULT_PROVIDER_CACHE_DIR = path.resolve(
  process.env.PROVIDER_CACHE_DIR || path.join(import.meta.dirname, "..", "..", "..", "scripts", ".provider-cache"),
);

function cacheKey(provider, parse, url) {
  const hash = createHash("sha256").update(`${provider}|${parse}|${url}`).digest("hex");
  return `${String(provider).replace(/[^a-z0-9_-]/gi, "_")}-${hash}.json`;
}

async function readEntry(file) {
  try {
    const parsed = JSON.parse(await readFile(file, "utf8"));
    if (parsed && typeof parsed === "object" && typeof parsed.fetchedAt === "string") return parsed;
  } catch {
    // Missing or corrupt cache entry.
  }
  return null;
}

async function writeEntry(file, entry) {
  await mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  await writeFile(temp, JSON.stringify(entry));
  await rename(temp, file);
}

export function createProviderCache({
  dir = DEFAULT_PROVIDER_CACHE_DIR,
  defaultTtlMs = 6 * 60 * 60 * 1000,
  now = () => Date.now(),
  metrics = null,
} = {}) {
  const inflight = new Map();
  const local = {
    hits: 0,
    misses: 0,
    notModified: 0,
    staleFallbacks: 0,
    writes: 0,
    networkRequests: 0,
  };

  function bump(counter, amount = 1) {
    local[counter] += amount;
    if (metrics) {
      if (!metrics.cache) metrics.cache = {};
      metrics.cache[counter] = (metrics.cache[counter] || 0) + amount;
    }
  }

  async function getEntry(provider, parse, url) {
    return readEntry(path.join(dir, cacheKey(provider, parse, url)));
  }

  /**
   * Get one resource through the cache.
   * Returns `{ data, ok, fromCache, staleFallback, notModified, status }`.
   */
  async function fetchResource({
    http,
    provider,
    url,
    parse = "text",
    headers = {},
    sportId = "",
    ttlMs = defaultTtlMs,
    immutable = false,
    attempts = 3,
    metrics: requestMetrics = null,
  }) {
    const key = `${provider}|${parse}|${url}`;
    if (inflight.has(key)) return inflight.get(key);
    const work = (async () => {
      const entry = await getEntry(provider, parse, url);
      const age = entry ? now() - Date.parse(entry.fetchedAt) : Infinity;
      if (entry && (immutable || (Number.isFinite(age) && age <= ttlMs))) {
        bump("hits");
        return {
          ok: true,
          data: entry.data,
          fromCache: true,
          staleFallback: false,
          notModified: false,
          status: entry.status || 200,
        };
      }

      const requestHeaders = { ...headers };
      if (entry?.etag) requestHeaders["If-None-Match"] = entry.etag;
      if (entry?.lastModified) requestHeaders["If-Modified-Since"] = entry.lastModified;
      bump("networkRequests");
      const response = await http.request(url, {
        provider,
        sportId,
        parse,
        attempts,
        metrics: requestMetrics,
        headers: requestHeaders,
      });

      if (response.ok && (response.notModified || response.status === 304) && entry) {
        const updated = { ...entry, fetchedAt: new Date(now()).toISOString() };
        if (response.etag) updated.etag = response.etag;
        if (response.lastModified) updated.lastModified = response.lastModified;
        await writeEntry(path.join(dir, cacheKey(provider, parse, url)), updated);
        bump("writes");
        bump("notModified");
        return {
          ok: true,
          data: entry.data,
          fromCache: true,
          staleFallback: false,
          notModified: true,
          status: 304,
        };
      }

      if (response.ok && response.data !== null && response.data !== undefined) {
        const updated = {
          provider,
          parse,
          url,
          fetchedAt: new Date(now()).toISOString(),
          status: response.status || 200,
          etag: response.etag || null,
          lastModified: response.lastModified || null,
          data: response.data,
        };
        await writeEntry(path.join(dir, cacheKey(provider, parse, url)), updated);
        bump("writes");
        return {
          ok: true,
          data: response.data,
          fromCache: false,
          staleFallback: false,
          notModified: false,
          status: response.status || 200,
        };
      }

      if (entry) {
        // Provider outage or rate limit: keep using the last verified response
        // from the central cache instead of hammering the provider.
        bump("staleFallbacks");
        bump("hits");
        return {
          ok: true,
          data: entry.data,
          fromCache: true,
          staleFallback: true,
          notModified: false,
          status: entry.status || 200,
          error: response.error || "provider_failed",
        };
      }
      bump("misses");
      return {
        ok: false,
        data: null,
        fromCache: false,
        staleFallback: false,
        notModified: false,
        status: response.status || 0,
        error: response.error || "provider_failed",
      };
    })();
    inflight.set(key, work);
    try {
      return await work;
    } finally {
      inflight.delete(key);
    }
  }

  return {
    dir,
    fetchResource,
    getEntry,
    stats: () => ({ ...local }),
    clearInflight: () => inflight.clear(),
  };
}
