import { useEffect, useState } from "react";
import { FastForward, Rewind } from "lucide-react";
import { PLAYBACK_RATES, formatAudioTime } from "@shared/audioPlayback";

type ControlTone = "dark" | "light";

interface SeekBarProps {
  position: number;
  duration: number;
  disabled?: boolean;
  onSeek: (seconds: number) => void;
  label?: string;
  tone?: ControlTone;
}

/**
 * Accessible range scrubber. While dragging it shows the draft position and
 * commits the seek once on release, so a stream is not hammered mid-gesture.
 */
export function AudioSeekBar({
  position,
  duration,
  disabled = false,
  onSeek,
  label = "Seek audio",
  tone = "dark",
}: SeekBarProps) {
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const clampedPosition = Math.min(Math.max(0, position || 0), safeDuration);
  const [draft, setDraft] = useState<number | null>(null);

  useEffect(() => {
    if (safeDuration <= 0) setDraft(null);
  }, [safeDuration]);

  const shown = draft ?? clampedPosition;
  const percent = safeDuration > 0 ? (shown / safeDuration) * 100 : 0;
  const disabledState = disabled || safeDuration <= 0;

  const commit = (value: number) => {
    setDraft(null);
    onSeek(value);
  };

  const trackColor = tone === "light" ? "rgba(11, 33, 62, 0.18)" : "rgba(255, 255, 255, 0.22)";

  return (
    <div className={`app-audio-seek ${tone === "light" ? "app-audio-seek--light" : ""}`}>
      <input
        type="range"
        min={0}
        max={Math.max(1, Math.round(safeDuration))}
        step={1}
        value={Math.round(shown)}
        disabled={disabledState}
        aria-label={label}
        aria-valuetext={`${formatAudioTime(shown)} of ${formatAudioTime(safeDuration)}`}
        onChange={(event) => {
          if (!disabledState) setDraft(Number(event.target.value));
        }}
        onPointerUp={(event) => {
          if (disabledState || draft === null) return;
          commit(Number((event.target as HTMLInputElement).value));
        }}
        onMouseUp={(event) => {
          if (disabledState || draft === null) return;
          commit(Number((event.target as HTMLInputElement).value));
        }}
        onTouchEnd={(event) => {
          if (disabledState || draft === null) return;
          commit(Number((event.target as HTMLInputElement).value));
        }}
        onKeyUp={(event) => {
          if (disabledState || draft === null) return;
          commit(Number((event.target as HTMLInputElement).value));
        }}
        onBlur={() => {
          if (draft !== null) commit(draft);
        }}
        style={{
          background: `linear-gradient(to right, var(--team-hi) 0%, var(--team-hi) ${percent}%, ${trackColor} ${percent}%, ${trackColor} 100%)`,
        }}
      />
      <div className="app-audio-times">
        <span>{formatAudioTime(shown)}</span>
        <span>{formatAudioTime(safeDuration)}</span>
      </div>
    </div>
  );
}

interface SkipButtonsProps {
  onSkip: (deltaSeconds: number) => void;
  disabled?: boolean;
  tone?: ControlTone;
}

export function AudioSkipButtons({ onSkip, disabled = false, tone = "dark" }: SkipButtonsProps) {
  return (
    <div className={`app-audio-skips ${tone === "light" ? "app-audio-skips--light" : ""}`}>
      <button
        type="button"
        className="app-audio-skip"
        onClick={() => onSkip(-15)}
        disabled={disabled}
        aria-label="Go back 15 seconds"
      >
        <Rewind className="h-4 w-4" aria-hidden="true" />
        <span>15</span>
      </button>
      <button
        type="button"
        className="app-audio-skip"
        onClick={() => onSkip(15)}
        disabled={disabled}
        aria-label="Go forward 15 seconds"
      >
        <FastForward className="h-4 w-4" aria-hidden="true" />
        <span>15</span>
      </button>
    </div>
  );
}

interface PlaybackSpeedProps {
  rate: number;
  onChange: (rate: number) => void;
  compact?: boolean;
  tone?: ControlTone;
}

export function PlaybackSpeedSelect({
  rate,
  onChange,
  compact = false,
  tone = "dark",
}: PlaybackSpeedProps) {
  return (
    <label
      className={[
        "app-audio-rate",
        compact ? "app-audio-rate--compact" : "",
        tone === "light" ? "app-audio-rate--light" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <span>Speed</span>
      <select
        aria-label="Playback speed"
        value={String(rate)}
        onChange={(event) => onChange(Number(event.target.value))}
      >
        {PLAYBACK_RATES.map((value) => (
          <option key={value} value={String(value)}>
            {value}×
          </option>
        ))}
      </select>
    </label>
  );
}
