/**
 * Shared rules for news reader routing.
 *
 * These hosts have an in-app native reader (full or publisher preview). All
 * other news links open the original publisher page in the shared in-app
 * browser. Keep this list in one place so the server allowlist and the client
 * routing cannot drift apart.
 */
export const NATIVE_NEWS_READER_HOSTS = [
  "getsomemaction.com",
  "mac-sports.com",
  "gozips.com",
  "ballstatesports.com",
  "bsubsports.com",
  "bgsufalcons.com",
  "ubbulls.com",
  "cmuchippewas.com",
  "emueagles.com",
  "kentstatesports.com",
  "umassathletics.com",
  "miamiredhawks.com",
  "ohiobobcats.com",
  "utrockets.com",
  "wmubroncos.com",
  "bythebelt.com",
] as const;

function normalizeHost(hostname: string): string {
  return hostname.toLowerCase().replace(/\.$/, "");
}

export function hostMatchesDomain(hostname: string, allowed: readonly string[]): boolean {
  const host = normalizeHost(hostname);
  return allowed.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

function parseWebUrl(value: unknown): URL | null {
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

/** True when the URL has an in-app native article reader route. */
export function isNativeNewsReaderUrl(value: unknown): boolean {
  const url = parseWebUrl(value);
  return Boolean(url && hostMatchesDomain(url.hostname, NATIVE_NEWS_READER_HOSTS));
}

/** Short publisher host name for labels, without a leading "www.". */
export function publisherHostLabel(value: string | null | undefined): string {
  const url = parseWebUrl(value);
  if (!url) return "the publisher";
  return url.hostname.toLowerCase().replace(/^www\./, "");
}
