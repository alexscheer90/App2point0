import {
  type AudioEngine,
  type AudioEngineFactory,
  type AudioEngineHandlers,
  type AudioPauseReason,
  type AudioProgressState,
  type AudioStatus,
  type AudioStorage,
  type AudioTrack,
  AUDIO_PROGRESS_STORAGE_KEY,
  clampPlaybackRate,
  completeEpisodeProgress,
  loadAudioProgressState,
  recordEpisodeProgress,
  resumePositionFor,
  saveAudioProgressState,
  shouldMarkEpisodeCompleted,
  withPlaybackRate,
  isAbortError,
  isAutoplayBlockedError,
} from "@shared/audioPlayback";

export const AUDIO_CONNECT_TIMEOUT_MS = 15_000;
export const AUDIO_STALL_TIMEOUT_MS = 8_000;
export const AUDIO_PROGRESS_SAVE_INTERVAL_MS = 2_500;
export const AUDIO_RECONNECT_DELAYS_MS = [2_000, 5_000, 10_000] as const;

const MESSAGES = {
  tapToPlay: "Tap play to start audio.",
  liveError:
    "This stream is not available right now. Try again or open the official listening link.",
  episodeError: "Could not play this episode. Check your connection and try again.",
  outputPaused: "Playback paused when your audio output changed. Tap Play to continue.",
  externalPaused: "Playback paused. Tap Play to continue.",
  noAudio: "This audio item has no playable link. Open the official listening link instead.",
} as const;

export interface AudioTransportSnapshot {
  currentTrack: AudioTrack | null;
  status: AudioStatus;
  errorMessage: string | null;
  notice: string | null;
}

export interface AudioPlaybackSnapshot {
  position: number;
  duration: number;
  rate: number;
}

export interface AudioControllerOptions {
  engineFactory: AudioEngineFactory;
  storage?: AudioStorage | null;
  storageKey?: string;
  now?: () => number;
  schedule?: (fn: () => void, ms: number) => unknown;
  cancel?: (handle: unknown) => void;
  isOnline?: () => boolean;
  isPageHidden?: () => boolean;
  connectTimeoutMs?: number;
  stallTimeoutMs?: number;
  progressSaveIntervalMs?: number;
  reconnectDelaysMs?: readonly number[];
}

interface InternalState extends AudioTransportSnapshot, AudioPlaybackSnapshot {
  progress: AudioProgressState;
}

function shallowEqual<T extends object>(a: T, b: T): boolean {
  for (const key of Object.keys(a) as Array<keyof T>) {
    if (a[key] !== b[key]) return false;
  }
  return true;
}

/**
 * The single playback authority. Only one track is loaded at a time, a track
 * only becomes "playing" after the engine confirms real playback, and podcast
 * progress is saved per episode in local storage without an account.
 */
export class AudioController {
  private readonly engineFactory: AudioEngineFactory;
  private readonly storage: AudioStorage | null;
  private readonly storageKey: string;
  private readonly clock: () => number;
  private readonly scheduleTask: (fn: () => void, ms: number) => unknown;
  private readonly cancelTask: (handle: unknown) => void;
  private readonly checkOnline: () => boolean;
  private readonly pageHidden: () => boolean;
  private readonly connectTimeoutMs: number;
  private readonly stallTimeoutMs: number;
  private readonly progressSaveIntervalMs: number;
  private readonly reconnectDelaysMs: readonly number[];

  private readonly listeners = new Set<() => void>();
  private state: InternalState;
  private transportSnapshot: AudioTransportSnapshot;
  private playbackSnapshot: AudioPlaybackSnapshot;
  private savedSnapshot: AudioProgressState;

  private engine: AudioEngine | null = null;
  private enginePromise: Promise<AudioEngine> | null = null;
  private engineLoaded = false;
  private destroyed = false;

  private requestToken = 0;
  private intentPlaying = false;
  private autoResumeOnOnline = false;
  private reconnectAttempt = 0;
  private lastProgressAt = 0;
  private lastSaveAt = 0;
  private hasPlaybackProgress = false;
  private pendingSeek: number | null = null;
  private lastExternalPauseAt = 0;

  private connectTimer: unknown = null;
  private stallTimer: unknown = null;
  private retryTimer: unknown = null;

