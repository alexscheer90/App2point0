import { useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Headphones,
  Loader2,
  Music,
  Pause,
  Play,
  Radio,
  RotateCw,
  X,
} from "lucide-react";
import SafeImage from "@/components/SafeImage";
import {
  useAudioPlayback,
  useAudioTransport,
} from "../context/AudioPlayerContext";
import {
  attributionLine,
  trackKindLabel,
  type AudioTrack,
} from "@shared/audioPlayback";
import {
  AudioSeekBar,
  AudioSkipButtons,
  PlaybackSpeedSelect,
} from "./PlaybackControls";

function TrackArt({
  track,
  large = false,
}: {
  track: AudioTrack;
  large?: boolean;
}) {
  const iconClass = large ? "h-8 w-8" : "h-4 w-4";
  return (
    <div className={`app-audio-icon ${large ? "app-audio-icon--large" : ""}`} aria-hidden="false">
      {track.artworkUrl ? (
        <SafeImage
          src={track.artworkUrl}
          alt={`${track.title} artwork`}
          fallbackKind="brand"
          className="h-full w-full rounded-[6px] object-cover"
          loading="lazy"
        />
      ) : track.category === "podcast" ? (
        <Headphones className={iconClass} aria-hidden="true" />
      ) : track.category === "school_sound" ? (
        <Music className={iconClass} aria-hidden="true" />
      ) : (
        <Radio className={iconClass} aria-hidden="true" />
      )}
    </div>
  );
}

/**
 * Mini player that stays above the bottom navigation on every screen, so audio
 * keeps playing while the user moves around the app. Tapping the track opens
 * the full controls inline; the compact bar never re-renders on each tick.
 */
const AudioPlayerBar = () => {
  const { currentTrack, status, errorMessage, notice, pause, resume, retry, stop } =
    useAudioTransport();
  const { position, duration, rate, seek, skip, setRate } = useAudioPlayback();
  const [expanded, setExpanded] = useState(false);

  if (!currentTrack) return null;

  const isLive = currentTrack.kind === "live";
  const isPlaying = status === "playing";
  const isLoading = status === "loading";
  const isReconnecting = status === "reconnecting";
  const isBusy = isLoading || isReconnecting;
  const isError = status === "error";
  const isEnded = status === "ended";
  const isPaused = status === "paused";
  const hasDuration = !isLive && Number.isFinite(duration) && duration > 0;

  const statusLabel = isPlaying
    ? isLive
      ? "Live Audio"
      : "Now Playing"
    : isLoading
      ? "Connecting…"
      : isReconnecting
        ? "Reconnecting…"
        : isError
          ? "Audio unavailable"
          : isEnded
            ? "Episode complete"
            : isPaused
              ? "Paused"
              : trackKindLabel(currentTrack);

  const actionLabel = isError
    ? "Try audio again"
    : isPlaying || isBusy
      ? "Pause audio"
      : isEnded
        ? "Replay audio"
        : "Play audio";

  const handleToggle = () => {
    if (isPlaying || isBusy) {
      pause();
    } else if (isError) {
      retry();
    } else {
      resume();
    }
  };

  const canSeek = hasDuration && (status === "playing" || status === "paused" || status === "ended");
  const externalUrl = currentTrack.externalUrl;
  const externalLabel =
    currentTrack.externalLabel ||
    (isLive ? "Open official listening link" : "Open external player");

  return (
    <section aria-label="Audio player" className="app-audio-bar pad-safe-sides">
      {expanded && (
        <div className="app-audio-panel">
          <div className="flex items-start gap-3">
            <TrackArt track={currentTrack} large />
            <div className="min-w-0 flex-1">
              <div className="app-audio-status">
                {isPlaying && (
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-red-500 animate-pulse"
                    aria-hidden="true"
                  />
                )}
                <span>{statusLabel}</span>
                <span className={`app-audio-kind ${isLive ? "is-live" : ""}`}>
                  {trackKindLabel(currentTrack)}
                </span>
              </div>
              <div className="app-audio-panel-title">{currentTrack.title}</div>
              <div className="app-audio-panel-sub">{attributionLine(currentTrack)}</div>
            </div>
          </div>

          {notice && !isError && (
            <p className="app-audio-notice" role="status">
              {notice}
            </p>
          )}
          {isError && (
            <p className="app-audio-notice is-error" role="alert">
              {errorMessage || "Audio is unavailable right now."}
            </p>
          )}

          {isLive ? (
            <div className="app-audio-live-note">
              <span
                className={`app-audio-live-dot ${isPlaying ? "is-on" : ""}`}
                aria-hidden="true"
              />
              <span>
                {isPlaying
                  ? "Live broadcast playing"
                  : isReconnecting
                    ? "Reconnecting to the live stream…"
                    : "Live broadcast"}
              </span>
            </div>
          ) : (
            <>
              {hasDuration && (
                <AudioSeekBar
                  position={position}
                  duration={duration}
                  disabled={!canSeek}
                  onSeek={seek}
                  label={`Seek ${currentTrack.title}`}
                />
              )}
              <div className="app-audio-controls-row">
                <AudioSkipButtons onSkip={skip} disabled={!canSeek} />
                <PlaybackSpeedSelect rate={rate} onChange={setRate} compact />
              </div>
            </>
          )}

          <div className="app-audio-panel-actions">
            <button
              type="button"
              onClick={handleToggle}
              className="app-audio-panel-primary"
            >
              {isBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : isPlaying ? (
                <Pause className="h-4 w-4" aria-hidden="true" />
              ) : isError ? (
                <RotateCw className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4" aria-hidden="true" />
              )}
              {isError
                ? "Try again"
                : isPlaying || isBusy
                  ? "Pause"
                  : isEnded
                    ? "Replay"
                    : "Play"}
            </button>

            {externalUrl && (
              <a
                href={externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="app-audio-external"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                {externalLabel}
              </a>
            )}
          </div>
        </div>
      )}

      <div className="app-audio-row">
        <TrackArt track={currentTrack} />

        <button
          type="button"
          className="min-w-0 flex-1 text-left"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
          aria-label={
            expanded
              ? `Hide audio controls for ${currentTrack.title}`
              : `Show audio controls for ${currentTrack.title}`
          }
        >
          <div className="app-audio-status">
            {isPlaying && (
              <span
                className="h-1.5 w-1.5 rounded-full bg-red-500 animate-pulse"
                aria-hidden="true"
              />
            )}
            {statusLabel}
            {!isLive && (
              <span className="app-audio-kind">{trackKindLabel(currentTrack)}</span>
            )}
          </div>
          <div className="app-audio-title">{currentTrack.title}</div>
          <div className="app-audio-provider">
            {isError
              ? errorMessage || "Could not play this audio right now."
              : isPaused && notice
                ? notice
                : attributionLine(currentTrack)}
          </div>
        </button>

        <button
          type="button"
          onClick={handleToggle}
          aria-label={actionLabel}
          className="app-audio-play"
        >
          {isBusy ? (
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
          onClick={() => setExpanded((value) => !value)}
          aria-label={expanded ? "Hide audio details" : "Show audio details"}
          aria-expanded={expanded}
          className="app-audio-stop"
        >
          {expanded ? (
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ChevronUp className="h-4 w-4" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            setExpanded(false);
            stop();
          }}
          aria-label="Stop audio"
          className="app-audio-stop"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
};

export default AudioPlayerBar;
