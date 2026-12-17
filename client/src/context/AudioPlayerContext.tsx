import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

export interface AudioTrack {
  id: string;
  title: string;
  provider: string;
  streamUrl: string;
}

export type AudioStatus = "idle" | "loading" | "playing" | "paused" | "error";

interface AudioPlayerContextValue {
  currentTrack: AudioTrack | null;
  status: AudioStatus;
  errorMessage: string | null;
  play: (track: AudioTrack) => void;
  pause: () => void;
  resume: () => void;
  stop: () => void;
}

const AudioPlayerContext = createContext<AudioPlayerContextValue | null>(null);

const CONNECT_TIMEOUT_MS = 15_000;
const STALL_TIMEOUT_MS = 8_000;
const WATCHDOG_INTERVAL_MS = 250;
const PROGRESS_STEP_SECONDS = 0.05;

function errorLabel(error: unknown): string {
  const name = error instanceof Error || error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError") return "Tap play to start audio.";
  return "Could not connect to this stream.";
}

/**
 * Mark the page as media playback on browsers that support the Audio Session
 * API (iOS Safari 16.4+), so the stream uses the playback audio route.
 */
function requestPlaybackAudioSession() {
  try {
    const nav = navigator as Navigator & { audioSession?: { type?: string } };
    if (nav.audioSession && "type" in nav.audioSession) {
      nav.audioSession.type = "playback";
    }
  } catch {
    // The Audio Session API is optional.
  }
}

