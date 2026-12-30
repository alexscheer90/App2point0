import type { Game } from "@shared/schema";
import { normalizeTeamKey } from "@shared/gameMatching";
import type { SchoolSiteGame } from "../hooks/useSchoolSiteSchedule";

/** Details of a disagreement between a calendar final and the school site. */
export interface ScheduleResultConflict {
  /** "score" when the numbers differ; "outcome" when the W/L label differs. */
  reason: "score" | "outcome";
  calendar: {
    homeScore: number;
    awayScore: number;
    schoolScore: number;
    opponentScore: number;
  };
  site: {
    result: string;
    outcome: "W" | "L";
    schoolScore: number;
    opponentScore: number;
  };
}

/** One row on a school schedule after merging calendar and school-site data. */
export interface MergedScheduleEntry {
  key: string;
  kind: "calendar" | "site";
  timestamp: number;
  game?: Game;
  site?: SchoolSiteGame;
  /** Result from the school site, shown beside a matched calendar game. */
  siteResult?: string | null;
  /**
   * Set when the calendar final and the school-site result disagree. The
   * calendar final stays on the game; this records the other report.
   */
  conflict?: ScheduleResultConflict;
}

/**
 * Normalized team keys that map to the app's canonical school ids. Values
 * come from exact school names and known abbreviations only; no partial-name
 * matching is used. An unknown name keeps its full normalized key so two
 * identical names still compare equal while different schools stay apart.
 */
const CANONICAL_TEAM_IDS: Record<string, string> = {
  akron: "akron",
  ballstate: "ballstate",
  bowlinggreen: "bowlinggreen",
  buffalo: "buffalo",
  centralmichigan: "centralmichigan",
  easternmichigan: "easternmichigan",
  kentstate: "kentstate",
  massachusetts: "massachusetts",
  massachusettsamherst: "massachusetts",
  miami: "miamioh",
  miamioh: "miamioh",
  miamiohio: "miamioh",
  ohio: "ohio",
  toledo: "toledo",
  westernmichigan: "westernmichigan",
  sacramentostate: "sacramentostate",
  // Other schools that appear often in MAC schedules.
  ohiostate: "ohiostate",
  ohiost: "ohiostate",
  miamifl: "miamifl",
  miamiflorida: "miamifl",
  notredame: "notredame",
  michigan: "michigan",
  michiganstate: "michiganstate",
  michiganst: "michiganstate",
  northernillinois: "northernillinois",
  northernkentucky: "northernkentucky",
  valparaiso: "valparaiso",
  southerncalifornia: "usc",
  iuindianapolis: "iuindy",
  illinoischicago: "uic",
  // Affiliate members in other MAC sports.
  appalachianstate: "appstate",
  appstate: "appstate",
  bellarmine: "bellarmine",
  bloomsburg: "bloomsburg",
  clarion: "clarion",
  delaware: "delaware",
  detroitmercy: "detroitmercy",
  drake: "drake",
  edinboro: "edinboro",
  georgemason: "georgemason",
  highpoint: "highpoint",
  jamesmadison: "jmu",
  jmu: "jmu",
  lockhaven: "lockhaven",
  longwood: "longwood",
  omaha: "omaha",
  rider: "rider",
  robertmorris: "robertmorris",
  siuedwardsville: "siuedwardsville",
  temple: "temple",
  uic: "uic",
  youngstownstate: "youngstownstate",
};

function canonicalTeamId(value: string | null | undefined): string {
  const raw = (value ?? "").trim();
  if (!raw) return "";
  const lower = raw.toLowerCase();
  if (
    lower === "non-mac" ||
    lower === "opponent" ||
    lower === "tbd" ||
    lower === "tba" ||
    lower.startsWith("unknown-")
  ) {
    return "";
  }
  // A bare "Miami" does not name one school: Miami (OH) and Miami (FL) use
  // the same short name. Leave it unmatched instead of guessing a campus.
  if (lower.replace(/[^a-z0-9]/g, "") === "miami") return "";
  const key = normalizeTeamKey(raw);
  if (!key) return "";
  return CANONICAL_TEAM_IDS[key] ?? key;
}

const EASTERN_TIME_ZONE = "America/New_York";
const dateKeyFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: EASTERN_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const easternPartsFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: EASTERN_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

