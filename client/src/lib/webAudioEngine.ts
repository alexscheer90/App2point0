import {
  type AudioEngine,
  type AudioEngineHandlers,
  type AudioEngineLoadOptions,
  type AudioTrack,
  isAbortError,
} from "@shared/audioPlayback";

const WATCH_INTERVAL_MS = 250;
const PROGRESS_EPSILON = 0.02;

/**
 * Web playback adapter. The <audio> element is created only on the first play
 * call and removed on unmount, so media never delays app startup.
 *
 * A stream is only reported as playing when the playhead moves. The controller
 * treats that report as confirmation, which prevents a stalled or silent
 * stream from showing an active playback state.
 */
export function createWebAudioEngine(): AudioEngine {
  let handlers: AudioEngineHandlers | null = null;
  let audio: HTMLAudioElement | null = null;
  let activeId = "";
  let activeKind: "live" | "on_demand" = "live";
  let loadToken = 0;
  let rate = 1;
  let watchdogId: number | null = null;
  let lastReportedTime = -1;
  let ignorePauseUntil = 0;
  let destroyed = false;

  const now = () =>
    typeof performance !== "undefined" && typeof performance.now === "function"
      ? performance.now()
      : Date.now();

  function pollProgress(): void {
    if (!audio || !activeId || !handlers || destroyed || audio.paused) return;
    const rawTime = audio.currentTime;
    const time = Number.isFinite(rawTime) ? Math.max(0, rawTime) : 0;
    const rawDuration = audio.duration;
    const duration =
      activeKind === "on_demand" && Number.isFinite(rawDuration) && rawDuration > 0
        ? rawDuration
        : 0;
    if (activeKind === "live") {
      if (time === lastReportedTime) return;
    } else if (Math.abs(time - lastReportedTime) < PROGRESS_EPSILON) {
      return;
    }
    lastReportedTime = time;
    handlers.onProgress(activeId, time, duration);
  }

  function startWatchdog(): void {
    if (watchdogId !== null || typeof window === "undefined") return;
    watchdogId = window.setInterval(pollProgress, WATCH_INTERVAL_MS);
  }

  function stopWatchdog(): void {
    if (watchdogId !== null && typeof window !== "undefined") {
      window.clearInterval(watchdogId);
      watchdogId = null;
    }
  }

  function applyStartPosition(el: HTMLAudioElement, token: number, startAt: number): void {
    if (token !== loadToken || destroyed) return;
    try {
      if (Math.abs(el.currentTime - startAt) > 0.5) el.currentTime = startAt;
    } catch {
      // The next progress event will correct the position if seeking failed.
    }
  }

  function seekWhenReady(el: HTMLAudioElement, token: number, startAt: number): void {
    if (el.readyState >= 1) {
      applyStartPosition(el, token, startAt);
      return;
    }
    const onReady = () => {
      el.removeEventListener("loadedmetadata", onReady);
      el.removeEventListener("error", onReady);
      applyStartPosition(el, token, startAt);
    };
    el.addEventListener("loadedmetadata", onReady);
    el.addEventListener("error", onReady);
  }

  function handlePause(): void {
    if (!audio || !activeId || !handlers || destroyed) return;
    if (now() < ignorePauseUntil) return;
    // Natural completion fires pause around ended; let the ended handler mark
    // the episode completed instead of treating it as a manual pause.
    if (audio.ended) return;
    const rawDuration = audio.duration;
    if (
      activeKind === "on_demand" &&
      Number.isFinite(rawDuration) &&
      rawDuration > 0 &&
      audio.currentTime >= rawDuration - 0.05
    ) {
      return;
    }
    stopWatchdog();
    // A pause we did not request comes from the browser, the OS or a remote
    // device (for example a phone call or headphones). Own pauses happen
    // inside the ignore window so they never reach this branch.
    handlers.onPaused(activeId, "external");
  }

  function handleEnded(): void {
    if (!audio || !activeId || !handlers || destroyed) return;
    stopWatchdog();
    const id = activeId;
    activeId = "";
    lastReportedTime = -1;
    handlers.onEnded(id);
  }

  function handleError(): void {
    if (!audio || !activeId || !handlers || destroyed) return;
    if (!audio.src || !audio.error) return;
    stopWatchdog();
    handlers.onError(activeId, audio.error);
  }

  function ensureAudio(): HTMLAudioElement {
    if (audio) return audio;
    const el = new Audio();
    el.preload = "none";
    el.setAttribute("playsinline", "true");
    (el as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
    el.addEventListener("timeupdate", pollProgress);
    el.addEventListener("pause", handlePause);
    el.addEventListener("ended", handleEnded);
    el.addEventListener("error", handleError);
    audio = el;
    return el;
  }

  return {
    setHandlers(nextHandlers) {
      handlers = nextHandlers;
    },

    load(track: AudioTrack, options: AudioEngineLoadOptions) {
      if (destroyed) return;
      const el = ensureAudio();
      const token = ++loadToken;
      activeId = track.id;
      activeKind = track.kind;
      rate = options.rate;
      lastReportedTime = options.startAt > 0 ? options.startAt - 0.25 : -1;
      ignorePauseUntil = now() + 400;
      stopWatchdog();
      try {
        el.pause();
      } catch {
        // A fresh element has nothing to pause.
      }
      el.src = track.streamUrl;
      try {
        el.defaultPlaybackRate = rate;
        el.playbackRate = rate;
      } catch {
        // Some browsers reject rate changes before metadata loads.
      }
      el.load();
      if (options.startAt > 0) {
        try {
          el.currentTime = options.startAt;
        } catch {
          // Apply again once metadata arrives.
        }
        seekWhenReady(el, token, options.startAt);
      }
      startWatchdog();
      if (!options.autoplay) return;

      let playPromise: Promise<void> | undefined;
      try {
        playPromise = el.play();
      } catch (error) {
        throw error;
      }
      if (!playPromise) return;
      return playPromise.then(
        () => undefined,
        (error: unknown) => {
          if (token !== loadToken || destroyed || isAbortError(error)) return;
          throw error;
        },
      );
    },

    play() {
      if (destroyed) return;
      const el = ensureAudio();
      if (!activeId) return;
      ignorePauseUntil = now() + 300;
      startWatchdog();
      const playPromise = el.play();
      if (!playPromise) return;
      return playPromise.then(() => undefined);
    },

    pause() {
      ignorePauseUntil = now() + 400;
      stopWatchdog();
      if (audio) {
        try {
          audio.pause();
        } catch {
          // Nothing loaded.
        }
      }
    },

    stop() {
      loadToken += 1;
      activeId = "";
      lastReportedTime = -1;
      ignorePauseUntil = now() + 300;
      stopWatchdog();
      const el = audio;
      if (!el) return;
      try {
        el.pause();
      } catch {
        // Ignore.
      }
      el.removeAttribute("src");
      try {
        el.load();
      } catch {
        // Ignore.
      }
    },

    seek(position: number) {
      if (!audio || !activeId || destroyed) return;
      const target = Math.max(0, Number.isFinite(position) ? position : 0);
      try {
        audio.currentTime = target;
        lastReportedTime = target - 0.25;
      } catch {
        // Ignore a seek before metadata; the engine does not call seek then.
      }
    },

    setRate(value: number) {
      rate = value;
      if (!audio) return;
      try {
        audio.defaultPlaybackRate = rate;
        audio.playbackRate = rate;
      } catch {
        // Keep the rate for the next load.
      }
    },

    resync() {
      if (!audio || !activeId || !handlers || destroyed) return;
      if (audio.paused) {
        if (now() < ignorePauseUntil) return;
        stopWatchdog();
        handlers.onPaused(activeId, "external");
      } else {
        startWatchdog();
        pollProgress();
      }
    },

    destroy() {
      destroyed = true;
      loadToken += 1;
      activeId = "";
      lastReportedTime = -1;
      stopWatchdog();
      const el = audio;
      audio = null;
      if (!el) return;
      try {
        el.pause();
      } catch {
        // Ignore.
      }
      el.removeAttribute("src");
      try {
        el.load();
      } catch {
        // Ignore.
      }
      el.removeEventListener("timeupdate", pollProgress);
      el.removeEventListener("pause", handlePause);
      el.removeEventListener("ended", handleEnded);
      el.removeEventListener("error", handleError);
    },
  };
}
