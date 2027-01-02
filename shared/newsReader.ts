/**
 * Shared rules for news reader routing.
 *
 * Every news story opens in the app's native reader. These hosts are the
 * publishers authorized for complete-story page/API reading when their feed
 * does not already carry full text; other publishers keep their feed excerpt
 * or summary in the reader and link to the original source. The publisher
 * browser opens only when the reader explicitly chooses the original source
 * link. Keep this list in one place so the server allowlist and the client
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

/** True for an http(s) publisher URL with no embedded credentials. */
export function isSafePublisherUrl(value: unknown): value is string {
  return parseWebUrl(value) !== null;
}

/** True when the URL has an in-app native article reader route. */
export function isNativeNewsReaderUrl(value: unknown): boolean {
  const url = parseWebUrl(value);
  return Boolean(url && hostMatchesDomain(url.hostname, NATIVE_NEWS_READER_HOSTS));
}

/** Legacy type kept for old saved reader-mode answers; routing no longer uses it. */
export type NewsReaderMode = "full" | "summary";
export type ArticleOpenTarget = "native-reader" | "in-app-browser";

/**
 * Choose how a tapped story opens. Every safe story opens in the native reader,
 * which applies the per-source permission policy. The publisher browser opens
 * only from the reader's explicit original-source action.
 */
export function chooseArticleOpenTarget(input: {
  url: unknown;
  external?: boolean;
  readerMode?: NewsReaderMode;
}): ArticleOpenTarget | null {
  if (!isSafePublisherUrl(input.url)) return null;
  return "native-reader";
}

export interface ArticleReaderRoute {
  url: string;
  fromChampionships: boolean;
  returnTo: string | null;
}

/** Parse an in-app /news/article route, rejecting unsafe URLs and targets. */
export function parseArticleReaderPath(path: string): ArticleReaderRoute | null {
  if (typeof path !== "string" || !path.startsWith("/news/article?")) return null;
  try {
    const parsed = new URL(path, "https://mobile-maction.invalid");
    if (parsed.pathname !== "/news/article") return null;
    const url = parsed.searchParams.get("url");
    if (!isSafePublisherUrl(url)) return null;
    const returnParam = parsed.searchParams.get("returnTo");
    const safeReturn =
      returnParam &&
      returnParam.startsWith("/") &&
      !returnParam.startsWith("//") &&
      !returnParam.startsWith("/news/article") &&
      !returnParam.includes("#") &&
      returnParam.length <= 2048
        ? returnParam
        : null;
    return {
      url: url.trim(),
      fromChampionships: parsed.searchParams.get("from") === "championships",
      returnTo: safeReturn,
    };
  } catch {
    return null;
  }
}

/** Short publisher host name for labels, without a leading "www.". */
export function publisherHostLabel(value: string | null | undefined): string {
  const url = parseWebUrl(value);
  if (!url) return "the publisher";
  return url.hostname.toLowerCase().replace(/^www\./, "");
}
