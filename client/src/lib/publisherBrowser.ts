import { Browser } from "@capacitor/browser";
import { Capacitor } from "@capacitor/core";
import { isNativeNewsReaderUrl } from "@shared/newsReader";

/** True for an http(s) publisher URL with no embedded credentials. */
export function isSafePublisherUrl(value: unknown): value is string {
  if (typeof value !== "string" || !value.trim()) return false;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return false;
    if (url.username || url.password) return false;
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
 * publishers block frames.
 */
export async function openPublisherInApp(url: unknown): Promise<boolean> {
  if (!isSafePublisherUrl(url)) return false;
  const target = url.trim();
  if (Capacitor.isNativePlatform()) {
    try {
      await Browser.open({ url: target, presentationStyle: "fullscreen" });
      return true;
    } catch {
      // If the native browser cannot open, let the caller show an error; do
      // not silently navigate the app WebView to third-party content.
      return false;
    }
  }
  if (typeof window !== "undefined") {
    window.open(target, "_blank", "noopener,noreferrer");
  }
  return true;
}

/** Open the publisher page in the phone's external browser, or a new tab on web. */
export function openPublisherExternal(url: unknown): boolean {
  if (!isSafePublisherUrl(url)) return false;
  const target = url.trim();
  if (typeof window === "undefined") return false;
  // Capacitor maps "_system" to the system browser outside the app WebView.
  window.open(target, "_system", "noopener,noreferrer");
  return true;
}

/** True when this story should use the existing native article reader. */
export function hasNativeArticleReader(url: unknown, external?: boolean): boolean {
  return !external && isNativeNewsReaderUrl(url);
}