  constructor(options: AudioControllerOptions) {
    this.engineFactory = options.engineFactory;
    this.storage = options.storage ?? null;
    this.storageKey = options.storageKey ?? AUDIO_PROGRESS_STORAGE_KEY;
    this.clock = options.now ?? (() => Date.now());
    this.scheduleTask =
      options.schedule ?? ((fn, ms) => setTimeout(fn, ms));
    this.cancelTask =
      options.cancel ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));
    this.checkOnline = options.isOnline ?? (() => true);
    this.pageHidden = options.isPageHidden ?? (() => false);
    this.connectTimeoutMs = options.connectTimeoutMs ?? AUDIO_CONNECT_TIMEOUT_MS;
    this.stallTimeoutMs = options.stallTimeoutMs ?? AUDIO_STALL_TIMEOUT_MS;
    this.progressSaveIntervalMs =
      options.progressSaveIntervalMs ?? AUDIO_PROGRESS_SAVE_INTERVAL_MS;
    this.reconnectDelaysMs = options.reconnectDelaysMs ?? AUDIO_RECONNECT_DELAYS_MS;

    const progress = loadAudioProgressState(this.storage, this.storageKey);
    this.state = {
      currentTrack: null,
      status: "idle",
      errorMessage: null,
      notice: null,
      position: 0,
      duration: 0,
      rate: progress.rate,
      progress,
    };
    this.transportSnapshot = this.pickTransport(this.state);
    this.playbackSnapshot = this.pickPlayback(this.state);
    this.savedSnapshot = progress;

    this.subscribe = this.subscribe.bind(this);
    this.getTransport = this.getTransport.bind(this);
    this.getPlayback = this.getPlayback.bind(this);
    this.getSavedProgress = this.getSavedProgress.bind(this);
    this.play = this.play.bind(this);
    this.pause = this.pause.bind(this);
    this.resume = this.resume.bind(this);
    this.retry = this.retry.bind(this);
    this.stop = this.stop.bind(this);
    this.seek = this.seek.bind(this);
    this.skip = this.skip.bind(this);
    this.setRate = this.setRate.bind(this);
    this.handleOnline = this.handleOnline.bind(this);
    this.handleAppVisible = this.handleAppVisible.bind(this);
    this.handlePageHide = this.handlePageHide.bind(this);
    this.destroy = this.destroy.bind(this);
  }

  // -------------------------------------------------------------------------
  // Store subscriptions
  // -------------------------------------------------------------------------

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getTransport(): AudioTransportSnapshot {
    return this.transportSnapshot;
  }

  getPlayback(): AudioPlaybackSnapshot {
    return this.playbackSnapshot;
  }

  getSavedProgress(): AudioProgressState {
    return this.savedSnapshot;
  }

  /** Complete snapshot for checks and diagnostics. */
  getSnapshot(): AudioTransportSnapshot & AudioPlaybackSnapshot & { progress: AudioProgressState } {
    return {
      currentTrack: this.state.currentTrack,
      status: this.state.status,
      errorMessage: this.state.errorMessage,
      notice: this.state.notice,
      position: this.state.position,
      duration: this.state.duration,
      rate: this.state.rate,
      progress: this.state.progress,
    };
  }

  private pickTransport(state: InternalState): AudioTransportSnapshot {
    return {
      currentTrack: state.currentTrack,
      status: state.status,
      errorMessage: state.errorMessage,
      notice: state.notice,
    };
  }

  private pickPlayback(state: InternalState): AudioPlaybackSnapshot {
    return { position: state.position, duration: state.duration, rate: state.rate };
  }

  private update(patch: Partial<InternalState>): void {
    let changed = false;
    for (const key of Object.keys(patch) as Array<keyof InternalState>) {
      if (this.state[key] !== patch[key]) {
        changed = true;
        break;
      }
    }
    if (!changed) return;
    this.state = { ...this.state, ...patch };
    this.notify();
  }

  private notify(): void {
    const nextTransport = this.pickTransport(this.state);
    if (!shallowEqual(this.transportSnapshot, nextTransport)) {
      this.transportSnapshot = nextTransport;
    }
    const nextPlayback = this.pickPlayback(this.state);
    if (!shallowEqual(this.playbackSnapshot, nextPlayback)) {
      this.playbackSnapshot = nextPlayback;
    }
    if (this.savedSnapshot !== this.state.progress) {
      this.savedSnapshot = this.state.progress;
    }
    for (const listener of Array.from(this.listeners)) {
      listener();
    }
  }

  // -------------------------------------------------------------------------
  // Timers
  // -------------------------------------------------------------------------

  private clearConnectTimer(): void {
    if (this.connectTimer !== null) {
      this.cancelTask(this.connectTimer);
      this.connectTimer = null;
    }
  }

  private clearStallTimer(): void {
    if (this.stallTimer !== null) {
      this.cancelTask(this.stallTimer);
      this.stallTimer = null;
    }
  }

  private clearRetryTimer(): void {
    if (this.retryTimer !== null) {
      this.cancelTask(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private clearTimers(): void {
    this.clearConnectTimer();
    this.clearStallTimer();
    this.clearRetryTimer();
  }

  private now(): number {
    return this.clock();
  }

  private armConnectTimer(token: number): void {
    this.clearConnectTimer();
    this.connectTimer = this.scheduleTask(() => {
      this.connectTimer = null;
      if (token !== this.requestToken || !this.intentPlaying || this.destroyed) return;
      if (this.state.status !== "loading" && this.state.status !== "reconnecting") return;
      if (this.pageHidden()) {
        this.armConnectTimer(token);
        return;
      }
      this.handleFailure(Object.assign(new Error("connect-timeout"), { name: "ConnectTimeout" }));
    }, this.connectTimeoutMs);
  }

  /**
   * Live radio needs a real moving playhead to stay "playing". On-demand audio
   * gets one buffering window before a friendly error preserves the place.
   */
  private armStallTimer(allowBuffering = false): void {
    this.clearStallTimer();
    const track = this.state.currentTrack;
    if (!track || !this.intentPlaying || this.destroyed) return;
    const status = this.state.status;
    if (status !== "playing" && !(allowBuffering && status === "loading")) return;
    const token = this.requestToken;

    this.stallTimer = this.scheduleTask(() => {
      this.stallTimer = null;
      if (token !== this.requestToken || !this.intentPlaying || this.destroyed) return;
      if (!this.state.currentTrack) return;
      const currentStatus = this.state.status;
      if (currentStatus !== "playing" && !(allowBuffering && currentStatus === "loading")) return;
      if (this.pageHidden()) {
        this.armStallTimer(allowBuffering);
        return;
      }
      if (this.now() - this.lastProgressAt < this.stallTimeoutMs) {
        this.armStallTimer(allowBuffering);
        return;
      }
      if (currentStatus === "playing" && this.state.currentTrack.kind === "live") {
        this.handleFailure(Object.assign(new Error("stream-stalled"), { name: "StallError" }));
        return;
      }
      if (currentStatus === "loading" && allowBuffering) {
        this.handleFailure(Object.assign(new Error("playback-stalled"), { name: "StallError" }));
        return;
      }
      // On-demand audio buffered mid-episode: never keep claiming "playing"
      // while no audio moves. Give the browser one more window to recover.
      this.update({ status: "loading" });
      this.armStallTimer(true);
    }, this.stallTimeoutMs);
  }

  // -------------------------------------------------------------------------
  // Engine lifecycle
  // -------------------------------------------------------------------------

  private bindEngine(engine: AudioEngine): void {
    const handlers: AudioEngineHandlers = {
      onPlaying: (id) => this.handleEnginePlaying(id),
      onPaused: (id, reason) => this.handleEnginePaused(id, reason),
      onEnded: (id) => this.handleEngineEnded(id),
      onError: (id, error) => this.handleEngineError(id, error),
      onProgress: (id, position, duration) =>
        this.handleEngineProgress(id, position, duration),
      onOutputChange: (output) => this.handleEngineOutputChange(output),
    };
    engine.setHandlers(handlers);
  }

  private resolveEngine(
    onReady: (engine: AudioEngine) => void,
    onError: (error: unknown) => void,
  ): void {
    if (this.engine) {
      onReady(this.engine);
      return;
    }
    if (this.enginePromise) {
      this.enginePromise.then(onReady, onError);
      return;
    }
    let created: AudioEngine | Promise<AudioEngine>;
    try {
      created = this.engineFactory();
    } catch (error) {
      onError(error);
      return;
    }
    if (created && typeof (created as Promise<AudioEngine>).then === "function") {
      this.enginePromise = Promise.resolve(created).then(
        (engine) => {
          if (this.destroyed) {
            try {
              const result = engine.destroy();
              if (result && typeof (result as Promise<void>).catch === "function") {
                void (result as Promise<void>).catch(() => {});
              }
            } catch {
              // Ignore cleanup failures after unmount.
            }
            throw new Error("Audio player was closed.");
          }
          this.engine = engine;
          this.enginePromise = null;
          this.bindEngine(engine);
          return engine;
        },
        (error) => {
          this.enginePromise = null;
          throw error;
        },
      );
      this.enginePromise.then(onReady, onError);
    } else {
      this.engine = created as AudioEngine;
      this.enginePromise = Promise.resolve(this.engine);
      this.bindEngine(this.engine);
      onReady(this.engine);
    }
  }

  private loadIntoEngine(
    engine: AudioEngine,
    track: AudioTrack,
    startAt: number,
    token: number,
  ): void {
    const performLoad = () => {
      if (token !== this.requestToken || !this.intentPlaying || this.destroyed) return;
      this.engineLoaded = true;
      try {
        const result = engine.load(track, {
          startAt,
          rate: this.state.rate,
          autoplay: true,
        });
        Promise.resolve(result).catch((error) => {
          if (token !== this.requestToken || !this.intentPlaying || this.destroyed) return;
          if (isAbortError(error)) return;
          this.handleFailure(error);
        });
      } catch (error) {
        if (token !== this.requestToken || this.destroyed) return;
        this.handleFailure(error);
      }
    };

    if (!this.engineLoaded) {
      performLoad();
      return;
    }
    let stopResult: Promise<void> | void;
    try {
      stopResult = engine.stop();
    } catch {
      stopResult = undefined;
    }
    if (stopResult && typeof (stopResult as Promise<void>).then === "function") {
      Promise.resolve(stopResult)
        .catch(() => {})
        .then(() => {
          if (token !== this.requestToken || !this.intentPlaying || this.destroyed) return;
          performLoad();
        });
    } else {
      performLoad();
    }
  }

  private releaseEngineSession(): void {
    const engine = this.engine;
    const wasLoaded = this.engineLoaded;
    this.engineLoaded = false;
    if (!engine || !wasLoaded) return;
    try {
      const result = engine.stop();
      if (result && typeof (result as Promise<void>).catch === "function") {
        void (result as Promise<void>).catch(() => {});
      }
    } catch {
      // A failed cleanup must not break the player UI.
    }
  }

  // -------------------------------------------------------------------------
  // Public actions
  // -------------------------------------------------------------------------

  play(track: AudioTrack, options: { restart?: boolean } = {}): void {
    if (this.destroyed) return;
    const current = this.state.currentTrack;
    if (current && current.id === track.id) {
      const status = this.state.status;
      if (status === "playing" || status === "loading" || status === "reconnecting") return;
      if (status === "ended") {
        this.startTrack(track, { startAt: 0 });
        return;
      }
      if (status === "paused") {
        this.resume();
        return;
      }
      if (status === "error") {
        this.retry();
        return;
      }
    }
    if (!track.streamUrl) {
      if (this.state.currentTrack) this.flushProgress();
      this.intentPlaying = false;
      this.autoResumeOnOnline = false;
      this.pendingSeek = null;
      this.requestToken += 1;
      this.clearTimers();
      this.releaseEngineSession();
      this.update({
        currentTrack: track,
        status: "error",
        errorMessage: MESSAGES.noAudio,
        notice: null,
        position: 0,
        duration: 0,
      });
      return;
    }
    this.reconnectAttempt = 0;
    this.startTrack(track, { startAt: options.restart ? 0 : this.initialStartAt(track) });
  }

  pause(): void {
    const track = this.state.currentTrack;
    if (!track || this.destroyed) return;
    const status = this.state.status;
    if (status === "idle" || status === "paused" || status === "ended") return;

    const releaseSession =
      status === "loading" || status === "reconnecting" || status === "error";
    this.intentPlaying = false;
    this.autoResumeOnOnline = false;
    this.requestToken += 1;
    this.clearTimers();
    this.pendingSeek = null;
    this.lastExternalPauseAt = 0;
    this.flushProgress();
    this.update({ status: "paused", errorMessage: null, notice: null });

    const engine = this.engine;
    if (!engine) return;
    try {
      const result = releaseSession ? engine.stop() : engine.pause();
      if (releaseSession) this.engineLoaded = false;
      if (result && typeof (result as Promise<void>).catch === "function") {
        void (result as Promise<void>).catch(() => {});
      }
    } catch {
      // Keep the paused state even if the native pause call fails.
    }
  }

  resume(): void {
    const track = this.state.currentTrack;
    if (!track || this.destroyed) return;
    const status = this.state.status;
    if (status === "playing" || status === "loading" || status === "reconnecting") return;
    if (status === "idle") return;
    if (status === "ended") {
      this.reconnectAttempt = 0;
      this.startTrack(track, { startAt: 0 });
      return;
    }
    if (status === "error") {
      this.retry();
      return;
    }

    this.autoResumeOnOnline = false;
    if (track.kind === "live") {
      // A paused live stream can be stale, so reconnect at the live edge.
      this.reconnectAttempt = 0;
      this.startTrack(track, { startAt: 0 });
      return;
    }

    const pendingSeek = this.pendingSeek;
    if (pendingSeek !== null) {
      this.pendingSeek = null;
      this.reconnectAttempt = 0;
      this.startTrack(track, { startAt: pendingSeek });
      return;
    }
    if (!this.engineLoaded || !this.engine) {
      this.reconnectAttempt = 0;
      this.startTrack(track, { startAt: this.initialStartAt(track) });
      return;
    }

    const token = ++this.requestToken;
    this.intentPlaying = true;
    this.lastProgressAt = this.now();
    this.lastSaveAt = this.now();
    this.hasPlaybackProgress = false;
    this.clearTimers();
    this.update({ status: "loading", errorMessage: null, notice: null });
    this.armConnectTimer(token);

    const engine = this.engine;
    try {
      const result = engine.play();
      Promise.resolve(result).catch((error) => {
        if (token !== this.requestToken || !this.intentPlaying || this.destroyed) return;
        if (isAbortError(error)) return;
        this.handleFailure(error);
      });
    } catch (error) {
      if (token === this.requestToken) this.handleFailure(error);
    }
  }

  retry(): void {
    const track = this.state.currentTrack;
    if (!track || this.destroyed) return;
    this.autoResumeOnOnline = false;
    this.reconnectAttempt = 0;
    this.pendingSeek = null;
    this.startTrack(track, { startAt: this.initialStartAt(track) });
  }

  stop(): void {
    if (this.destroyed) return;
    if (this.state.currentTrack) this.flushProgress();
    this.intentPlaying = false;
    this.autoResumeOnOnline = false;
    this.reconnectAttempt = 0;
    this.pendingSeek = null;
    this.hasPlaybackProgress = false;
    this.lastExternalPauseAt = 0;
    this.requestToken += 1;
    this.clearTimers();
    this.update({
      currentTrack: null,
      status: "idle",
      errorMessage: null,
      notice: null,
      position: 0,
      duration: 0,
    });
    this.releaseEngineSession();
  }

  seek(positionInput: number): void {
    const track = this.state.currentTrack;
    if (!track || track.kind !== "on_demand" || this.destroyed) return;
    const status = this.state.status;
    if (
      status === "idle" ||
      status === "loading" ||
      status === "reconnecting" ||
      status === "error"
    ) {
      return;
    }
    const duration =
      this.state.duration > 0
        ? this.state.duration
        : Number(track.durationSeconds) > 0
          ? Number(track.durationSeconds)
          : 0;
    let target = Number(positionInput);
    if (!Number.isFinite(target)) return;
    target = Math.max(0, target);
    if (duration > 0) target = Math.min(target, duration);

    this.hasPlaybackProgress = true;
    if (status === "ended" || status === "paused") {
      this.pendingSeek = target;
      this.update({
        position: target,
        status: status === "ended" ? "paused" : status,
        notice: null,
      });
      this.saveEpisodeProgress(target, duration, this.now(), false);
      return;
    }

    this.pendingSeek = null;
    this.lastProgressAt = this.now();
    this.update({ position: target, notice: null });
    this.saveEpisodeProgress(target, duration, this.now(), false);
    if (this.engine) {
      try {
        const result = this.engine.seek(target);
        if (result && typeof (result as Promise<void>).catch === "function") {
          void (result as Promise<void>).catch(() => {});
        }
      } catch {
        // The next progress event corrects the displayed position.
      }
    }
    this.armStallTimer();
  }

  skip(deltaSeconds: number): void {
    const track = this.state.currentTrack;
    if (!track || track.kind !== "on_demand") return;
    const duration = this.state.duration > 0 ? this.state.duration : 0;
    let target = this.state.position + deltaSeconds;
    if (duration > 0) target = Math.min(duration, Math.max(0, target));
    else target = Math.max(0, target);
    this.seek(target);
  }

  setRate(rateInput: number): void {
    if (this.destroyed) return;
    const rate = clampPlaybackRate(rateInput);
    if (rate === this.state.rate && rate === this.state.progress.rate) return;
    const progress = withPlaybackRate(this.state.progress, rate);
    this.state = { ...this.state, rate, progress };
    saveAudioProgressState(this.storage, progress, this.storageKey);
    this.notify();
    if (this.engine) {
      try {
        const result = this.engine.setRate(rate);
        if (result && typeof (result as Promise<void>).catch === "function") {
          void (result as Promise<void>).catch(() => {});
        }
      } catch {
        // Keep the chosen rate for the next load.
      }
    }
  }

  handleOnline(): void {
    if (this.destroyed) return;
    const track = this.state.currentTrack;
    if (!track) return;
    if (this.intentPlaying && this.state.status === "reconnecting") {
      if (this.retryTimer !== null) {
        this.clearRetryTimer();
        this.startTrack(track, { startAt: 0, reconnecting: true });
      } else if (this.checkOnline()) {
        this.startTrack(track, { startAt: 0, reconnecting: true });
      }
      return;
    }
    if (this.state.status === "error" && this.autoResumeOnOnline) {
      this.autoResumeOnOnline = false;
      this.retry();
    }
  }

  handlePageHide(): void {
    if (this.destroyed) return;
    this.flushProgress();
  }

  handleAppVisible(): void {
    if (this.destroyed) return;
    const track = this.state.currentTrack;
    if (!track || this.pageHidden()) return;
    if (this.intentPlaying && this.state.status === "loading" && this.stallTimer !== null) {
      // Was buffering mid-episode when the app was hidden.
      this.lastProgressAt = this.now();
      this.armStallTimer(true);
    } else if (this.intentPlaying && this.state.status === "playing") {
      this.lastProgressAt = this.now();
      this.armStallTimer(false);
    }
    if (this.engine && this.engineLoaded && this.engine.resync) {
      try {
        const result = this.engine.resync();
        if (result && typeof (result as Promise<void>).catch === "function") {
          void (result as Promise<void>).catch(() => {});
        }
      } catch {
        // Resync is an optional enhancement.
      }
    }
  }

  destroy(): void {
    if (this.destroyed) return;
    if (this.state.currentTrack) this.flushProgress();
    this.destroyed = true;
    this.intentPlaying = false;
    this.requestToken += 1;
    this.clearTimers();
    const engine = this.engine;
    this.engine = null;
    this.enginePromise = null;
    this.engineLoaded = false;
    this.state = {
      ...this.state,
      currentTrack: null,
      status: "idle",
      errorMessage: null,
      notice: null,
      position: 0,
      duration: 0,
    };
    this.listeners.clear();
    if (engine) {
      try {
        const result = engine.destroy();
        if (result && typeof (result as Promise<void>).catch === "function") {
          void (result as Promise<void>).catch(() => {});
        }
      } catch {
        // Unmount cleanup is best effort.
      }
    }
  }

  // -------------------------------------------------------------------------
  // Internal playback flow
  // -------------------------------------------------------------------------

  private initialStartAt(track: AudioTrack): number {
    if (track.kind !== "on_demand" || !track.progressKey) return 0;
    return resumePositionFor(this.state.progress.episodes[track.progressKey]);
  }

  private startTrack(
    track: AudioTrack,
    options: { startAt: number; reconnecting?: boolean },
  ): void {
    if (this.destroyed) return;
    const previous = this.state.currentTrack;
    if (previous && previous.id !== track.id) this.flushProgress();

    this.clearTimers();
    const token = ++this.requestToken;
    this.intentPlaying = true;
    this.autoResumeOnOnline = false;
    this.pendingSeek = null;
    this.hasPlaybackProgress = false;
    this.lastProgressAt = this.now();
    this.lastSaveAt = this.now();
    this.lastExternalPauseAt = 0;
    if (!options.reconnecting) this.reconnectAttempt = 0;

    const startAt = Number.isFinite(options.startAt) ? Math.max(0, options.startAt) : 0;
    const duration =
      track.kind === "on_demand"
        ? Math.max(
            Number(track.durationSeconds) > 0 ? Number(track.durationSeconds) : 0,
            previous?.id === track.id ? this.state.duration : 0,
          )
        : 0;
    this.update({
      currentTrack: track,
      status: options.reconnecting ? "reconnecting" : "loading",
      errorMessage: null,
      notice: null,
      position: startAt,
      duration,
    });
    this.armConnectTimer(token);

    this.resolveEngine(
      (engine) => {
        if (token !== this.requestToken || !this.intentPlaying || this.destroyed) return;
        this.loadIntoEngine(engine, track, startAt, token);
      },
      (error) => {
        if (token !== this.requestToken || !this.intentPlaying || this.destroyed) return;
        this.handleFailure(error);
      },
    );
  }

  private handleFailure(error: unknown): void {
    const track = this.state.currentTrack;
    if (!track || this.destroyed || !this.intentPlaying) return;
    const status = this.state.status;
    if (status === "idle" || status === "paused" || status === "error" || status === "ended") {
      return;
    }
    if (this.retryTimer !== null) return;

    this.clearConnectTimer();
    this.clearStallTimer();

    if (isAutoplayBlockedError(error)) {
      this.intentPlaying = false;
      this.autoResumeOnOnline = false;
      this.flushProgress();
      this.releaseEngineSession();
      this.update({ status: "error", errorMessage: MESSAGES.tapToPlay, notice: null });
      return;
    }

    if (track.kind === "live") {
      this.releaseEngineSession();
      if (!this.checkOnline()) {
        this.lastProgressAt = this.now();
        this.update({ status: "reconnecting", errorMessage: null, notice: null });
        return;
      }
      const delays = this.reconnectDelaysMs;
      if (this.reconnectAttempt < delays.length) {
        const delay = delays[this.reconnectAttempt];
        this.reconnectAttempt += 1;
        this.update({ status: "reconnecting", errorMessage: null, notice: null });
        this.retryTimer = this.scheduleTask(() => {
          this.retryTimer = null;
          if (this.destroyed || !this.intentPlaying) return;
          if (this.state.currentTrack?.id !== track.id) return;
          this.startTrack(track, { startAt: 0, reconnecting: true });
        }, delay);
        return;
      }
      this.intentPlaying = false;
      this.autoResumeOnOnline = true;
      this.update({ status: "error", errorMessage: MESSAGES.liveError, notice: null });
      return;
    }

    this.intentPlaying = false;
    this.autoResumeOnOnline = true;
    this.flushProgress();
    this.releaseEngineSession();
    this.update({ status: "error", errorMessage: MESSAGES.episodeError, notice: null });
  }

  // -------------------------------------------------------------------------
  // Engine event handlers
  // -------------------------------------------------------------------------

  private currentTrackForEvent(id: string): AudioTrack | null {
    if (this.destroyed || !this.intentPlaying) return null;
    const track = this.state.currentTrack;
    if (!track || track.id !== id) return null;
    const status = this.state.status;
    if (status === "idle" || status === "paused" || status === "error" || status === "ended") {
      return null;
    }
    return track;
  }

  private handleEnginePlaying(id: string): void {
    const current = this.state.currentTrack;
    if (this.destroyed || !current || current.id !== id) return;
    if (this.state.status === "paused") {
      // A lock-screen, headphone or browser Play command can resume the
      // engine without the app UI calling resume(). Reflect real audio.
      if (!this.engineLoaded) return;
      const pendingSeek = this.pendingSeek;
      this.pendingSeek = null;
      this.intentPlaying = true;
      this.autoResumeOnOnline = false;
      this.requestToken += 1;
      this.clearTimers();
      this.lastProgressAt = this.now();
      this.lastSaveAt = this.now();
      this.hasPlaybackProgress = false;
      this.update({
        status: "playing",
        errorMessage: null,
        notice: null,
        ...(pendingSeek !== null ? { position: pendingSeek } : {}),
      });
      if (pendingSeek !== null && this.engine) {
        try {
          const result = this.engine.seek(pendingSeek);
          if (result && typeof (result as Promise<void>).catch === "function") {
            void (result as Promise<void>).catch(() => {});
          }
        } catch {
          // The next progress event corrects the position.
        }
      }
      this.armStallTimer();
      return;
    }
    const track = this.currentTrackForEvent(id);
    if (!track) return;
    this.clearConnectTimer();
    this.clearRetryTimer();
    this.reconnectAttempt = 0;
    this.lastProgressAt = this.now();
    this.update({ status: "playing", errorMessage: null, notice: null });
    this.armStallTimer();
  }

  private handleEngineProgress(id: string, rawPosition: number, rawDuration: number): void {
    const track = this.currentTrackForEvent(id);
    if (!track) return;
    const now = this.now();
    this.lastProgressAt = now;
    this.hasPlaybackProgress = true;
    this.clearConnectTimer();
    this.clearRetryTimer();
    this.reconnectAttempt = 0;

    const reportedDuration = Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : 0;
    const duration =
      track.kind === "live"
        ? 0
        : reportedDuration ||
          (Number(track.durationSeconds) > 0 ? Number(track.durationSeconds) : 0) ||
          this.state.duration;
    let position = Number.isFinite(rawPosition) ? Math.max(0, rawPosition) : 0;
    if (duration > 0) position = Math.min(position, duration);

    this.update({
      status: "playing",
      errorMessage: null,
      notice: null,
      position,
      duration,
    });
    this.armStallTimer();

    if (track.kind === "on_demand" && track.progressKey) {
      const completed = duration > 0 && shouldMarkEpisodeCompleted(position, duration);
      const previous = this.state.progress.episodes[track.progressKey];
      const clearedCompletion = Boolean(previous?.completed) && !completed;
      if (
        completed ||
        clearedCompletion ||
        now - this.lastSaveAt >= this.progressSaveIntervalMs
      ) {
        this.saveEpisodeProgress(position, duration, now, completed);
      }
    }
  }

  private handleEnginePaused(id: string, reason?: AudioPauseReason): void {
    const track = this.currentTrackForEvent(id);
    if (!track) return;
    this.intentPlaying = false;
    this.autoResumeOnOnline = false;
    this.requestToken += 1;
    this.clearTimers();
    this.flushProgress();
    const now = this.now();
    this.lastExternalPauseAt = now;
    const notice =
      reason === "output"
        ? MESSAGES.outputPaused
        : reason === "interruption" || reason === "external"
          ? MESSAGES.externalPaused
          : null;
    this.update({ status: "paused", errorMessage: null, notice });
  }

  private handleEngineOutputChange(_output: unknown): void {
    const track = this.state.currentTrack;
    if (!track || this.destroyed) return;
    const status = this.state.status;
    if (status === "playing" || status === "loading" || status === "reconnecting") {
      if (!this.intentPlaying) return;
      this.intentPlaying = false;
      this.autoResumeOnOnline = false;
      this.requestToken += 1;
      this.clearTimers();
      this.flushProgress();
      this.lastExternalPauseAt = this.now();
      this.update({
        status: "paused",
        errorMessage: null,
        notice: MESSAGES.outputPaused,
      });
      return;
    }
    if (
      status === "paused" &&
      this.lastExternalPauseAt > 0 &&
      this.now() - this.lastExternalPauseAt < 2000 &&
      this.state.notice !== MESSAGES.outputPaused
    ) {
      this.update({ notice: MESSAGES.outputPaused });
    }
  }

  private handleEngineEnded(id: string): void {
    const track = this.currentTrackForEvent(id);
    if (!track) return;
    if (track.kind === "live") {
      this.handleFailure(Object.assign(new Error("stream-ended"), { name: "StreamEnded" }));
      return;
    }
    this.intentPlaying = false;
    this.requestToken += 1;
    this.clearTimers();
    this.reconnectAttempt = 0;
    const now = this.now();
    const duration =
      this.state.duration > 0
        ? this.state.duration
        : Number(track.durationSeconds) > 0
          ? Number(track.durationSeconds)
          : this.state.position;
    const position = duration > 0 ? duration : this.state.position;
    this.hasPlaybackProgress = true;

    let progress = this.state.progress;
    if (track.progressKey) {
      const result = completeEpisodeProgress(
        progress,
        track.progressKey,
        position,
        duration,
        now,
      );
      if (result.changed) {
        progress = result.state;
        saveAudioProgressState(this.storage, progress, this.storageKey);
        this.lastSaveAt = now;
      }
    }
    this.state = { ...this.state, progress };
    this.update({
      status: "ended",
      errorMessage: null,
      notice: null,
      position,
      duration,
    });
    this.releaseEngineSession();
  }

  private handleEngineError(id: string, error?: unknown): void {
    const track = this.currentTrackForEvent(id);
    if (!track) return;
    this.handleFailure(error);
  }

  // -------------------------------------------------------------------------
  // Saved podcast progress
  // -------------------------------------------------------------------------

  private saveEpisodeProgress(
    positionInput: number,
    durationInput: number,
    now: number,
    forceComplete: boolean,
  ): void {
    const track = this.state.currentTrack;
    if (!track || track.kind !== "on_demand" || !track.progressKey) return;
    const key = track.progressKey;
    const previous = this.state.progress.episodes[key];
    const duration =
      Number.isFinite(durationInput) && durationInput > 0
        ? durationInput
        : (previous?.duration ?? 0) || (Number(track.durationSeconds) > 0 ? Number(track.durationSeconds) : 0);
    const position = Number.isFinite(positionInput) ? Math.max(0, positionInput) : 0;
    const result = forceComplete
      ? completeEpisodeProgress(this.state.progress, key, position, duration, now)
      : recordEpisodeProgress(this.state.progress, key, position, duration, now);
    this.lastSaveAt = now;
    if (!result.changed) return;
    this.state = {
      ...this.state,
      progress: result.state,
      duration: this.state.duration > 0 ? this.state.duration : duration,
    };
    saveAudioProgressState(this.storage, result.state, this.storageKey);
    this.notify();
  }

  private flushProgress(): void {
    const track = this.state.currentTrack;
    if (!track || track.kind !== "on_demand" || !track.progressKey) return;
    if (!this.hasPlaybackProgress) return;
    const duration =
      this.state.duration > 0
        ? this.state.duration
        : Number(track.durationSeconds) > 0
          ? Number(track.durationSeconds)
          : 0;
    this.saveEpisodeProgress(this.state.position, duration, this.now(), false);
  }
}

export function createAudioController(options: AudioControllerOptions): AudioController {
  return new AudioController(options);
}