export function AudioPlayerProvider({ children }: { children: React.ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const currentTrackRef = useRef<AudioTrack | null>(null);
  const requestRef = useRef(0);
  const connectTimerRef = useRef<number | null>(null);
  const statusRef = useRef<AudioStatus>("idle");
  const confirmedRef = useRef(false);
  const lastProgressRef = useRef({ time: 0, at: 0 });

  const [currentTrack, setCurrentTrack] = useState<AudioTrack | null>(null);
  const [status, setStatus] = useState<AudioStatus>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const updateStatus = useCallback((next: AudioStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const clearConnectTimer = useCallback(() => {
    if (connectTimerRef.current !== null) {
      window.clearTimeout(connectTimerRef.current);
      connectTimerRef.current = null;
    }
  }, []);

  const failPlayback = useCallback(
    (message: string) => {
      clearConnectTimer();
      confirmedRef.current = false;
      updateStatus("error");
      setErrorMessage(message);
      audioRef.current?.pause();
    },
    [clearConnectTimer, updateStatus],
  );

  // A stream only counts as playing after its playback position actually
  // advances. Some browsers fire "playing" (or accept play()) while producing
  // no audio, so "Live Audio" must wait for real progress.
  const watchProgress = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !currentTrackRef.current) return;
    if (audio.paused) return;

    const now = performance.now();
    const currentTime = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
    const last = lastProgressRef.current;
    const currentStatus = statusRef.current;

    if (currentTime > last.time + PROGRESS_STEP_SECONDS) {
      lastProgressRef.current = { time: currentTime, at: now };
      if (!confirmedRef.current) {
        confirmedRef.current = true;
        clearConnectTimer();
      }
      if (currentStatus === "loading") updateStatus("playing");
      return;
    }

    if (currentStatus !== "loading" && currentStatus !== "playing") return;
    if (document.visibilityState !== "visible") return;
    if (confirmedRef.current && now - last.at >= STALL_TIMEOUT_MS) {
      failPlayback("Audio stopped. Tap to try again.");
    }
  }, [clearConnectTimer, failPlayback, updateStatus]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handleBuffering = () => {
      if (statusRef.current === "playing" || statusRef.current === "loading") {
        updateStatus("loading");
      }
    };
    const handlePause = () => {
      if (statusRef.current === "playing") {
        confirmedRef.current = false;
        lastProgressRef.current = { time: audio.currentTime || 0, at: performance.now() };
        updateStatus("paused");
      }
    };
    const handleEnded = () => {
      clearConnectTimer();
      if (!currentTrackRef.current) return;
      confirmedRef.current = false;
      updateStatus("paused");
    };
    const handleError = () => {
      if (!audio.src || !currentTrackRef.current) return;
      failPlayback("Could not connect to this stream.");
    };
    const handleVisibility = () => {
      if (!currentTrackRef.current) return;
      lastProgressRef.current = {
        time: Number.isFinite(audio.currentTime) ? audio.currentTime : 0,
        at: performance.now(),
      };
    };

    audio.addEventListener("waiting", handleBuffering);
    audio.addEventListener("stalled", handleBuffering);
    audio.addEventListener("pause", handlePause);
    audio.addEventListener("ended", handleEnded);
    audio.addEventListener("error", handleError);
    document.addEventListener("visibilitychange", handleVisibility);
    const watchdog = window.setInterval(watchProgress, WATCHDOG_INTERVAL_MS);

    return () => {
      window.clearInterval(watchdog);
      audio.removeEventListener("waiting", handleBuffering);
      audio.removeEventListener("stalled", handleBuffering);
      audio.removeEventListener("pause", handlePause);
      audio.removeEventListener("ended", handleEnded);
      audio.removeEventListener("error", handleError);
      document.removeEventListener("visibilitychange", handleVisibility);
      audio.pause();
    };
  }, [clearConnectTimer, failPlayback, updateStatus, watchProgress]);

  const startPlayback = useCallback(
    (track: AudioTrack) => {
      const audio = audioRef.current;
      if (!audio) return;
      const requestId = ++requestRef.current;

      requestPlaybackAudioSession();
      clearConnectTimer();
      currentTrackRef.current = track;
      setCurrentTrack(track);
      confirmedRef.current = false;
      lastProgressRef.current = { time: 0, at: performance.now() };
      updateStatus("loading");
      setErrorMessage(null);

      audio.pause();
      audio.src = track.streamUrl;

      connectTimerRef.current = window.setTimeout(() => {
        if (requestRef.current !== requestId) return;
        if (statusRef.current !== "loading") return;
        const currentAudio = audioRef.current;
        const connected = Boolean(currentAudio && currentAudio.readyState >= 2);
        failPlayback(
          connected
            ? "This stream is not playing audio right now."
            : "Could not connect to this stream.",
        );
      }, CONNECT_TIMEOUT_MS);

      const playPromise = audio.play();
      if (playPromise) {
        playPromise.catch((error: unknown) => {
          if (requestRef.current !== requestId) return;
          if (error instanceof Error || error instanceof DOMException) {
            if (error.name === "AbortError") return;
          }
          failPlayback(errorLabel(error));
        });
      }
    },
    [clearConnectTimer, failPlayback, updateStatus],
  );

  const pause = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    clearConnectTimer();
    confirmedRef.current = false;
    audio.pause();
    updateStatus("paused");
  }, [clearConnectTimer, updateStatus]);

  // A live stream paused in the background can go stale, so resuming reloads
  // the stream from the live edge.
  const resume = useCallback(() => {
    const track = currentTrackRef.current;
    if (!track) return;
    startPlayback(track);
  }, [startPlayback]);

  const stop = useCallback(() => {
    requestRef.current += 1;
    clearConnectTimer();
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    currentTrackRef.current = null;
    confirmedRef.current = false;
    setCurrentTrack(null);
    updateStatus("idle");
    setErrorMessage(null);
  }, [clearConnectTimer, updateStatus]);

  useEffect(() => {
    return () => {
      requestRef.current += 1;
      if (connectTimerRef.current !== null) {
        window.clearTimeout(connectTimerRef.current);
        connectTimerRef.current = null;
      }
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      }
    };
  }, []);

  const value = useMemo<AudioPlayerContextValue>(
    () => ({ currentTrack, status, errorMessage, play: startPlayback, pause, resume, stop }),
    [currentTrack, status, errorMessage, startPlayback, pause, resume, stop],
  );

  return (
    <AudioPlayerContext.Provider value={value}>
      <audio ref={audioRef} preload="none" className="hidden" aria-hidden="true" />
      {children}
    </AudioPlayerContext.Provider>
  );
}

export function useAudioPlayer(): AudioPlayerContextValue {
  const context = useContext(AudioPlayerContext);
  if (!context) {
    throw new Error("useAudioPlayer must be used inside AudioPlayerProvider");
  }
  return context;
}
