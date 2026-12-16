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
    <section
      aria-label="Audio player"
      className="flex items-center gap-2 border-t border-border bg-white px-2.5 py-2 pad-safe-sides shadow-[0_-2px_8px_rgba(11,33,62,0.08)]"
    >
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-macnavy text-white">
        <Radio className={`h-4 w-4 ${isPlaying ? "animate-pulse" : ""}`} aria-hidden="true" />
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-macgreenDark">
          {isPlaying && <span className="h-1.5 w-1.5 rounded-full bg-red-500 animate-pulse" aria-hidden="true" />}
          {statusLabel}
        </div>
        <div className="truncate text-sm font-semibold leading-tight text-macnavy">
          {currentTrack.title}
        </div>
        <div className="truncate text-[11px] leading-tight text-muted-foreground">
          {isError ? errorMessage || "Could not connect to this stream." : currentTrack.provider}
        </div>
      </div>

      <button
        type="button"
        onClick={handleToggle}
        aria-label={actionLabel}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-macgreen text-white hover:bg-macgreenDark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen"
      >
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

      <button
        type="button"
        onClick={stop}
        aria-label="Stop audio"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-gray-100 hover:text-macnavy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </section>
  );
};

export default AudioPlayerBar;
