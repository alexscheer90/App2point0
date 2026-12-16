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
}
