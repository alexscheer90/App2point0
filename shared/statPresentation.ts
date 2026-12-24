/**
 * Sport-specific statistics presentation rules shared by team and player
 * screens and the presentation checks.
 *
 * - Categories are chosen per sport. Football gets offense and defense, baseball
 *   gets batting, pitching and fielding, and so on. A category with no reported
 *   numbers is never shown, so baseball never gets a Yardage tab.
 * - A missing value is never shown as zero. Entries with no finite number are
 *   left out; the caller shows "not reported" when a whole section is empty.
 * - Labels avoid guessing: unknown keys fall back to readable words.
 */

export interface StatEntry {
  key: string;
  label: string;
  value: number;
  formatted: string;
}

export interface StatGroup {
  id: string;
  label: string;
  entries: StatEntry[];
}

const COMMON_LABELS: Record<string, string> = {
  // Record keys
  conferenceWins: "Conference Wins",
  conferenceLosses: "Conference Losses",
  conferenceTies: "Conference Ties",
  wins: "Wins",
  losses: "Losses",
  ties: "Ties",
  winPercentage: "Win Percentage",
  winLossPercentage: "Win Percentage",
  pointsFor: "Points For",
  pointsAgainst: "Points Against",

  // Football
  scoringOffense: "Scoring Offense",
  scoringDefense: "Scoring Defense",
  scoringMargin: "Scoring Margin",
  totalOffense: "Total Offense",
  totalDefense: "Total Defense",
  rushingOffense: "Rushing Offense",
  rushingDefense: "Rushing Defense",
  passingOffense: "Passing Offense",
  passingDefense: "Passing Defense",
  turnoverMargin: "Turnover Margin",
  sacks: "Sacks",
  tacklesForLoss: "Tackles For Loss",
  thirdDownPercentage: "Third Down Conversion %",
  redZonePercentage: "Red Zone Scoring %",
  netPunting: "Net Punting",

  // Basketball
  fieldGoalPercentage: "Field Goal %",
  fieldGoalPercentageDefense: "Field Goal % Defense",
  threePointPercentage: "3-Point %",
  threePointPercentageDefense: "3-Point % Defense",
  freeThrowPercentage: "Free Throw %",
  reboundsPerGame: "Rebounds Per Game",
  reboundMargin: "Rebound Margin",
  assistsPerGame: "Assists Per Game",
  turnoversPerGame: "Turnovers Per Game",
  stealsPerGame: "Steals Per Game",
  blocksPerGame: "Blocks Per Game",
  assistTurnoverRatio: "Assist / Turnover Ratio",

  // Baseball and softball
  battingAverage: "Batting Average",
  earnedRunAverage: "Earned Run Average",
  fieldingPercentage: "Fielding %",
  runsPerGame: "Runs Per Game",
  homeRuns: "Home Runs",
  hits: "Hits",
  runsBattedIn: "Runs Batted In",
  stolenBases: "Stolen Bases",
  onBasePercentage: "On-Base %",
  sluggingPercentage: "Slugging %",
  strikeoutsPerNine: "Strikeouts Per 9 Innings",
  whip: "WHIP",
  strikeouts: "Strikeouts",

  // Soccer
  goalsPerGame: "Goals Per Game",
  goalsAgainstAverage: "Goals Against Average",
  goalsAgainstPerGame: "Goals Against Per Game",
  pointsPerGame: "Points Per Game",
  shotsPerGame: "Shots Per Game",
  shotsOnGoalPerGame: "Shots On Goal Per Game",
  goalDifferential: "Goal Differential",
  cornerKicksPerGame: "Corner Kicks Per Game",
  foulsPerGame: "Fouls Per Game",
  savePercentage: "Save %",
  savesPercentage: "Save %",
  shutoutPercentage: "Shutout %",
  savesPerGame: "Saves Per Game",
  gameWinningGoals: "Game-Winning Goals",

  // Volleyball
  hittingPercentage: "Hitting %",
  killsPerSet: "Kills Per Set",
  assistsPerSet: "Assists Per Set",
  acesPerSet: "Aces Per Set",
  blocksPerSet: "Blocks Per Set",
  digsPerSet: "Digs Per Set",
  opponentHittingPercentage: "Opponent Hitting %",
  pointsPerSet: "Points Per Set",

  // Field hockey and lacrosse
  penaltyCornersPerGame: "Penalty Corners Per Game",
  shutoutsPerGame: "Shutouts Per Game",
  defensiveSaves: "Defensive Saves",
  drawControlsPerGame: "Draw Controls Per Game",
  causedTurnoversPerGame: "Caused Turnovers Per Game",
  groundBallsPerGame: "Ground Balls Per Game",
  clearingPercentage: "Clearing %",
  freePositionPercentage: "Free Position %",
  freePositionGoalsPerGame: "Free Position Goals Per Game",

  // Player statistics
  passingYardsPerGame: "Passing Yards Per Game",
  rushingYardsPerGame: "Rushing Yards Per Game",
  receivingYardsPerGame: "Receiving Yards Per Game",
  totalTackles: "Total Tackles",
  interceptionsPerGame: "Interceptions Per Game",
  minutesPerGame: "Minutes Per Game",
  fieldGoalsPercentage: "Field Goal %",
  freeThrowsPercentage: "Free Throw %",
  threePointFieldGoalsPercentage: "3-Point %",
  shotsOnGoalPercentage: "Shots On Goal %",
  shotPercentage: "Shot %",
  receptionPercentage: "Reception %",
  gamesPlayed: "Games Played",
  gamesStarted: "Games Started",
  atBats: "At Bats",
  totalPlateAppearances: "Plate Appearances",
  ops: "OPS",
  doubles: "Doubles",
  triples: "Triples",
  walks: "Walks",
  runs: "Runs",
  rbi: "Runs Batted In",
  inningsPitched: "Innings Pitched",
  goals: "Goals",
  assists: "Assists",
  points: "Points",
  rebounds: "Rebounds",
  steals: "Steals",
  blocks: "Blocks",
  turnovers: "Turnovers",
  personalFouls: "Personal Fouls",
  fouls: "Fouls",
  kills: "Kills",
  digs: "Digs",
  aces: "Aces",
  saves: "Saves",
  groundBalls: "Ground Balls",
  drawControls: "Draw Controls",
  causedTurnovers: "Caused Turnovers",
  shots: "Shots",
  shotsOnGoal: "Shots On Goal",
  appearances: "Appearances",
  setsPlayed: "Sets Played",
  minutesPlayed: "Minutes Played",
};

