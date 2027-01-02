/**
 * Shared audio playback types and pure helpers.
 *
 * This file has no browser or React dependencies so the same rules are used
 * by the web player, the native player adapter and the Node regression checks.
 */

export type AudioTrackKind = "live" | "on_demand";
export type AudioTrackCategory = "radio" | "podcast" | "school_sound";

export interface AudioTrack {
  /** Unique id for this playable item. */
  id: string;
  kind: AudioTrackKind;
  category: AudioTrackCategory;
  title: string;
  /** Show name, school name or "Live radio". */
  subtitle?: string;
  /** Station, network or host credit. */
  provider: string;
  /** Absolute stream URL that the active engine can load. */
  streamUrl: string;
  artworkUrl?: string;
  durationSeconds?: number;
  /** Saved position key. Set for podcast episodes only. */
  progressKey?: string;
  externalUrl?: string;
  externalLabel?: string;
}

export type AudioStatus =
  | "idle"
  | "loading"
  | "playing"
  | "paused"
  | "reconnecting"
  | "error"
  | "ended";

export type AudioOutput = "earpiece" | "speaker" | "external";
export type AudioPauseReason = "user" | "interruption" | "output" | "external";

export interface AudioEngineHandlers {
  /** The engine confirms that audio is actually playing. */
  onPlaying: (id: string) => void;
  onPaused: (id: string, reason?: AudioPauseReason) => void;
  onEnded: (id: string) => void;
  onError: (id: string, error?: unknown) => void;
  /** Reports a moving playhead. `duration` is 0 when it is unknown or live. */
  onProgress: (id: string, position: number, duration: number) => void;
  onOutputChange?: (output: AudioOutput) => void;
}

export interface AudioEngineLoadOptions {
  startAt: number;
  rate: number;
  autoplay: boolean;
}

/**
 * One audio backend. The web engine uses a lazily created HTMLAudioElement;
 * the native engine uses the Capacitor media session plugin.
 */
export interface AudioEngine {
  setHandlers: (handlers: AudioEngineHandlers) => void;
  load: (track: AudioTrack, options: AudioEngineLoadOptions) => Promise<void> | void;
  play: () => Promise<void> | void;
  pause: () => Promise<void> | void;
  stop: () => Promise<void> | void;
  seek: (position: number) => Promise<void> | void;
  setRate: (rate: number) => Promise<void> | void;
  resync?: () => Promise<void> | void;
  destroy: () => Promise<void> | void;
}

export type AudioEngineFactory = () => AudioEngine | Promise<AudioEngine>;

// ---------------------------------------------------------------------------
// Progress storage
// ---------------------------------------------------------------------------

export const AUDIO_PROGRESS_STORAGE_KEY = "maction.audio-progress.v1";
export const MIN_PLAYBACK_RATE = 0.5;
export const MAX_PLAYBACK_RATE = 2;
export const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;
export const EPISODE_COMPLETE_RATIO = 0.97;
export const EPISODE_COMPLETE_TAIL_SECONDS = 3;
export const EPISODE_MIN_RESUME_SECONDS = 3;

export interface EpisodeProgress {
  position: number;
  duration: number;
  completed: boolean;
  updatedAt: number;
}

export interface AudioProgressState {
  version: 1;
  episodes: Record<string, EpisodeProgress>;
  rate: number;
}

export function createEmptyAudioProgressState(): AudioProgressState {
  return { version: 1, episodes: {}, rate: 1 };
}

export function clampPlaybackRate(value: unknown): number {
  const rate = Number(value);
  if (!Number.isFinite(rate)) return 1;
  return Math.min(MAX_PLAYBACK_RATE, Math.max(MIN_PLAYBACK_RATE, rate));
}

export type AudioStorage = Pick<Storage, "getItem" | "setItem">;

