/**
 * In-app links that come from a push alert or a shared app link.
 *
 * A phone app has no browser tabs, so a tapped alert sends its path to the
 * running app instead of opening a URL. Paths wait here until the router is
 * ready, then move the app to the matching screen. Only known app screens are
 * allowed; external URLs are rejected.
 */

type AppLinkListener = (path: string) => void;

const listeners = new Set<AppLinkListener>();
let pending: string | null = null;

const ALLOWED_PATH_PATTERNS: RegExp[] = [
  /^\/games\/[^/?#]+(?:\?[^#]*)?$/,
  /^\/schools\/[^/?#]+(?:\?[^#]*)?$/,
  /^\/podcasts\/[^/?#]+(?:\?[^#]*)?$/,
  /^\/podcast(?:\?[^#]*)?$/,
  /^\/podcasts(?:\?[^#]*)?$/,
  /^\/highlights\/[^/?#]+(?:\?[^#]*)?$/,
  /^\/highlights(?:\?[^#]*)?$/,
  /^\/blogs\/[^/?#]+\/[^/?#]+(?:\?[^#]*)?$/,
  /^\/scenarios(?:\?[^#]*)?$/,
  /^\/championships(?:\?[^#]*)?$/,
  /^\/news(?:\?[^#]*)?$/,
  /^\/scores(?:\?[^#]*)?$/,
  /^\/standings(?:\?[^#]*)?$/,
  /^\/settings(?:\?[^#]*)?$/,
  /^\/today(?:\?[^#]*)?$/,
];

/** True for an in-app route that a link or alert may open. */
export function isAllowedAppPath(value: string): boolean {
  if (!value.startsWith("/") || value.startsWith("//")) return false;
  if (value.length > 2048 || value.includes("#")) return false;
  if (/^\/news\/article\?(?:[^#]*&)?url=/.test(value)) {
    try {
      const parsed = new URL(value, "https://mobile-maction.invalid");
      const url = parsed.searchParams.get("url") ?? "";
      return /^https?:\/\//i.test(url) && url.length <= 2048;
    } catch {
      return false;
    }
  }
  return ALLOWED_PATH_PATTERNS.some((pattern) => pattern.test(value));
}

/**
 * Turn a link or alert payload into an allowed in-app path. Accepts a path,
 * a same-site URL, or a full https URL (the path is kept, the host is dropped).
 */
export function appPathFromLink(data: unknown): string | null {
  if (typeof data === "string") {
    const raw = data.trim();
    if (!raw) return null;
    if (isAllowedAppPath(raw)) return raw;
    try {
      const parsed = new URL(raw);
      if (parsed.protocol === "mobilemaction:") {
        // iOS Live Activity links use mobilemaction://games/<id> (the scheme
        // registered in Info.plist). Only known app roots are accepted.
        const host = parsed.hostname.toLowerCase();
        const prefix = host && host !== "app" ? `/${host}` : "";
        const path = `${prefix}${parsed.pathname}${parsed.search}`;
        return isAllowedAppPath(path) ? path : null;
      }
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
      const path = `${parsed.pathname}${parsed.search}`;
      return isAllowedAppPath(path) ? path : null;
    } catch {
      return null;
    }
  }
  if (!data || typeof data !== "object") return null;
  const record = data as Record<string, unknown>;
  if (typeof record.url === "string") {
    const path = appPathFromLink(record.url);
    if (path) return path;
  }
  // Legacy game-start pushes carry only gameId. New payloads include their url
  // above, so a live-score or final alert opens the game without auto-play.
  if (typeof record.gameId === "string" && /^[A-Za-z0-9._:-]+$/.test(record.gameId)) {
    return `/games/${encodeURIComponent(record.gameId)}?listen=1`;
  }
  if (typeof record.schoolId === "string" && /^[a-z0-9-]+$/i.test(record.schoolId)) {
    return `/schools/${encodeURIComponent(record.schoolId)}`;
  }
  return null;
}

/** Listen for app link taps. A tap that arrived early is delivered at once. */
export function listenForAppLinks(listener: AppLinkListener): () => void {
  listeners.add(listener);
  if (pending) {
    const path = pending;
    pending = null;
    listener(path);
  }
  return () => {
    listeners.delete(listener);
  };
}

/** Send a tapped alert or shared link to the app. Safe before router ready. */
export function openAppLink(data: unknown): void {
  const path = appPathFromLink(data);
  if (!path) return;
  if (listeners.size === 0) {
    pending = path;
    return;
  }
  for (const listener of Array.from(listeners)) {
    try {
      listener(path);
    } catch (error) {
      console.error("App link listener failed:", error);
    }
  }
}

// Existing push alert helpers keep their names.
export const listenForAlertGameLinks = listenForAppLinks;
export const openGameFromAlert = openAppLink;