const ACRONYMS: Record<string, string> = {
  era: "ERA",
  whip: "WHIP",
  ops: "OPS",
  rbi: "RBI",
  fg: "FG",
  fg3: "3FG",
  ft: "FT",
  pct: "%",
  ppg: "PPG",
  rpg: "RPG",
  apg: "APG",
  spg: "SPG",
  bpg: "BPG",
  pat: "PAT",
  fg2: "2FG",
  fg3a: "3FGA",
  yards: "Yards",
};

/** Readable label for a stat key. Known keys keep sport wording; others become words. */
export function statLabel(key: string): string {
  if (COMMON_LABELS[key]) return COMMON_LABELS[key];
  const words = String(key)
    .replace(/[_-]+/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => ACRONYMS[word] ?? word.charAt(0).toUpperCase() + word.slice(1));
  return words.join(" ");
}

/** Format one finite number for its stat key. Returns null when there is no number. */
export function formatStatValue(key: string, value: unknown): string | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const lower = key.toLowerCase();
  if (lower.includes("percentage") || lower.includes("pct")) {
    return `${value.toFixed(1)}%`;
  }
  if (lower === "battingaverage" || lower === "opponentsbattingaverage") {
    return value.toFixed(3).replace(/^0\./, ".");
  }
  if (lower === "ops") {
    return value.toFixed(3).replace(/^0\./, ".");
  }
  if (lower === "earnedrunaverage" || lower === "whip" || lower === "goalsagainstaverage") {
    return value.toFixed(2);
  }
  if (lower === "assistturnoverratio" || lower === "assistoverturnovers" || lower === "passingefficiency") {
    return value.toFixed(2);
  }
  if (
    /per(game|set|nine|attempt)$/.test(lower) ||
    /(scoringoffense|scoringdefense|totaloffense|totaldefense|rushingoffense|rushingdefense|passingoffense|passingdefense|netpunting)$/.test(
      lower,
    )
  ) {
    return value.toFixed(1);
  }
  if (
    /(scoringmargin|goalDifferential|reboundmargin|turnovermargin)$/i.test(key) ||
    /(average|averages)$/.test(lower)
  ) {
    return Number.isInteger(value) ? value.toLocaleString("en-US") : value.toFixed(1);
  }
  return Number.isInteger(value)
    ? value.toLocaleString("en-US")
    : value.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

