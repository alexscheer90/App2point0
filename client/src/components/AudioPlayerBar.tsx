import { Loader2, Pause, Play, Radio, RotateCw, X } from "lucide-react";
import { useAudioPlayer } from "../context/AudioPlayerContext";

/**
 * Mini player that stays above the bottom navigation on every screen, so live
 * audio keeps playing while the user scrolls scores or moves around the app.
 */
const AudioPlayerBar = () => {
  const { currentTrack, status, errorMessage, pause, resume, stop } = useAudioPlayer();
  if (!currentTrack) return null;

  const isPlaying = status === "playing";
  const isLoading = status === "loading";
  const isError = status === "error";

  const statusLabel = isPlaying
    ? "Live Audio"
    : isLoading
      ? "Connecting…"
      : isError
        ? "Audio unavailable"
        : "Paused";

  const actionLabel = isError
    ? "Try audio again"
    : isPlaying || isLoading
      ? "Pause audio"
      : "Play audio";

  const handleToggle = () => {
    if (isPlaying || isLoading) {
      pause();
    } else {
      resume();
    }
  };

  return (
    <section aria-label="Audio player" className="app-audio-bar pad-safe-sides">
      <div className="app-audio-icon">
        <Radio className={`h-4 w-4 ${isPlaying ? "animate-pulse" : ""}`} aria-hidden="true" />
      </div>

      <div className="min-w-0 flex-1">
        <div className="app-audio-status">
          {isPlaying && <span className="h-1.5 w-1.5 rounded-full bg-red-500 animate-pulse" aria-hidden="true" />}
          {statusLabel}
        </div>
        <div className="app-audio-title">{currentTrack.title}</div>
        <div className="app-audio-provider">
          {isError ? errorMessage || "Could not connect to this stream." : currentTrack.provider}
        </div>
      </div>

      <button type="button" onClick={handleToggle} aria-label={actionLabel} className="app-audio-play">
        {isLoading ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : isPlaying ? (
          <Pause className="h-4 w-4" aria-hidden="true" />
        ) : isError ? (
          <RotateCw className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Play className="h-4 w-4" aria-hidden="true" />
        )}
      </button>

      <button type="button" onClick={stop} aria-label="Stop audio" className="app-audio-stop">
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </section>
  );
};

export default AudioPlayerBar;
