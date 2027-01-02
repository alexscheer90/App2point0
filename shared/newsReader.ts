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

/** True for an http(s) publisher URL with no embedded credentials. */
export function isSafePublisherUrl(value: unknown): value is string {
  return parseWebUrl(value) !== null;
}

/** True when the URL has an in-app native article reader route. */
export function isNativeNewsReaderUrl(value: unknown): boolean {
  const url = parseWebUrl(value);
  return Boolean(url && hostMatchesDomain(url.hostname, NATIVE_NEWS_READER_HOSTS));
}

export type NewsReaderMode = "full" | "summary";
export type ArticleOpenTarget = "native-reader" | "in-app-browser";

/**
 * Choose how a tapped story opens. The themed native reader is used only when
 * the source has an in-app reader and full reproduction is authorized. Every
 * other story opens immediately in the shared in-app browser.
 */
export function chooseArticleOpenTarget(input: {
  url: unknown;
  external?: boolean;
  readerMode: NewsReaderMode;
}): ArticleOpenTarget | null {
  if (!isSafePublisherUrl(input.url)) return null;
  if (!input.external && input.readerMode === "full" && isNativeNewsReaderUrl(input.url)) {
    return "native-reader";
  }
  return "in-app-browser";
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
