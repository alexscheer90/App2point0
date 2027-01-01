/**
 * Shared identity helpers for news stories.
 *
 * The same story can arrive with tracking parameters, a trailing slash or a
 * different case in the host name. These helpers build one stable key so the
 * server and client agree when two items are the same story.
 */

const TRACKING_PARAMS = new Set([
  "fbclid",
  "gclid",
  "igshid",
  "mc_cid",
  "mc_eid",
  "ocid",
  "cmpid",
  "ref",
  "referrer",
]);

const TRACKING_PREFIXES = ["utm_", "pk_", "mtm_"];

/** Canonical key for a story URL. Empty when the value is not a web URL. */
export function canonicalNewsUrl(value: string | null | undefined): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    url.hash = "";
    for (const key of Array.from(url.searchParams.keys())) {
      const lower = key.toLowerCase();
      if (TRACKING_PARAMS.has(lower) || TRACKING_PREFIXES.some((prefix) => lower.startsWith(prefix))) {
        url.searchParams.delete(key);
      }
    }
    url.searchParams.sort();
    const path = url.pathname.replace(/\/+$/, "") || "/";
    const query = url.searchParams.toString();
    return `${host}${path}${query ? `?${query}` : ""}`;
  } catch {
    return "";
  }
}

/** One stable key for a news item: URL first, then title, then id. */
export function newsStoryKey(item: {
  url?: string | null;
  id?: string | null;
  title?: string | null;
}): string {
  const url = canonicalNewsUrl(item.url);
  if (url) return `url:${url}`;
  const title = String(item.title ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  if (title) return `title:${title}`;
  return `id:${String(item.id ?? "")}`;
}

/** True when two publication dates are usable in newest-first comparisons. */
export function newsTimeMs(value: string | null | undefined): number {
  const ms = Date.parse(String(value ?? ""));
  return Number.isFinite(ms) ? ms : 0;
}

/** Newest publication first, with invalid dates placed last. */
export function compareNewsNewestFirst(
  a: { publishedAt?: string | null },
  b: { publishedAt?: string | null },
): number {
  return newsTimeMs(b.publishedAt) - newsTimeMs(a.publishedAt);
}
