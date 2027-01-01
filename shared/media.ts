/**
 * Media options for one game, resolved by the server.
 *
 * Audio plays in the app through a streamUrl, or has no listen option when no
 * stream is available. Watch links are real video destinations only: event
 * pages or provider pages. Stats and game pages stay in the app.
 */
export interface GameAudioMedia {
  available: boolean;
  provider: string;
  streamUrl?: string;
  externalUrl?: string;
  externalLabel?: string;
  note?: string;
}

export type GameWatchKind = "event" | "provider";

export interface GameWatchLink {
  href: string;
  label: string;
  provider: string;
  kind: GameWatchKind;
}

export interface GameMedia {
  gameId: string;
  audio: GameAudioMedia | null;
  watch: GameWatchLink[];
  /** True while the server is still resolving the audio stream in the background. */
  refreshing?: boolean;
}

/** True when the media payload carries a stream the app can play now. */
export function hasPlayableGameAudio(
  media: Pick<GameMedia, "audio"> | null | undefined,
): boolean {
  return Boolean(media?.audio?.available && media.audio.streamUrl);
}

/**
 * Keep a previously verified stream on screen while a background refresh is
 * still pending. A completed response (refreshing false) is always taken as
 * the latest verified answer.
 */
export function mergeGameMedia(
  previous: GameMedia | undefined | null,
  next: GameMedia,
): GameMedia {
  if (!next.refreshing || hasPlayableGameAudio(next) || !hasPlayableGameAudio(previous)) {
    return next;
  }
  const prior = previous as GameMedia;
  return {
    ...next,
    audio: prior.audio,
    watch: next.watch.length > 0 ? next.watch : prior.watch,
  };
}
