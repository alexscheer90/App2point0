import type { Game } from "@shared/schema";

/**
 * A conservative label for games that are still undecided in the final part of
 * play. The label comes only from the real score, period and sport; the app does
 * not know rankings, so it never claims an upset.
 */
export function closeGameLabel(game: Game): string | null {
  if (game.status !== "live") return null;
  const away = game.awayTeamScore ?? game.awayScore;
  const home = game.homeTeamScore ?? game.homeScore;
  if (typeof away !== "number" || typeof home !== "number") return null;

  const margin = Math.abs(away - home);
  if (margin === 0) return "Tied game";

  const sport = (game.sportId || "").toLowerCase();
  const period = Number(game.period);

  if (sport.includes("football")) {
    return margin <= 8 && (period >= 4 || period > 4) ? "Close game" : null;
  }
  if (sport.includes("basketball") || sport.includes("bball")) {
    // Men play two halves and women play four quarters, so period 2 or later is
    // the second half (or overtime) for both.
    return margin <= 6 && period >= 2 ? "Close game" : null;
  }
  if (sport.includes("baseball") || sport.includes("softball")) {
    return margin <= 2 && period >= 7 ? "Close game" : null;
  }
  if (
    sport.includes("soccer") ||
    sport.includes("lacrosse") ||
    sport.includes("hockey")
  ) {
    return margin <= 2 && period >= 2 ? "Close game" : null;
  }
  return null;
}

/** Live game time in one line: "2nd Half · 2:14" or "Top 7th". */
export function liveGameDetail(game: Game, periodText: string): string {
  return [periodText, game.clock && game.clock !== "0:00" ? game.clock : ""]
    .filter(Boolean)
    .join(" · ");
}

/** Short label for a game that is not in progress or final. */
export function gameStatusLabel(status: string | undefined, detail?: string | null): string {
  const base =
    status === "postponed"
      ? "Postponed"
      : status === "cancelled"
        ? "Canceled"
        : status === "delayed"
          ? "Delayed"
          : status === "suspended"
            ? "Suspended"
            : status === "final"
              ? "Final"
              : status === "live"
                ? "Live"
                : "Scheduled";
  return detail ? `${base} · ${detail}` : base;
}

/** True for a status that replaces normal play with a schedule change. */
export function isAbnormalStatus(status: string | undefined): boolean {
  return (
    status === "postponed" ||
    status === "cancelled" ||
    status === "delayed" ||
    status === "suspended"
  );
}

/** Short label for a scheduled game: "Today · 7:00 PM", "Dec 30 · 7:00 PM". */
export function scheduledGameLabel(game: Game, now = new Date()): string {
  const start = new Date(game.startTime || game.scheduledTime || "");
  if (!Number.isFinite(start.getTime())) return "Time to be announced";
  const time = start.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const sameDay =
    start.getFullYear() === now.getFullYear() &&
    start.getMonth() === now.getMonth() &&
    start.getDate() === now.getDate();
  if (sameDay) return `Today · ${time}`;
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const isTomorrow =
    start.getFullYear() === tomorrow.getFullYear() &&
    start.getMonth() === tomorrow.getMonth() &&
    start.getDate() === tomorrow.getDate();
  if (isTomorrow) return `Tomorrow · ${time}`;
  const date = start.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return `${date} · ${time}`;
}