/**
 * Build display rows for the stats that are actually present. Missing keys and
 * non-finite values are skipped, never turned into zero.
 */
export function buildStatEntries(
  stats: Record<string, number | undefined | null> | undefined | null,
  keys?: string[],
): StatEntry[] {
  if (!stats) return [];
  const sourceKeys = keys ?? Object.keys(stats);
  const entries: StatEntry[] = [];
  for (const key of sourceKeys) {
    if (!(key in stats)) continue;
    const value = stats[key];
    const formatted = formatStatValue(key, value);
    if (formatted === null) continue;
    entries.push({ key, label: statLabel(key), value: value as number, formatted });
  }
  return entries;
}

interface SportCategoryConfig {
  groups: Array<{ id: string; label: string; keys: string[] }>;
}

const RECORD_KEYS = [
  "wins",
  "losses",
  "ties",
  "conferenceWins",
  "conferenceLosses",
  "conferenceTies",
  "winPercentage",
  "pointsFor",
  "pointsAgainst",
];

const FOOTBALL_GROUPS = [
  { id: "record", label: "Record", keys: RECORD_KEYS },
  {
    id: "offense",
    label: "Offense",
    keys: [
      "scoringOffense",
      "totalOffense",
      "passingOffense",
      "rushingOffense",
      "thirdDownPercentage",
      "redZonePercentage",
    ],
  },
  {
    id: "defense",
    label: "Defense",
    keys: [
      "scoringDefense",
      "totalDefense",
      "passingDefense",
      "rushingDefense",
      "sacks",
      "tacklesForLoss",
      "turnoverMargin",
    ],
  },
  { id: "special-teams", label: "Special Teams", keys: ["netPunting"] },
];

const BASKETBALL_GROUPS = [
  { id: "record", label: "Record", keys: RECORD_KEYS },
  {
    id: "offense",
    label: "Offense",
    keys: [
      "scoringOffense",
      "fieldGoalPercentage",
      "threePointPercentage",
      "freeThrowPercentage",
      "assistsPerGame",
      "turnoversPerGame",
      "assistTurnoverRatio",
    ],
  },
  {
    id: "defense",
    label: "Defense",
    keys: [
      "scoringDefense",
      "scoringMargin",
      "fieldGoalPercentageDefense",
      "threePointPercentageDefense",
      "stealsPerGame",
      "blocksPerGame",
    ],
  },
  { id: "rebounding", label: "Rebounding", keys: ["reboundsPerGame", "reboundMargin"] },
];

const BASEBALL_GROUPS = [
  { id: "record", label: "Record", keys: RECORD_KEYS },
  {
    id: "batting",
    label: "Batting",
    keys: [
      "battingAverage",
      "onBasePercentage",
      "sluggingPercentage",
      "runsPerGame",
      "homeRuns",
      "hits",
      "runsBattedIn",
      "stolenBases",
    ],
  },
  { id: "pitching", label: "Pitching", keys: ["earnedRunAverage", "whip", "strikeoutsPerNine", "strikeouts"] },
  { id: "fielding", label: "Fielding", keys: ["fieldingPercentage"] },
];

const SOCCER_GROUPS = [
  { id: "record", label: "Record", keys: RECORD_KEYS },
  {
    id: "attack",
    label: "Attack",
    keys: [
      "goalsPerGame",
      "assistsPerGame",
      "pointsPerGame",
      "shotsPerGame",
      "shotsOnGoalPerGame",
      "cornerKicksPerGame",
    ],
  },
  {
    id: "defense",
    label: "Defense & Goalkeeping",
    keys: [
      "goalsAgainstAverage",
      "savePercentage",
      "shutoutPercentage",
      "goalDifferential",
      "foulsPerGame",
    ],
  },
];

const VOLLEYBALL_GROUPS = [
  { id: "record", label: "Record", keys: RECORD_KEYS },
  { id: "attack", label: "Attack", keys: ["hittingPercentage", "killsPerSet"] },
  { id: "setting-defense", label: "Setting & Defense", keys: ["assistsPerSet", "digsPerSet", "blocksPerSet", "acesPerSet"] },
  { id: "opponent", label: "Opponent", keys: ["opponentHittingPercentage"] },
];