export function parseAudioProgressState(raw: string | null | undefined): AudioProgressState {
  if (!raw) return createEmptyAudioProgressState();
  try {
    const parsed = JSON.parse(raw) as Partial<AudioProgressState> | null;
    if (!parsed || typeof parsed !== "object" || parsed.version !== 1) {
      return createEmptyAudioProgressState();
    }
    const episodes: Record<string, EpisodeProgress> = {};
    const source = parsed.episodes && typeof parsed.episodes === "object" ? parsed.episodes : {};
    for (const [key, value] of Object.entries(source)) {
      if (!key || key === "__proto__" || key === "constructor" || key === "prototype") continue;
      if (!value || typeof value !== "object") continue;
      const record = value as Partial<EpisodeProgress>;
      const position = Number(record.position);
      const duration = Number(record.duration);
      if (!Number.isFinite(position) || position < 0) continue;
      if (!Number.isFinite(duration) || duration < 0) continue;
      const safeDuration = duration;
      const safePosition = safeDuration > 0 ? Math.min(position, safeDuration) : position;
      const completed = Boolean(record.completed) || shouldMarkEpisodeCompleted(safePosition, safeDuration);
      episodes[key] = {
        position: safePosition,
        duration: safeDuration,
        completed,
        updatedAt: Number.isFinite(Number(record.updatedAt)) ? Number(record.updatedAt) : 0,
      };
    }
    return {
      version: 1,
      episodes,
      rate: clampPlaybackRate(parsed.rate),
    };
  } catch {
    return createEmptyAudioProgressState();
  }
}

export function loadAudioProgressState(
  storage: AudioStorage | null | undefined,
  key = AUDIO_PROGRESS_STORAGE_KEY,
): AudioProgressState {
  if (!storage) return createEmptyAudioProgressState();
  try {
    return parseAudioProgressState(storage.getItem(key));
  } catch {
    return createEmptyAudioProgressState();
  }
}

export function serializeAudioProgressState(state: AudioProgressState): string {
  return JSON.stringify({
    version: 1,
    episodes: state.episodes,
    rate: clampPlaybackRate(state.rate),
  });
}

export function saveAudioProgressState(
  storage: AudioStorage | null | undefined,
  state: AudioProgressState,
  key = AUDIO_PROGRESS_STORAGE_KEY,
): void {
  if (!storage) return;
  try {
    storage.setItem(key, serializeAudioProgressState(state));
  } catch {
    // Storage can be full or blocked (private mode). Playback still works.
  }
}

export function shouldMarkEpisodeCompleted(position: number, duration: number): boolean {
  if (!Number.isFinite(position) || !Number.isFinite(duration)) return false;
  if (position <= 0 || duration <= 1) return false;
  if (duration <= 20) {
    return position >= Math.max(duration - 1, duration * 0.9);
  }
  return (
    position >= duration - EPISODE_COMPLETE_TAIL_SECONDS ||
    position / duration >= EPISODE_COMPLETE_RATIO
  );
}

/** Where a podcast episode should start. Completed episodes replay from the start. */
export function resumePositionFor(progress: EpisodeProgress | null | undefined): number {
  if (!progress || progress.completed) return 0;
  const position = Number(progress.position);
  if (!Number.isFinite(position) || position < EPISODE_MIN_RESUME_SECONDS) return 0;
  const duration = Number(progress.duration);
  if (
    Number.isFinite(duration) &&
    duration > 0 &&
    (position >= duration - 2 || position / duration >= EPISODE_COMPLETE_RATIO)
  ) {
    return 0;
  }
  return position;
}

export function recordEpisodeProgress(
  state: AudioProgressState,
  key: string,
  positionInput: number,
  durationInput: number,
  now = Date.now(),
): { state: AudioProgressState; changed: boolean; episode?: EpisodeProgress } {
  if (!key) return { state, changed: false };
  const previous = state.episodes[key];
  let position = Number.isFinite(positionInput)
    ? Math.max(0, positionInput)
    : (previous?.position ?? 0);
  const duration =
    Number.isFinite(durationInput) && durationInput > 0
      ? durationInput
      : (previous?.duration ?? 0);
  if (duration > 0) position = Math.min(position, duration);
  const completed =
    duration > 0 ? shouldMarkEpisodeCompleted(position, duration) : (previous?.completed ?? false);
  const episode: EpisodeProgress = { position, duration, completed, updatedAt: now };
  const changed =
    !previous ||
    Math.abs(previous.position - position) >= 0.05 ||
    Math.abs(previous.duration - duration) >= 0.05 ||
    previous.completed !== completed;
  if (!changed) return { state, changed: false, episode: previous };
  return {
    state: {
      ...state,
      episodes: { ...state.episodes, [key]: episode },
    },
    changed: true,
    episode,
  };
}

