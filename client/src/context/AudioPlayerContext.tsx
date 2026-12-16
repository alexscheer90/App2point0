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

const LOAD_TIMEOUT_MS = 15_000;

function errorLabel(error: unknown): string {
  const name = error instanceof Error || error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError") return "Tap play to start audio.";
  return "Could not connect to this stream.";
}

export function AudioPlayerProvider({ children }: { children: React.ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const currentTrackRef = useRef<AudioTrack | null>(null);
  const requestRef = useRef(0);
  const loadingTimerRef = useRef<number | null>(null);

  const [currentTrack, setCurrentTrack] = useState<AudioTrack | null>(null);
  const [status, setStatus] = useState<AudioStatus>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const clearLoadingTimer = useCallback(() => {
    if (loadingTimerRef.current !== null) {
      window.clearTimeout(loadingTimerRef.current);
      loadingTimerRef.current = null;
    }
  }, []);

  const getAudio = useCallback(() => {
    if (!audioRef.current) {
      const audio = new Audio();
      audio.preload = "none";

      audio.addEventListener("playing", () => {
        clearLoadingTimer();
        setStatus("playing");
      });
      audio.addEventListener("waiting", () => {
        setStatus((current) =>
          current === "playing" || current === "loading" ? "loading" : current,
        );
      });
      audio.addEventListener("stalled", () => {
        setStatus((current) =>
          current === "playing" || current === "loading" ? "loading" : current,
        );
      });
      audio.addEventListener("pause", () => {
        setStatus((current) =>
          current === "loading" || current === "idle" || current === "error"
            ? current
            : "paused",
        );
      });
      audio.addEventListener("ended", () => {
        clearLoadingTimer();
        setStatus("paused");
      });
      audio.addEventListener("error", () => {
        if (!audio.src) return;
        clearLoadingTimer();
        setStatus("error");
        setErrorMessage("Could not connect to this stream.");
      });

      audioRef.current = audio;
    }
    return audioRef.current;
  }, [clearLoadingTimer]);

  const startPlayback = useCallback(
    (track: AudioTrack) => {
      const audio = getAudio();
      const requestId = ++requestRef.current;

      currentTrackRef.current = track;
      setCurrentTrack(track);
      setStatus("loading");
      setErrorMessage(null);
      clearLoadingTimer();

      audio.pause();
      audio.src = track.streamUrl;
      audio.load();

      loadingTimerRef.current = window.setTimeout(() => {
        if (requestRef.current !== requestId) return;
        if (audioRef.current && audioRef.current.readyState < 2) {
          audioRef.current.pause();
          setStatus("error");
          setErrorMessage("Could not connect to this stream.");
        }
      }, LOAD_TIMEOUT_MS);

      const playPromise = audio.play();
      if (playPromise) {
        playPromise.catch((error: unknown) => {
          if (requestRef.current !== requestId) return;
          if (error instanceof Error || error instanceof DOMException) {
            if (error.name === "AbortError") return;
          }
          clearLoadingTimer();
          setStatus("error");
          setErrorMessage(errorLabel(error));
        });
      }
    },
    [clearLoadingTimer, getAudio],
  );

  const play = useCallback(
    (track: AudioTrack) => {
      startPlayback(track);
    },
    [startPlayback],
  );

  const pause = useCallback(() => {
    clearLoadingTimer();
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    setStatus("paused");
  }, [clearLoadingTimer]);

  // A live stream paused in the background can go stale, so resuming reloads
  // the stream from the live edge.
  const resume = useCallback(() => {
    const track = currentTrackRef.current;
    if (!track) return;
    startPlayback(track);
  }, [startPlayback]);

  const stop = useCallback(() => {
    requestRef.current += 1;
    clearLoadingTimer();
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    currentTrackRef.current = null;
    setCurrentTrack(null);
    setStatus("idle");
    setErrorMessage(null);
  }, [clearLoadingTimer]);

  useEffect(() => {
    return () => {
      requestRef.current += 1;
      if (loadingTimerRef.current !== null) {
        window.clearTimeout(loadingTimerRef.current);
        loadingTimerRef.current = null;
      }
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
        audioRef.current = null;
      }
    };
  }, []);

  const value = useMemo<AudioPlayerContextValue>(
    () => ({ currentTrack, status, errorMessage, play, pause, resume, stop }),
    [currentTrack, status, errorMessage, play, pause, resume, stop],
  );

  return <AudioPlayerContext.Provider value={value}>{children}</AudioPlayerContext.Provider>;
}

export function useAudioPlayer(): AudioPlayerContextValue {
  const context = useContext(AudioPlayerContext);
  if (!context) {
    throw new Error("useAudioPlayer must be used inside AudioPlayerProvider");
  }
  return context;
}
