import type { PluginListenerHandle } from "@capacitor/core";
import type {
  AudioEngine,
  AudioEngineHandlers,
  AudioEngineLoadOptions,
  AudioTrack,
} from "@shared/audioPlayback";
import { attributionLine } from "@shared/audioPlayback";

type NativeAudioPlayerApi = (typeof import("@smartcompanion/native-audio-player"))["NativeAudioPlayer"];

/**
 * Native playback adapter backed by @smartcompanion/native-audio-player.
 *
 * The plugin is loaded only when the first track starts. On Android it uses
 * Media3's MediaSessionService (foreground playback, notification and
 * lock-screen controls, audio focus, becoming-noisy pause). On iOS it uses
 * AVPlayer with Now Playing info, remote commands, interruption and route
 * handling. The plugin refuses plain http URLs, so callers pass HTTPS URLs.
 */
export async function createNativeAudioEngine(
  loadPlugin: () => Promise<{ NativeAudioPlayer: NativeAudioPlayerApi }> = () =>
    import("@smartcompanion/native-audio-player"),
): Promise<AudioEngine> {
  const { NativeAudioPlayer } = await loadPlugin();

  let handlers: AudioEngineHandlers | null = null;
  let activeId = "";
  let destroyed = false;
  let isPlayingFlag = false;
  let rate = 1;
  let userPauseUntil = 0;
  const handles: PluginListenerHandle[] = [];

  handles.push(
    await NativeAudioPlayer.addListener("audioPlayerChange", (event) => {
      if (destroyed || !handlers || !activeId || event.id !== activeId) return;
      if (event.state === "playing") {
        isPlayingFlag = true;
        handlers.onPlaying(activeId);
      } else if (event.state === "paused") {
        isPlayingFlag = false;
        const ownPause = Date.now() <= userPauseUntil;
        userPauseUntil = 0;
        handlers.onPaused(activeId, ownPause ? "user" : "interruption");
      } else if (event.state === "completed") {
        isPlayingFlag = false;
        handlers.onEnded(activeId);
      } else if (event.state === "stopped") {
        isPlayingFlag = false;
      }
    }),
  );

  handles.push(
    await NativeAudioPlayer.addListener("progress", (event) => {
      if (destroyed || !handlers || !activeId || event.id !== activeId) return;
      // Only a moving playhead while the plugin reports playing confirms audio.
      if (!isPlayingFlag) return;
      handlers.onProgress(activeId, event.position, event.duration);
    }),
  );

  handles.push(
    await NativeAudioPlayer.addListener("audioOutputChange", (event) => {
      if (destroyed || !handlers || !activeId) return;
      handlers.onOutputChange?.(event.output);
    }),
  );

  return {
    setHandlers(nextHandlers) {
      handlers = nextHandlers;
    },

    async load(track: AudioTrack, options: AudioEngineLoadOptions) {
      if (destroyed) return;
      activeId = track.id;
      isPlayingFlag = false;
      userPauseUntil = 0;
      rate = options.rate;
      try {
        await NativeAudioPlayer.start({
          items: [
            {
              id: track.id,
              title: track.title,
              subtitle: attributionLine(track) || track.provider || "Mobile #MACtion",
              audioUri: track.streamUrl,
              imageUri: track.artworkUrl || "",
            },
          ],
          progressInterval: 0.5,
        });
        if (destroyed) {
          await Promise.resolve(NativeAudioPlayer.stop()).catch(() => {});
          return;
        }
        await Promise.resolve(NativeAudioPlayer.setRate({ value: rate })).catch(() => {});
        if (options.startAt > 0) {
          // Plugin docs: seekTo resumes playback from the requested position.
          await NativeAudioPlayer.seekTo({ position: options.startAt });
          if (!options.autoplay) {
            userPauseUntil = Date.now() + 700;
            await NativeAudioPlayer.pause();
          }
        } else if (options.autoplay) {
          await NativeAudioPlayer.play();
        }
      } catch (error) {
        if (!destroyed && activeId === track.id) {
          activeId = "";
          isPlayingFlag = false;
        }
        throw error;
      }
    },

    async play() {
      if (destroyed) return;
      userPauseUntil = 0;
      await NativeAudioPlayer.play();
    },

    async pause() {
      if (destroyed || !activeId) return;
      userPauseUntil = Date.now() + 700;
      await NativeAudioPlayer.pause();
    },

    async stop() {
      if (destroyed) return;
      activeId = "";
      isPlayingFlag = false;
      userPauseUntil = 0;
      await NativeAudioPlayer.stop();
    },

    async seek(position: number) {
      if (destroyed || !activeId) return;
      await NativeAudioPlayer.seekTo({ position: Math.max(0, position) });
    },

    async setRate(value: number) {
      rate = value;
      if (destroyed || !activeId) return;
      await Promise.resolve(NativeAudioPlayer.setRate({ value: rate })).catch(() => {});
    },

    async resync() {
      if (destroyed || !activeId || !handlers) return;
      const snapshot = await NativeAudioPlayer.getState();
      if (destroyed || !handlers) return;
      if (snapshot.id && snapshot.id !== activeId) return;
      if (snapshot.state === "playing") {
        isPlayingFlag = true;
        handlers.onPlaying(activeId);
        handlers.onProgress(activeId, snapshot.position, snapshot.duration);
      } else if ((snapshot.state === "paused" || snapshot.state === "stopped") && isPlayingFlag) {
        isPlayingFlag = false;
        handlers.onPaused(activeId, "external");
      }
    },

    async destroy() {
      if (destroyed) return;
      destroyed = true;
      activeId = "";
      isPlayingFlag = false;
      handlers = null;
      await Promise.all(
        handles.map((handle) => Promise.resolve(handle.remove()).catch(() => {})),
      );
      await Promise.resolve(NativeAudioPlayer.stop()).catch(() => {});
    },
  };
}