export function completeEpisodeProgress(
  state: AudioProgressState,
  key: string,
  positionInput: number,
  durationInput: number,
  now = Date.now(),
): { state: AudioProgressState; changed: boolean; episode?: EpisodeProgress } {
  if (!key) return { state, changed: false };
  const previous = state.episodes[key];
  const duration =
    Number.isFinite(durationInput) && durationInput > 0
      ? durationInput
      : (previous?.duration ?? 0) || Math.max(0, Number(positionInput) || 0);
  const position = duration > 0 ? duration : Math.max(0, Number(positionInput) || 0);
  const episode: EpisodeProgress = { position, duration, completed: true, updatedAt: now };
  const changed =
    !previous ||
    !previous.completed ||
    Math.abs(previous.position - position) >= 0.05 ||
    Math.abs(previous.duration - duration) >= 0.05;
  if (!changed) return { state, changed: false, episode: previous };
  return {
    state: {
      ...state,
      episodes: { ...state.episodes, [key]: episode },
    },
    changed: true,
    episode,
  };
}

export function withPlaybackRate(state: AudioProgressState, rateInput: unknown): AudioProgressState {
  const rate = clampPlaybackRate(rateInput);
  if (rate === state.rate) return state;
  return { ...state, rate };
}

// ---------------------------------------------------------------------------
// Track helpers
// ---------------------------------------------------------------------------

export function episodeProgressKey(showId: string, episodeId: string): string {
  return `${showId}::${episodeId}`;
}

export function createRadioTrack(input: {
  gameId: string;
  title: string;
  provider: string;
  streamUrl: string;
  externalUrl?: string;
  externalLabel?: string;
}): AudioTrack {
  return {
    id: `radio:${input.gameId}`,
    kind: "live",
    category: "radio",
    title: input.title,
    subtitle: "Live radio",
    provider: input.provider,
    streamUrl: input.streamUrl,
    externalUrl: input.externalUrl,
    externalLabel: input.externalLabel,
  };
}

export function createPodcastTrack(input: {
  showId: string;
  showName: string;
  host: string;
  episodeId: string;
  title: string;
  audioUrl: string;
  artworkUrl?: string;
  durationSeconds?: number;
  externalUrl?: string;
  externalLabel?: string;
}): AudioTrack {
  const progressKey = episodeProgressKey(input.showId, input.episodeId);
  return {
    id: `podcast:${progressKey}`,
    kind: "on_demand",
    category: "podcast",
    title: input.title,
    subtitle: input.showName,
    provider: input.host || input.showName,
    streamUrl: input.audioUrl,
    artworkUrl: input.artworkUrl,
    durationSeconds:
      Number.isFinite(input.durationSeconds) && (input.durationSeconds ?? 0) > 0
        ? input.durationSeconds
        : undefined,
    progressKey,
    externalUrl: input.externalUrl,
    externalLabel: input.externalLabel,
  };
}

export function createSchoolSoundTrack(input: {
  soundId: string;
  title: string;
  schoolName?: string;
  audioUrl: string;
  artworkUrl?: string;
}): AudioTrack {
  return {
    id: `sound:${input.soundId}`,
    kind: "on_demand",
    category: "school_sound",
    title: input.title,
    subtitle: input.schoolName || "School song",
    provider: "School song",
    streamUrl: input.audioUrl,
    artworkUrl: input.artworkUrl,
  };
}

/**
 * School song playback is optional and only allowed for a real HTTPS
 * recording supplied by the data. Without one, the card stays lyrics-only.
 */
export function hasAuthorizedSchoolAudio(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const raw = value.trim();
  if (!raw) return false;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && Boolean(url.hostname);
  } catch {
    return false;
  }
}

export function isLiveTrack(track: Pick<AudioTrack, "kind"> | null | undefined): boolean {
  return track?.kind === "live";
}

export function trackKindLabel(track: Pick<AudioTrack, "category" | "kind">): string {
  if (track.kind === "live") return "Live radio";
  if (track.category === "podcast") return "Podcast";
  if (track.category === "school_sound") return "School song";
  return "On demand";
}

/** Secondary line for the mini player and the native lock screen. */
export function attributionLine(track: Pick<AudioTrack, "subtitle" | "provider">): string {
  const subtitle = String(track.subtitle || "").trim();
  const provider = String(track.provider || "").trim();
  if (!subtitle) return provider;
  if (!provider || provider.toLowerCase() === subtitle.toLowerCase()) return subtitle;
  return `${subtitle} · ${provider}`;
}

export function formatAudioTime(seconds: number | null | undefined): string {
  const total =
    Number.isFinite(seconds) && (seconds as number) > 0 ? Math.floor(seconds as number) : 0;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${minutes}:${String(secs).padStart(2, "0")}`;
}

export function isAutoplayBlockedError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  return (error as { name?: string }).name === "NotAllowedError";
}

export function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  return (error as { name?: string }).name === "AbortError";
}