const FIELD_HOCKEY_GROUPS = [
  { id: "record", label: "Record", keys: RECORD_KEYS },
  {
    id: "scoring",
    label: "Scoring",
    keys: ["goalsPerGame", "assistsPerGame", "pointsPerGame", "scoringMargin"],
  },
  {
    id: "defense",
    label: "Goalkeeping & Defense",
    keys: [
      "goalsAgainstAverage",
      "savesPerGame",
      "savePercentage",
      "penaltyCornersPerGame",
      "shutoutsPerGame",
    ],
  },
];

const LACROSSE_GROUPS = [
  { id: "record", label: "Record", keys: RECORD_KEYS },
  {
    id: "attack",
    label: "Attack",
    keys: ["goalsPerGame", "assistsPerGame", "pointsPerGame", "shotsPerGame", "freePositionPercentage"],
  },
  {
    id: "defense",
    label: "Defense & Possession",
    keys: [
      "goalsAgainstPerGame",
      "scoringMargin",
      "savePercentage",
      "causedTurnoversPerGame",
      "groundBallsPerGame",
      "drawControlsPerGame",
      "clearingPercentage",
    ],
  },
];

const RECORD_ONLY_GROUPS = [{ id: "record", label: "Record", keys: RECORD_KEYS }];

const SPORT_CATEGORIES: Record<string, SportCategoryConfig> = {
  football: { groups: FOOTBALL_GROUPS },
  mbball: { groups: BASKETBALL_GROUPS },
  wbball: { groups: BASKETBALL_GROUPS },
  baseball: { groups: BASEBALL_GROUPS },
  softball: { groups: BASEBALL_GROUPS },
  wsoc: { groups: SOCCER_GROUPS },
  msoccer: { groups: SOCCER_GROUPS },
  wvball: { groups: VOLLEYBALL_GROUPS },
  fhockey: { groups: FIELD_HOCKEY_GROUPS },
  wlax: { groups: LACROSSE_GROUPS },
  wrestling: { groups: RECORD_ONLY_GROUPS },
  gym: { groups: RECORD_ONLY_GROUPS },
  mten: { groups: RECORD_ONLY_GROUPS },
  wten: { groups: RECORD_ONLY_GROUPS },
  wswim: { groups: RECORD_ONLY_GROUPS },
  mswim: { groups: RECORD_ONLY_GROUPS },
};

/**
 * Group one team's statistics under sport-specific categories. Only categories
 * with at least one reported number are returned. Any unexpected stat key is
 * added under "Other" so it is not lost.
 */
export function getTeamStatGroups(
  sportId: string,
  stats: Record<string, number | undefined | null> | undefined | null,
): StatGroup[] {
  if (!stats) return [];
  const config = SPORT_CATEGORIES[sportId] ?? { groups: RECORD_ONLY_GROUPS };
  const used = new Set<string>();
  const groups: StatGroup[] = [];

  for (const group of config.groups) {
    const entries = buildStatEntries(stats, group.keys);
    for (const entry of entries) used.add(entry.key);
    if (entries.length > 0) groups.push({ id: group.id, label: group.label, entries });
  }

  const extraKeys = Object.keys(stats).filter((key) => !used.has(key));
  const extraEntries = buildStatEntries(stats, extraKeys);
  if (extraEntries.length > 0) {
    groups.push({ id: "other", label: "Other", entries: extraEntries });
  }

  return groups;
}

/** Season wording for headers: "2026-27 season" or "2026 season". */
export function formatSeason(season: string | undefined | null): string {
  const text = String(season ?? "").trim();
  return text ? `${text} season` : "";
}

/** Full date and time for "Last successful data update", or "" when invalid. */
export function formatDataUpdateTime(value: string | number | Date | null | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** The newest valid update time, or null when none is recorded. */
export function latestUpdateTime(values: Array<string | null | undefined>): string | null {
  let latest: { raw: string; time: number } | null = null;
  for (const value of values) {
    if (!value) continue;
    const time = Date.parse(value);
    if (!Number.isFinite(time)) continue;
    if (!latest || time > latest.time) latest = { raw: value, time };
  }
  return latest?.raw ?? null;
}
