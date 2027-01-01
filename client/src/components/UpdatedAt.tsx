import { useEffect, useState } from "react";

/** Plain words for the age of a timestamp: "just now", "3 min ago", "2 hr ago". */
export function formatTimeAgo(value: number | string | Date | null | undefined, now = Date.now()): string {
  if (value === null || value === undefined || value === "") return "";
  const time =
    value instanceof Date ? value.getTime() : typeof value === "number" ? value : Date.parse(value);
  if (!Number.isFinite(time)) return "";
  const seconds = Math.max(0, Math.round((now - time) / 1000));
  if (seconds < 45) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${Math.max(1, minutes)} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  return `${days} d ago`;
}

interface UpdatedAtProps {
  timestamp?: number | string | null;
  label?: string;
  className?: string;
}

/**
 * Shows when data was last fetched, and refreshes the words every half minute
 * so "just now" does not stay on screen for an hour.
 */
export default function UpdatedAt({ timestamp, label = "Updated", className = "" }: UpdatedAtProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const ago = formatTimeAgo(timestamp, now);
  if (!ago) return null;

  const full =
    typeof timestamp === "string" || typeof timestamp === "number"
      ? new Date(timestamp).toLocaleString()
      : undefined;

  return (
    <span className={`text-xs text-gray-500 ${className}`} title={full}>
      {label} {ago}
    </span>
  );
}

interface DelayedDataNoteProps {
  timestamp?: number | string | null;
  label?: string;
  className?: string;
}

/**
 * A discreet note for time-sensitive data that could not be verified just now.
 * The score stays usable, but it is never shown as confirmed real-time data.
 */
export function DelayedDataNote({
  timestamp,
  label = "Delayed",
  className = "",
}: DelayedDataNoteProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const ago = formatTimeAgo(timestamp, now);
  const full =
    typeof timestamp === "string" || typeof timestamp === "number"
      ? new Date(timestamp).toLocaleString()
      : undefined;

  return (
    <span
      className={`text-[11px] font-medium text-amber-800 ${className}`}
      title={full}
    >
      {label}
      {ago ? ` · Last updated ${ago}` : ""}
    </span>
  );
}