interface ParsedDateInfo {
  /** Eastern calendar day, YYYY-MM-DD. */
  dateKey: string;
  /** UTC milliseconds for the event, when the date is valid. */
  timestamp: number;
  /** True when the value has a real clock time (not a date-only placeholder). */
  hasClock: boolean;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function isValidDateParts(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || year < 1000 || year > 9999) return false;
  if (!Number.isInteger(month) || month < 1 || month > 12) return false;
  if (!Number.isInteger(day) || day < 1 || day > 31) return false;
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

function isValidTimeParts(hour: number, minute: number, second: number): boolean {
  return (
    Number.isInteger(hour) &&
    hour >= 0 &&
    hour <= 23 &&
    Number.isInteger(minute) &&
    minute >= 0 &&
    minute <= 59 &&
    Number.isInteger(second) &&
    second >= 0 &&
    second <= 59
  );
}

function easternOffsetMs(utcMs: number): number {
  try {
    const parts = easternPartsFormatter.formatToParts(new Date(utcMs));
    const values: Record<string, number> = {};
    for (const part of parts) {
      if (part.type !== "literal") values[part.type] = Number(part.value);
    }
    const asUtc = Date.UTC(
      values.year,
      values.month - 1,
      values.day,
      values.hour === 24 ? 0 : values.hour,
      values.minute,
      values.second,
    );
    const offset = asUtc - utcMs;
    return Number.isFinite(offset) ? offset : -5 * 60 * 60 * 1000;
  } catch {
    return -5 * 60 * 60 * 1000;
  }
}

/** Treat a wall clock in Eastern time as a UTC instant. */
function easternWallTimeToUtcMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
): number {
  const guess = Date.UTC(year, month - 1, day, hour, minute, second);
  const firstOffset = easternOffsetMs(guess);
  const firstPass = guess - firstOffset;
  const secondOffset = easternOffsetMs(firstPass);
  return secondOffset === firstOffset ? firstPass : guess - secondOffset;
}

function dateKeyForUtc(timestamp: number): string {
  try {
    const parts = dateKeyFormatter.formatToParts(new Date(timestamp));
    const values: Record<string, string> = {};
    for (const part of parts) {
      if (part.type !== "literal") values[part.type] = part.value;
    }
    if (values.year && values.month && values.day) {
      return `${values.year}-${values.month}-${values.day}`;
    }
  } catch {
    // Fall back to UTC below.
  }
  return new Date(timestamp).toISOString().slice(0, 10);
}

const DATE_TIME_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?(Z|[+-]\d{2}:?\d{2})?$/;

/**
 * Parse a date or date-time value. A value without a time zone is read as
 * Eastern wall time (MAC schools are in the Eastern time zone). A value with
 * Z or an offset is converted to the Eastern calendar day. Invalid calendar
 * dates such as 2026-02-30 return null.
 */
function parseDateInfo(value: string | number | Date | null | undefined): ParsedDateInfo | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    const timestamp = value.getTime();
    if (!Number.isFinite(timestamp)) return null;
    return { dateKey: dateKeyForUtc(timestamp), timestamp, hasClock: true };
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    return { dateKey: dateKeyForUtc(value), timestamp: value, hasClock: true };
  }
  const raw = value.trim();
  if (!raw) return null;
  const match = DATE_TIME_PATTERN.exec(raw);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (!isValidDateParts(year, month, day)) return null;
    const dateKey = `${match[1]}-${match[2]}-${match[3]}`;
    if (match[4] === undefined) {
      return {
        dateKey,
        timestamp: easternWallTimeToUtcMs(year, month, day, 0, 0, 0),
        hasClock: false,
      };
    }
    const hour = Number(match[4]);
    const minute = Number(match[5]);
    const second = match[6] === undefined ? 0 : Number(match[6]);
    if (!isValidTimeParts(hour, minute, second)) return null;
    const milliseconds = match[7] === undefined ? 0 : Number(match[7].padEnd(3, "0"));
    const zone = match[8];
    if (zone) {
      const normalizedZone =
        zone === "Z" ? "Z" : zone.includes(":") ? zone : `${zone.slice(0, 3)}:${zone.slice(3)}`;
      const timestamp = Date.parse(
        `${dateKey}T${pad2(hour)}:${pad2(minute)}:${pad2(second)}.${String(milliseconds).padStart(3, "0")}${normalizedZone}`,
      );
      if (!Number.isFinite(timestamp)) return null;
      return { dateKey: dateKeyForUtc(timestamp), timestamp, hasClock: true };
    }
    return {
      dateKey,
      timestamp: easternWallTimeToUtcMs(year, month, day, hour, minute, second) + milliseconds,
      hasClock: !(hour === 0 && minute === 0 && second === 0 && milliseconds === 0),
    };
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;
  return { dateKey: dateKeyForUtc(parsed.getTime()), timestamp: parsed.getTime(), hasClock: true };
}

