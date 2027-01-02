/**
 * Helpers for the official YouTube embed. The embed is loaded with
 * enablejsapi=1 and its state messages let the app pause other audio whenever
 * the highlight video starts or buffers.
 */

export function youTubeEmbedUrl(videoId: string, origin?: string): string {
  const params = new URLSearchParams({
    rel: "0",
    enablejsapi: "1",
    autoplay: "1",
    playsinline: "0",
  });
  if (origin) params.set("origin", origin);
  return `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?${params.toString()}`;
}

export function youTubeWatchUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
}

/**
 * Reads the player state from a YouTube iframe postMessage.
 * Returns 1 while playing, 3 while buffering, 0 at the end, and null for
 * unrelated messages.
 */
export function youTubePlayerStateFromMessage(data: unknown): number | null {
  let payload: unknown = data;
  if (typeof payload === "string") {
    const trimmed = payload.trim();
    if (!trimmed.startsWith("{")) return null;
    try {
      payload = JSON.parse(trimmed);
    } catch {
      return null;
    }
  }
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;
  if (record.event === "onStateChange" && typeof record.info === "number") {
    return record.info;
  }
  const info = record.info;
  if (info && typeof info === "object") {
    const playerState = (info as Record<string, unknown>).playerState;
    if (typeof playerState === "number") return playerState;
  }
  if (typeof record.playerState === "number") return record.playerState;
  return null;
}

export function isYouTubePlayingState(state: number | null): boolean {
  return state === 1 || state === 3;
}
