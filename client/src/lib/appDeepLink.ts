/**
 * In-app links that come from a push alert.
 *
 * A phone app has no browser tabs, so a tapped alert sends its game path to
 * the running app instead of opening a URL. The path waits here until the
 * router is ready, then moves the app to the game page.
 */

type GameLinkListener = (path: string) => void;

const listeners = new Set<GameLinkListener>();
let pending: string | null = null;

/** Pull the game path out of a push payload. Only the game screen is allowed. */
function gamePathFromPushData(data: unknown): string | null {
  const record = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  if (typeof record.url === "string" && /^\/games\/[^/?#]+(?:\?[^#]*)?$/.test(record.url)) {
    return record.url;
  }
  if (typeof record.gameId === "string" && /^[A-Za-z0-9._:-]+$/.test(record.gameId)) {
    return `/games/${encodeURIComponent(record.gameId)}?listen=1`;
  }
  return null;
}

/** Listen for alert taps. A tap that arrived early is delivered at once. */
export function listenForAlertGameLinks(listener: GameLinkListener): () => void {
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

/** Send a tapped alert to the app. Safe to call before the router is ready. */
export function openGameFromAlert(data: unknown): void {
  const path = gamePathFromPushData(data);
  if (!path) return;
  if (listeners.size === 0) {
    pending = path;
    return;
  }
  for (const listener of Array.from(listeners)) {
    try {
      listener(path);
    } catch (error) {
      console.error("Alert link listener failed:", error);
    }
  }
}