/** Date in the conference's Eastern time zone, as YYYY-MM-DD. */
export function easternDateKey(value: string | number | Date): string {
  return parseDateInfo(value)?.dateKey ?? "";
}

function gameStartValue(game: Game): number {
  const info = parseDateInfo(game.scheduledTime || game.startTime || "");
  return info ? info.timestamp : Number.MAX_SAFE_INTEGER;
}

function schoolSideOf(game: Game, schoolId: string): "home" | "away" | null {
  const id = schoolId.trim().toLowerCase();
  if (!id) return null;
  const home = (game.homeTeamId ?? "").trim().toLowerCase() === id;
  const away = (game.awayTeamId ?? "").trim().toLowerCase() === id;
  if (home && !away) return "home";
  if (away && !home) return "away";
  return null;
}

function sideOpponentNames(game: Game, side: "home" | "away"): string[] {
  const opponentSide = side === "home" ? "away" : "home";
  if (opponentSide === "home") {
    return [game.homeTeamSchoolName, game.homeTeamName, game.homeTeam].filter(
      (name): name is string => Boolean(name && name.trim()),
    );
  }
  return [game.awayTeamSchoolName, game.awayTeamName, game.awayTeam].filter(
    (name): name is string => Boolean(name && name.trim()),
  );
}

function calendarOpponentKey(game: Game, side: "home" | "away"): string {
  const opponentId =
    side === "home" ? game.awayTeamId : game.homeTeamId;
  const fromId = canonicalTeamId(opponentId);
  if (fromId) return fromId;
  for (const name of sideOpponentNames(game, side)) {
    const fromName = canonicalTeamId(name);
    if (fromName) return fromName;
  }
  return "";
}

function siteOpponentKey(site: SchoolSiteGame): string {
  return canonicalTeamId(site.opponent);
}

