import type { NewsItem } from "@shared/schema";
import { isSafePublisherUrl } from "@shared/newsReader";
import { siteUrl } from "./apiBase";

/** In-app article route for one story URL, or /news when there is no URL. */
export function newsArticlePath(url?: string | null): string {
  const clean = String(url ?? "").trim();
  if (!isSafePublisherUrl(clean)) return "/news";
  return `/news/article?url=${encodeURIComponent(clean)}`;
}

/**
 * Native reader route for a feed tap, with an optional return screen so the
 * themed reader's return link lands on the exact previous page and position.
 */
export function articleReaderPath(
  url?: string | null,
  options: { from?: "championships"; returnTo?: string } = {},
): string {
  const base = newsArticlePath(url);
  if (base === "/news") return base;
  const params: string[] = [];
  if (options.from === "championships") params.push("from=championships");
  if (
    options.returnTo &&
    options.returnTo.startsWith("/") &&
    !options.returnTo.startsWith("//") &&
    !options.returnTo.startsWith("/news/article") &&
    !options.returnTo.includes("#") &&
    options.returnTo.length <= 2048
  ) {
    params.push(`returnTo=${encodeURIComponent(options.returnTo)}`);
  }
  return params.length > 0 ? `${base}&${params.join("&")}` : base;
}

/**
 * What the share button should use for a news card.
 *
 * Every source opens in the native reader, so every news card shares the
 * /news/article link. The reader shows permitted content and links to the
 * original source. Share an absolute public link: on a phone shell a relative
 * path would point at capacitor://localhost and fail for another person.
 */
export function newsShareTarget(
  item: Pick<NewsItem, "url" | "external">,
): string {
  const clean = String(item.url ?? "").trim();
  if (!clean) return "/news";
  return siteUrl(newsArticlePath(clean));
}
