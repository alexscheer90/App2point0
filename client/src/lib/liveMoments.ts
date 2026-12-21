import type { Game } from "@shared/schema";

/**
 * A conservative label for games that are still undecided in the final part of
 * play. The label comes only from the real score, period and sport; the app does
 * not know rankings, so it never claims an upset.
 *
 * Each sport uses its own game length and scoring unit:
 * - Football: 4th quarter or overtime, one-score game (8 points or fewer).
 * - Men's basketball: 2nd half or overtime, 6 points or fewer.
 * - Women's basketball: 4th quarter or overtime, 6 points or fewer. Period 2 is
 *   only the second quarter, so it is not a close-game spot yet.
 * - Baseball: 8th inning or later, 2 runs or fewer.
 * - Softball: 6th inning or later, 2 runs or fewer.
 * - Soccer and field hockey: 1-goal game in the final period.
 * - Lacrosse: final quarter or overtime, 2 goals or fewer.
 * - Hockey: 3rd period or overtime, 1 goal or fewer.
 */
export function closeGameLabel(game: Game): string | null {
  if (game.status !== "live") return null;
  const away = game.awayTeamScore ?? game.awayScore;
  const home = game.homeTeamScore ?? game.homeScore;
  if (typeof away !== "number" || typeof home !== "number") return null;
  if (!Number.isFinite(away) || !Number.isFinite(home)) return null;

  const margin = Math.abs(away - home);
  if (margin === 0) return "Tied game";

  const sport = `${game.sportId || ""} ${game.sport || ""}`.toLowerCase();
  const periodValue = Number(game.period);
  if (!Number.isFinite(periodValue) || periodValue < 1) return null;
  const period = Math.floor(periodValue);
  const isClose = (latePeriod: number, maxMargin: number) =>
    period >= latePeriod && margin <= maxMargin;

  if (sport.includes("football")) return isClose(4, 8) ? "Close game" : null;

  if (/wbball|women'?s?[- ]basketball/.test(sport)) {
    return isClose(4, 6) ? "Close game" : null;
  }
  if (/mbball|men'?s?[- ]basketball|basketball|bball/.test(sport)) {
    return isClose(2, 6) ? "Close game" : null;
  }

  if (sport.includes("softball")) return isClose(6, 2) ? "Close game" : null;
  if (sport.includes("baseball")) return isClose(8, 2) ? "Close game" : null;

  if (/field[- ]?hockey|fhockey/.test(sport)) {
    return isClose(4, 1) ? "Close game" : null;
  }
  if (sport.includes("hockey")) return isClose(3, 1) ? "Close game" : null;
  if (/wlax|mlax|lacrosse/.test(sport)) return isClose(4, 2) ? "Close game" : null;
  if (sport.includes("soccer")) return isClose(2, 1) ? "Close game" : null;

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
