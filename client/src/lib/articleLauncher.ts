import {
  isSafePublisherUrl,
  parseArticleReaderPath,
  publisherHostLabel,
  type ArticleOpenTarget,
} from "@shared/newsReader";
import { articleReaderPath, newsArticlePath } from "./newsShare";

export interface OpenArticleInput {
  url: unknown;
  external?: boolean;
  label?: string;
  from?: "championships";
  returnTo?: string;
  navigate: (path: string) => void;
}

/** Keep a return target inside the app and off the article route itself. */
export function normalizeReturnTo(value: string | undefined): string | undefined {
  if (!value) return undefined;
  if (!value.startsWith("/") || value.startsWith("//")) return undefined;
  if (value.startsWith("/news/article") || value.includes("#") || value.length > 2048) {
    return undefined;
  }
  return value;
}

/**
 * Open a tapped story in the native reader immediately.
 *
 * There is no mode prefetch and no automatic publisher browser launch. The
 * reader fetches permitted content from the article API (with an immediate
 * local cache copy) and shows the original-source link for explicit opening.
 * The optional return target lets the reader come back to the exact feed page.
 */
export async function openArticleForReading(
  input: OpenArticleInput,
): Promise<ArticleOpenTarget | "none"> {
  const { url, from, returnTo, navigate } = input;
  if (!isSafePublisherUrl(url)) return "none";
  const clean = url.trim();
  const safeReturn = normalizeReturnTo(returnTo);
  const path =
    safeReturn || from === "championships"
      ? articleReaderPath(clean, { from, returnTo: safeReturn })
      : newsArticlePath(clean);
  navigate(path);
  return "native-reader";
}

/**
 * Handle a tapped alert or shared app link. Article links route to the native
 * reader, which replaces the current screen instead of overlaying a publisher
 * browser.
 */
export function openArticleFromAppPath(
  path: string,
  navigate: (path: string) => void,
): boolean {
  const route = parseArticleReaderPath(path);
  if (!route) return false;
  void openArticleForReading({
    url: route.url,
    external: false,
    label: publisherHostLabel(route.url),
    from: route.fromChampionships ? "championships" : undefined,
    returnTo: route.fromChampionships ? "/championships" : route.returnTo ?? undefined,
    navigate,
  });
  return true;
}