function normalizeEventId(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

function extractEventIds(raw: string | null | undefined): Set<string> {
  const ids = new Set<string>();
  const value = normalizeEventId(raw);
  if (!value) return ids;
  ids.add(value);
  const query = /[?&](?:amp;)?gameid=([a-z0-9_-]+)/i.exec(value);
  if (query) ids.add(query[1].toLowerCase());
  const path = /\/(?:events?|game)\/([a-z0-9_-]+)/i.exec(value);
  if (path) ids.add(path[1].toLowerCase());
  const trailing = /\/(\d+)(?:[/?#]|$)/.exec(value);
  if (trailing) ids.add(trailing[1]);
  return ids;
}

interface CalendarGameInfo {
  index: number;
  game: Game;
  date: ParsedDateInfo;
  side: "home" | "away";
  opponentKey: string;
  hasClock: boolean;
  timestamp: number;
  eventIds: Set<string>;
  espnIds: Set<string>;
}

interface SiteGameInfo {
  site: SchoolSiteGame;
  date: ParsedDateInfo;
  opponentKey: string;
  eventId: string;
  isEventIdNumeric: boolean;
}

function calendarInfo(game: Game, index: number, schoolId: string): CalendarGameInfo | null {
  const side = schoolSideOf(game, schoolId);
  if (!side) return null;
  const rawTime = game.scheduledTime || game.startTime || "";
  const date = parseDateInfo(rawTime);
  const opponentKey = calendarOpponentKey(game, side);
  if (!date || !opponentKey) return null;
  const eventIds = new Set<string>();
  const espnIds = new Set<string>();
  const id = normalizeEventId(game.id);
  if (id) eventIds.add(id);
  // The calendar importer uses noon UTC for feed items with no clock time.
  const isNoonPlaceholder = /T12:00:00(?:\.000)?Z$/i.test(rawTime.trim());
  for (const link of [game.links?.espn, game.links?.ncaa]) {
    for (const eventId of Array.from(extractEventIds(link))) {
      eventIds.add(eventId);
      if (link === game.links?.espn) espnIds.add(eventId);
    }
  }
  return {
    index,
    game,
    date,
    side,
    opponentKey,
    hasClock: date.hasClock && !isNoonPlaceholder,
    timestamp: date.timestamp,
    eventIds,
    espnIds,
  };
}

function siteInfo(site: SchoolSiteGame): SiteGameInfo {
  const date = parseDateInfo(site.date);
  const eventId = normalizeEventId(site.eventId);
  return {
    site,
    date: date ?? { dateKey: "", timestamp: Number.NaN, hasClock: false },
    opponentKey: siteOpponentKey(site),
    eventId,
    isEventIdNumeric: /^\d+$/.test(eventId),
  };
}

function eventMatches(info: CalendarGameInfo, eventId: string): boolean {
  if (!eventId) return false;
  if (info.eventIds.has(eventId)) return true;
  if (/^\d+$/.test(eventId) && info.espnIds.has(eventId)) return true;
  return false;
}

function eventConflicts(info: CalendarGameInfo, site: SiteGameInfo): boolean {
  if (!site.eventId) return false;
  // Only compare identifiers from the same namespace. A numeric school-site
  // id is an ESPN game id; a calendar game with a different ESPN id is a
  // different event (for example, the other game of a doubleheader).
  if (site.isEventIdNumeric && info.espnIds.size > 0) {
    return !eventMatches(info, site.eventId);
  }
  return false;
}

const CLOCK_MARGIN_MS = 30 * 60 * 1000;
const CLOCK_MAX_DIFFERENCE_MS = 6 * 60 * 60 * 1000;

function pickByTime(
  site: SiteGameInfo,
  candidates: CalendarGameInfo[],
): CalendarGameInfo | null {
  if (!site.date.hasClock || !Number.isFinite(site.date.timestamp)) return null;
  if (candidates.some((candidate) => !candidate.hasClock)) return null;
  const ranked = candidates
    .map((candidate) => ({
      candidate,
      difference: Math.abs(candidate.timestamp - site.date.timestamp),
    }))
    .sort((left, right) => left.difference - right.difference);
  if (ranked.length === 0) return null;
  const best = ranked[0];
  if (best.difference > CLOCK_MAX_DIFFERENCE_MS) return null;
  if (ranked.length > 1 && ranked[1].difference - best.difference < CLOCK_MARGIN_MS) {
    return null;
  }
  return best.candidate;
}

function pickBySide(
  site: SiteGameInfo,
  candidates: CalendarGameInfo[],
): CalendarGameInfo | null {
  const siteSide = site.site.home ? "home" : "away";
  const matching = candidates.filter((candidate) => candidate.side === siteSide);
  return matching.length === 1 ? matching[0] : null;
}

function findCalendarMatch(
  site: SiteGameInfo,
  calendar: CalendarGameInfo[],
  used: Set<number>,
): CalendarGameInfo | null {
  if (!site.date.dateKey || !site.opponentKey) return null;
  const candidates = calendar.filter((info) => {
    if (used.has(info.index)) return false;
    // Both sides must have a real, equal Eastern calendar date.
    if (!info.date.dateKey || info.date.dateKey !== site.date.dateKey) return false;
    if (info.opponentKey !== site.opponentKey) return false;
    if (eventConflicts(info, site)) return false;
    return true;
  });
  if (candidates.length === 0) return null;

  const exactEvents = site.eventId
    ? candidates.filter((candidate) => eventMatches(candidate, site.eventId))
    : [];
  if (exactEvents.length === 1) return exactEvents[0];
  if (exactEvents.length > 1) {
    return pickByTime(site, exactEvents) ?? pickBySide(site, exactEvents);
  }
  if (candidates.length === 1) return candidates[0];
  // More than one calendar game on the same day against the same opponent (a
  // doubleheader, for example). Never guess: use the clock time, then the
  // home/away side, and leave the rows separate when both still fit.
  return pickByTime(site, candidates) ?? pickBySide(site, candidates);
}

interface ParsedSiteResult {
  result: string;
  outcome: "W" | "L";
  schoolScore: number;
  opponentScore: number;
}

function parseSiteResult(result: string | null | undefined): ParsedSiteResult | null {
  if (!result) return null;
  const raw = result.trim();
  const match = /^([WL])\s*,?\s*(\d+)\s*[-–—]\s*(\d+)/i.exec(raw);
  if (!match) return null;
  const schoolScore = Number(match[2]);
  const opponentScore = Number(match[3]);
  if (!Number.isFinite(schoolScore) || !Number.isFinite(opponentScore)) return null;
  return {
    result: raw,
    outcome: match[1].toUpperCase() as "W" | "L",
    schoolScore,
    opponentScore,
  };
}

function resultIsConsistent(parsed: ParsedSiteResult): boolean {
  if (parsed.outcome === "W") return parsed.schoolScore > parsed.opponentScore;
  return parsed.schoolScore < parsed.opponentScore;
}

function gameScorePair(game: Game): { home: number; away: number } | null {
  const home = game.homeTeamScore ?? game.homeScore;
  const away = game.awayTeamScore ?? game.awayScore;
  if (
    typeof home === "number" &&
    Number.isFinite(home) &&
    typeof away === "number" &&
    Number.isFinite(away)
  ) {
    return { home, away };
  }
  return null;
}

/**
 * Reconcile a matched calendar game with the school-site result.
 *
 * - The calendar's own home/away ids decide which side the school is on. The
 *   site's home flag is never used to move scores, so a neutral-site listing
 *   cannot flip the scoreboard.
 * - A non-final calendar row becomes final only from a parsed, consistent
 *   W/L school-perspective score.
 * - A calendar final is never overwritten. A different score or W/L label is
 *   returned as a conflict for the screen to show.
 */
function reconcileWithResult(
  game: Game,
  site: SchoolSiteGame,
  side: "home" | "away",
): { game: Game; conflict?: ScheduleResultConflict } {
  const parsed = parseSiteResult(site.result);
  if (!parsed) return { game };
  const siteConsistent = resultIsConsistent(parsed);

  if (game.status === "final") {
    const scores = gameScorePair(game);
    if (!scores) return { game };
    const calendarSchool = side === "home" ? scores.home : scores.away;
    const calendarOpponent = side === "home" ? scores.away : scores.home;
    const sameScore =
      calendarSchool === parsed.schoolScore && calendarOpponent === parsed.opponentScore;
    const calendarOutcome: "W" | "L" | null =
      calendarSchool > calendarOpponent ? "W" : calendarSchool < calendarOpponent ? "L" : null;
    // A final with equal scores has no W/L winner; only flag a changed label
    // when the calendar result has a winner.
    const outcomeMismatch =
      calendarOutcome !== null && calendarOutcome !== parsed.outcome;
    if (!sameScore || outcomeMismatch || !siteConsistent) {
      return {
        game,
        conflict: {
          reason: !sameScore ? "score" : "outcome",
          calendar: {
            homeScore: scores.home,
            awayScore: scores.away,
            schoolScore: calendarSchool,
            opponentScore: calendarOpponent,
          },
          site: {
            result: parsed.result,
            outcome: parsed.outcome,
            schoolScore: parsed.schoolScore,
            opponentScore: parsed.opponentScore,
          },
        },
      };
    }
    return { game };
  }

  if (!siteConsistent) return { game };
  const home = side === "home" ? parsed.schoolScore : parsed.opponentScore;
  const away = side === "home" ? parsed.opponentScore : parsed.schoolScore;
  return {
    game: {
      ...game,
      status: "final",
      homeTeamScore: home,
      awayTeamScore: away,
      homeScore: home,
      awayScore: away,
    },
  };
}

/**
 * Merge the current MAC calendar with the school's own full-season schedule.
 *
 * - Calendar rows keep their IDs so they still open Game Details.
 * - A school-site row matches a calendar row only when both have a valid
 *   Eastern date, the same canonical opponent, and the row is unambiguously
 *   paired. Exact event IDs, then the clock time, then the home/away side
 *   break ties. Two calendar games against the same opponent on the same day
 *   are paired one-to-one; unresolved rows stay separate rather than guess.
 * - Scores are assigned to home/away using the calendar's canonical team ids.
 * - A final result on the site fills in a scheduled or live calendar row. A
 *   differing final from the site is flagged on `conflict`, never overwritten.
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

  const calendar: CalendarGameInfo[] = [];
  calendarGames.forEach((game, index) => {
    const info = calendarInfo(game, index, schoolId);
    if (info) calendar.push(info);
  });

  const used = new Set<number>();
  siteGames.forEach((site, siteIndex) => {
    if (site.sportId && sportId && site.sportId !== sportId) return;
    const info = siteInfo(site);
    const matched = findCalendarMatch(info, calendar, used);
    if (matched) {
      used.add(matched.index);
      const entry = entries[matched.index];
      const reconciled: { game: Game; conflict?: ScheduleResultConflict } | null = entry.game
        ? reconcileWithResult(entry.game, site, matched.side)
        : null;
      entries[matched.index] = {
        ...entry,
        ...(reconciled ? { game: reconciled.game } : {}),
        siteResult: site.result ?? null,
        ...(reconciled?.conflict ? { conflict: reconciled.conflict } : {}),
      };
      return;
    }
    entries.push({
      key: `site:${sportId}:${siteIndex}:${site.date}:${compactKey(site.opponent)}`,
      kind: "site",
      timestamp: info.date.dateKey ? info.date.timestamp : Number.MAX_SAFE_INTEGER,
      site,
    });
  });

  return entries.sort((a, b) => a.timestamp - b.timestamp);
}

function compactKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}
