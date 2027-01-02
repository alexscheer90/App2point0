/**
 * Host allowlists for routes that read an outside address.
 *
 * Exact host names and their subdomains only. A simple `includes` check would
 * let `evil-utrockets.com` pass as `utrockets.com`, and a bare substring match
 * can be fooled by a path or query that contains an allowed name.
 */

import { NATIVE_NEWS_READER_HOSTS } from "../../shared/newsReader";

const MAC_SCHOOL_HOSTS = [
  "utrockets.com",
  "bgsufalcons.com",
  "emueagles.com",
  "gozips.com",
  "cmuchippewas.com",
  "bsubsports.com",
  "ballstatesports.com",
  "ohiobobcats.com",
  "kentstatesports.com",
  "miamiredhawks.com",
  "wmubroncos.com",
  "ubbulls.com",
  "umassathletics.com",
] as const;

const MAC_CONFERENCE_HOSTS = ["getsomemaction.com", "mac-sports.com"] as const;
const NEWS_HOSTS = NATIVE_NEWS_READER_HOSTS;
const IMPORT_HOSTS = [...NEWS_HOSTS, "espn.com", "www.espn.com", "ncaa.com", "www.ncaa.com"] as const;

function normalizeHost(hostname: string): string {
  return hostname.toLowerCase().replace(/\.$/, "");
}

/** True when `hostname` is one of `allowed` or a subdomain of one of them. */
export function hostMatches(hostname: string, allowed: readonly string[]): boolean {
  const host = normalizeHost(hostname);
  return allowed.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

function parseHttpUrl(value: unknown): URL | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

/** A school-sidearm or conference URL that the public proxy routes may read. */
export function isAllowedNewsUrl(value: unknown): boolean {
  const url = parseHttpUrl(value);
  return Boolean(url && hostMatches(url.hostname, NEWS_HOSTS));
}

/** A conference URL that the public standings proxy may read. */
export function isAllowedStandingsUrl(value: unknown): boolean {
  const url = parseHttpUrl(value);
  return Boolean(url && hostMatches(url.hostname, MAC_CONFERENCE_HOSTS));
}

/**
 * A URL an admin import may read. The importer only needs school, conference
 * and NCAA/ESPN pages; everything else is refused before any request is made.
 */
export function isAllowedImportUrl(value: unknown): boolean {
  const url = parseHttpUrl(value);
  return Boolean(url && hostMatches(url.hostname, IMPORT_HOSTS));
}
