import { Browser } from "@capacitor/browser";
import { Capacitor } from "@capacitor/core";
import { isNativeNewsReaderUrl, isSafePublisherUrl } from "@shared/newsReader";
import { attemptInAppOpen } from "./publisherBrowserCore";

export { isSafePublisherUrl };

function openWebPublisherTab(target: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    // Open a blank tab inside the user gesture so popup blockers are detected,
    // then cut the opener link before sending the tab to the publisher.
    const opened = window.open("", "_blank");
    if (!opened) return false;
    try {
      opened.opener = null;
    } catch {
      // Some locked-down browsers make opener read-only.
    }
    opened.location.href = target;
    return true;
  } catch {
    return false;
  }
}

/**
 * Open a publisher page in the shared in-app browser.
 *
 * iOS uses SFSafariViewController and Android uses Chrome Custom Tabs through
 * @capacitor/browser. Both show native Done/Close controls and return the
 * reader to the same app screen and scroll position. The publisher page runs
 * outside the app WebView, so it cannot use the Capacitor bridge, local app
 * storage, push credentials or other privileged app features.
 *
 * On the web app, a new browser tab is the only safe fallback because most
 * publishers block frames. A blocked popup returns false so Retry and the
 * optional external fallback can be shown.
 */
export async function openPublisherInApp(url: unknown): Promise<boolean> {
  if (!isSafePublisherUrl(url)) return false;
  const target = url.trim();
  if (Capacitor.isNativePlatform()) {
    return attemptInAppOpen(target, (next) =>
      Browser.open({ url: next, presentationStyle: "fullscreen" }),
    );
  }
  return openWebPublisherTab(target);
}

/** Open the publisher page in the phone's external browser, or a new tab on web. */
export function openPublisherExternal(url: unknown): boolean {
  if (!isSafePublisherUrl(url)) return false;
  const target = url.trim();
  if (typeof window === "undefined") return false;
  try {
    if (Capacitor.isNativePlatform()) {
      // Capacitor maps "_system" to the system browser outside the app WebView.
      window.open(target, "_system", "noopener,noreferrer");
      return true;
    }
    const opened = window.open("", "_blank");
    if (!opened) return false;
    try {
      opened.opener = null;
    } catch {
      // Some locked-down browsers make opener read-only.
    }
    opened.location.href = target;
    return true;
  } catch {
    return false;
  }
}

/** True when this story belongs to a host with an in-app native reader. */
export function hasNativeArticleReader(url: unknown, external?: boolean): boolean {
  return !external && isNativeNewsReaderUrl(url);
}
