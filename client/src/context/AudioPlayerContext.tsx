import React, { createContext, useContext, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { Capacitor } from "@capacitor/core";
import type {
  AudioPlaybackSnapshot,
  AudioTransportSnapshot,
} from "../lib/audioController";
import { createAudioController, type AudioController } from "../lib/audioController";
import { createWebAudioEngine } from "../lib/webAudioEngine";
import { createNativeAudioEngine } from "../lib/nativeAudioEngine";
import type { AudioProgressState, AudioStorage, AudioTrack } from "@shared/audioPlayback";

const AudioControllerContext = createContext<AudioController | null>(null);

export type { AudioController };

export interface AudioPlayerActions {
  play: (track: AudioTrack, options?: { restart?: boolean }) => void;
  pause: () => void;
  resume: () => void;
  retry: () => void;
  stop: () => void;
  setRate: (rate: number) => void;
}

export interface AudioPlaybackActions {
  seek: (position: number) => void;
  skip: (deltaSeconds: number) => void;
  setRate: (rate: number) => void;
}

export type AudioTransportValue = AudioTransportSnapshot & AudioPlayerActions;
export type AudioPlaybackValue = AudioPlaybackSnapshot & AudioPlaybackActions;

function browserStorage(): AudioStorage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function AudioPlayerProvider({
  children,
  controller: suppliedController,
}: {
  children: React.ReactNode;
  /** Test seam; production renders the provider without a controller prop. */
  controller?: AudioController;
}) {
  const controllerRef = useRef<AudioController | null>(suppliedController ?? null);
  if (!controllerRef.current) {
    controllerRef.current = createAudioController({
      // The engine itself is not created here: web creates an <audio> element
      // only on the first play, and native loads the media plugin only then.
      engineFactory: () =>
        Capacitor.isNativePlatform() ? createNativeAudioEngine() : createWebAudioEngine(),
      storage: browserStorage(),
      isOnline: () => (typeof navigator === "undefined" ? true : navigator.onLine !== false),
      isPageHidden: () =>
        typeof document === "undefined" ? false : document.visibilityState === "hidden",
    });
  }
  const controller = controllerRef.current;

  useEffect(() => {
    const onOnline = () => controller.handleOnline();
    const onPageHide = () => controller.handlePageHide();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") controller.handlePageHide();
      else controller.handleAppVisible();
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibility);
      controller.destroy();
    };
  }, [controller]);

  return (
    <AudioControllerContext.Provider value={controller}>
      {children}
    </AudioControllerContext.Provider>
  );
}

export function useAudioController(): AudioController {
  const controller = useContext(AudioControllerContext);
  if (!controller) {
    throw new Error("AudioPlayerProvider is missing above this component");
  }
  return controller;
}

/**
 * Transport state and actions. This changes only when the track, status,
 * error or notice changes, so large lists such as game cards do not re-render
 * on every progress tick.
 */
export function useAudioTransport(): AudioTransportValue {
  const controller = useAudioController();
  const transport = useSyncExternalStore(
    controller.subscribe,
    controller.getTransport,
    controller.getTransport,
  );
  return useMemo(
    () => ({
      ...transport,
      play: controller.play,
      pause: controller.pause,
      resume: controller.resume,
      retry: controller.retry,
      stop: controller.stop,
      setRate: controller.setRate,
    }),
    [transport, controller],
  );
}

/** Live position, duration, rate and their controls. Updates while playing. */
export function useAudioPlayback(): AudioPlaybackValue {
  const controller = useAudioController();
  const playback = useSyncExternalStore(
    controller.subscribe,
    controller.getPlayback,
    controller.getPlayback,
  );
  return useMemo(
    () => ({
      ...playback,
      seek: controller.seek,
      skip: controller.skip,
      setRate: controller.setRate,
    }),
    [playback, controller],
  );
}

/** Saved per-episode progress and the saved playback rate. */
export function useAudioSavedProgress(): AudioProgressState {
  const controller = useAudioController();
  return useSyncExternalStore(
    controller.subscribe,
    controller.getSavedProgress,
    controller.getSavedProgress,
  );
}

/** Transport-only compatibility hook for screens that only show play/pause. */
export function useAudioPlayer(): AudioTransportValue {
  return useAudioTransport();
}
