import { Capacitor } from "@capacitor/core";
import {
  chooseArticleOpenTarget,
  isSafePublisherUrl,
  parseArticleReaderPath,
  publisherHostLabel,
  type ArticleOpenTarget,
} from "@shared/newsReader";
import { getNewsReaderMode, peekNewsReaderMode } from "./newsReaderMode";
import { articleReaderPath, newsArticlePath } from "./newsShare";
import { openPublisherInApp } from "./publisherBrowser";
import { reportPublisherFailure } from "./publisherBrowserCore";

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
 * Open a tapped story with no confirmation step.
 *
 * - A permitted native host in full-reproduction mode opens the existing
 *   themed reader.
 * - Every other story opens immediately in the shared in-app browser over the
 *   current screen, so closing it returns to the exact feed position.
 * - A failed browser open raises the shared Retry / optional External Browser
 *   dialog and never navigates the app WebView to the publisher.
 */
export async function openArticleForReading(
  input: OpenArticleInput,
): Promise<ArticleOpenTarget | "none"> {
  const { url, external = false, label, from, returnTo, navigate } = input;
  if (!isSafePublisherUrl(url)) return "none";
  const clean = url.trim();

  let mode = peekNewsReaderMode();
  if (mode === null) {
    // On a phone a short wait for the reader mode is safe. On the web the
    // browser tab must be requested inside the click gesture, so unknown mode
    // falls back to opening the publisher page directly.
    mode = Capacitor.isNativePlatform() ? await getNewsReaderMode() : "summary";
  }

  const target = chooseArticleOpenTarget({ url: clean, external, readerMode: mode });
  if (!target) return "none";

  if (target === "native-reader") {
    const safeReturn = normalizeReturnTo(returnTo);
    const path =
      safeReturn || from === "championships"
        ? articleReaderPath(clean, { from, returnTo: safeReturn })
        : newsArticlePath(clean);
    navigate(path);
    return target;
  }

  const opened = await openPublisherInApp(clean);
  if (!opened) {
    reportPublisherFailure({
      url: clean,
      label: label || publisherHostLabel(clean),
      reason: "in-app",
    });
  }
  return target;
}

/**
 * Handle a tapped alert or shared app link. Article links open the native
 * reader or in-app browser directly, so a browser overlays the current feed
 * instead of replacing the reader's place in the app.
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
