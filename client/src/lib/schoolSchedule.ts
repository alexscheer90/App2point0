import type { Game } from "@shared/schema";
import type { SchoolSiteGame } from "../hooks/useSchoolSiteSchedule";

/** One row on a school schedule after merging calendar and school-site data. */
export interface MergedScheduleEntry {
  key: string;
  kind: "calendar" | "site";
  timestamp: number;
  game?: Game;
  site?: SchoolSiteGame;
  /** Result from the school site, shown beside a matched calendar game. */
  siteResult?: string | null;
}

function compact(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function namesMatch(siteName: string, teamName: string): boolean {
  const left = compact(siteName);
  const right = compact(teamName);
  if (!left || !right) return false;
  if (left === right) return true;
  if (left.length >= 5 && right.length >= 5 && (left.includes(right) || right.includes(left))) {
    return true;
  }
  return false;
}

/** Date in the conference's Eastern time zone, as YYYY-MM-DD. */
export function easternDateKey(value: string | number | Date): string {
  // A date-only value (YYYY-MM-DD) is already a calendar date. Parsing it as
  // UTC midnight and converting to Eastern time would move it back one day.
  if (typeof value === "string") {
    const calendarDate = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
    if (calendarDate) return `${calendarDate[1]}-${calendarDate[2]}-${calendarDate[3]}`;
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/New_York",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function gameStartValue(game: Game): number {
  const parsed = new Date(game.scheduledTime || game.startTime || "").getTime();
  return Number.isFinite(parsed) ? parsed : Number.MAX_SAFE_INTEGER;
}

function calendarOpponentNames(game: Game, schoolId: string): string[] {
  const names: string[] = [];
  const homeIsSchool = game.homeTeamId === schoolId;
  const awayIsSchool = game.awayTeamId === schoolId;
  const home = game.homeTeamSchoolName || game.homeTeamName || game.homeTeam || "";
  const away = game.awayTeamSchoolName || game.awayTeamName || game.awayTeam || "";
  if (homeIsSchool && !awayIsSchool) {
    if (away) names.push(away);
  } else if (awayIsSchool && !homeIsSchool) {
    if (home) names.push(home);
  } else {
    if (home) names.push(home);
    if (away) names.push(away);
  }
  return names;
}

/**
 * Reconcile a calendar game that still says scheduled/live when the school
 * site already has a final result. The site result is the school's own
 * record. Only a parsed W/L score is used; no value is invented.
 */
function reconcileWithResult(game: Game, site: SchoolSiteGame, schoolId: string): Game {
  if (game.status === "final" || !site.result) return game;
  const match = /^([WL])\s*,?\s*(\d+)\s*[-–]\s*(\d+)/i.exec(site.result.trim());
  if (!match) return game;
  const schoolScore = Number(match[2]);
  const opponentScore = Number(match[3]);
  if (!Number.isFinite(schoolScore) || !Number.isFinite(opponentScore)) return game;
  const schoolIsHome = game.homeTeamId === schoolId || site.home;
  const homeTeamScore = schoolIsHome ? schoolScore : opponentScore;
  const awayTeamScore = schoolIsHome ? opponentScore : schoolScore;
  return {
    ...game,
    status: "final",
    homeTeamScore,
    awayTeamScore,
    homeScore: homeTeamScore,
    awayScore: awayTeamScore,
  };
}

/**
 * Merge the current MAC calendar with the school's own full-season schedule.
 *
 * - Calendar rows keep their IDs so they still open Game Details.
 * - A school-site row that matches a calendar row by date, opponent and home
 *   status is a duplicate. It is not shown twice; a final result on the site
 *   fills in a calendar row that still says scheduled.
 * - Unmatched school-site rows are kept, so older results stay available
 *   after the conference calendar drops them.
 * - Rows are sorted by start time. Invalid dates go last, never dropped.
 */
export function mergeSchoolSchedule(
  calendarGames: Game[],
  siteGames: SchoolSiteGame[],
  schoolId: string,
  sportId: string,
): MergedScheduleEntry[] {
  const entries: MergedScheduleEntry[] = calendarGames.map((game) => ({
    key: `game:${game.id}`,
    kind: "calendar",
    timestamp: gameStartValue(game),
    game,
    siteResult: null,
  }));

  const used = new Set<number>();
  const findMatch = (site: SchoolSiteGame): number => {
    const siteDate = easternDateKey(site.date);
    if (!siteDate) return -1;
    for (let index = 0; index < calendarGames.length; index += 1) {
      if (used.has(index)) continue;
      const game = calendarGames[index];
      const gameDate = easternDateKey(game.scheduledTime || game.startTime || "");
      if (gameDate && gameDate !== siteDate) continue;
      const names = calendarOpponentNames(game, schoolId);
      if (!names.some((name) => namesMatch(site.opponent, name))) continue;
      // Prefer a matching home/away side, but allow a neutral-site mismatch.
      const schoolIsHome = game.homeTeamId === schoolId;
      if (game.homeTeamId && game.awayTeamId && schoolIsHome === site.home) return index;
      const fallback = index;
      if (fallback >= 0) return fallback;
    }
    return -1;
  };

  siteGames.forEach((site, siteIndex) => {
    if (site.sportId && sportId && site.sportId !== sportId) return;
    const matchedIndex = findMatch(site);
    if (matchedIndex >= 0) {
      used.add(matchedIndex);
      const entry = entries[matchedIndex];
      const game = entry.game
        ? reconcileWithResult(entry.game, site, schoolId)
        : entry.game;
      entries[matchedIndex] = { ...entry, game, siteResult: site.result ?? null };
      return;
    }
    const timestamp = new Date(site.date).getTime();
    entries.push({
      key: `site:${sportId}:${siteIndex}:${site.date}:${compact(site.opponent)}`,
      kind: "site",
      timestamp: Number.isFinite(timestamp) ? timestamp : Number.MAX_SAFE_INTEGER,
      site,
    });
  });

  return entries.sort((a, b) => a.timestamp - b.timestamp);
}
