/**
 * Pure parsing helpers for the Road to Nationals NCAA women's gymnastics API
 * (https://www.roadtonationals.com/api/women).
 *
 * The API publishes team dashboards, season top scores and one gymnast's
 * meet-by-meet scores. Everything here only normalizes or summarizes numbers
 * the source actually reports: missing events stay absent and are never
 * turned into zeros. A real 0 is kept if the source sends one.
 */

/** Road to Nationals numeric team ids for the six MAC gymnastics programs. */
export const GYMNASTICS_TEAM_IDS = {
  ballstate: 9,
  bowlinggreen: 11,
  centralmichigan: 17,
  easternmichigan: 21,
  kentstate: 32,
  westernmichigan: 74,
};

const SCHOOL_NAMES = {
  ballstate: "Ball State",
  bowlinggreen: "Bowling Green",
  centralmichigan: "Central Michigan",
  easternmichigan: "Eastern Michigan",
  kentstate: "Kent State",
  westernmichigan: "Western Michigan",
};

const EVENT_FIELDS = [
  { field: "vault", key: "gymVault" },
  { field: "bars", key: "gymBars" },
  { field: "beam", key: "gymBeam" },
  { field: "floor", key: "gymFloor" },
  { field: "all_around", key: "gymAllAround" },
];

const RANK_FIELDS = [
  { field: "vault", key: "gymVaultRank" },
  { field: "bars", key: "gymBarsRank" },
  { field: "beam", key: "gymBeamRank" },
  { field: "floor", key: "gymFloorRank" },
  { field: "team", key: "gymTeamRank" },
];

function cleanText(value) {
  if (value === undefined || value === null) return undefined;
  const text = String(value).replace(/\s+/g, " ").trim();
  return text || undefined;
}

function normalizedSchoolName(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Finite number from a number or numeric string; null for blanks/placeholders. */
function finiteNumber(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const text = value.replace(/,/g, "").trim();
  if (!text || text === "-" || text.toLowerCase() === "null") return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

function round4(value) {
  return Number(value.toFixed(4));
}

/** "Abby" + "Brushwood" -> "Abby Brushwood"; missing parts are skipped. */
export function normalizeGymnastName(first, last) {
  return [cleanText(first), cleanText(last)].filter(Boolean).join(" ");
}

/** Road to Nationals school_year 1-4 -> app class label. */
export function schoolYearToClass(schoolYear) {
  const year = Number(schoolYear);
  if (year === 1) return "FR";
  if (year === 2) return "SO";
  if (year === 3) return "JR";
  if (year === 4) return "SR";
  return undefined;
}

/**
 * Normalize one dashboard roster array. Entries without a usable name are
 * skipped. `sourceId` is the stable Road to Nationals gymnast id as a string.
 */
export function parseRtnRoster(roster) {
  if (!Array.isArray(roster)) return [];
  const players = [];
  for (const entry of roster) {
    if (!entry || typeof entry !== "object") continue;
    const name = normalizeGymnastName(entry.fname, entry.lname);
    if (!name) continue;
    const sourceId =
      entry.id !== undefined && entry.id !== null && String(entry.id).trim() !== ""
        ? String(entry.id).trim()
        : undefined;
    const year = schoolYearToClass(entry.school_year);
    const hometown = cleanText(entry.hometown);
    const events = cleanText(entry.events);
    players.push({
      sourceId,
      name,
      ...(year ? { year } : {}),
      ...(hometown ? { hometown } : {}),
      ...(events ? { events } : {}),
    });
  }
  return players;
}

/**
 * Summarize one gymnast's meet-by-meet scores.
 *
 * Only events with at least one finite number get an average/high pair. A
 * routine exported as null is unavailable; it is never replaced by 0.
 * Averages and highs are rounded to 4 decimals to remove floating point noise.
 */
export function summarizeGymnastMeets(meets) {
  if (!Array.isArray(meets)) return {};
  const values = new Map(EVENT_FIELDS.map(({ field }) => [field, []]));
  let scoredMeets = 0;

  for (const meet of meets) {
    if (!meet || typeof meet !== "object") continue;
    let hasScore = false;
    for (const { field } of EVENT_FIELDS) {
      const score = finiteNumber(meet[field]);
      if (score === null) continue;
      values.get(field).push(score);
      hasScore = true;
    }
    if (hasScore) scoredMeets += 1;
  }

  const stats = {};
  for (const { field, key } of EVENT_FIELDS) {
    const scores = values.get(field);
    if (scores.length === 0) continue;
    const total = scores.reduce((sum, score) => sum + score, 0);
    stats[`${key}Average`] = round4(total / scores.length);
    stats[`${key}High`] = round4(Math.max(...scores));
  }
  if (scoredMeets > 0) stats.gymMeets = scoredMeets;
  return stats;
}

/**
 * Summarize a team's season dashboard.
 *
 * Team scores are numeric strings (for example "192.9250"). Before the first
 * meet they are null, but future postseason sessions can carry a 0 placeholder
 * (the API currently returns 0 for two April 2027 dates). A gymnastics team
 * score is never 0, so only positive scores count as scored meets. A 2027
 * dashboard therefore reports no score statistics until a meet is scored.
 * Rankings are only included when the API returns a positive number: 0 and
 * empty strings are placeholders for "not ranked yet".
 */
export function summarizeTeamDashboard(dashboard) {
  const stats = {};
  const meets = Array.isArray(dashboard?.meets) ? dashboard.meets : [];
  const scores = meets
    .map((meet) => finiteNumber(meet?.team_score))
    .filter((score) => score !== null && score > 0);

  if (scores.length > 0) {
    const total = scores.reduce((sum, score) => sum + score, 0);
    stats.gymTeamAverage = round4(total / scores.length);
    stats.gymTeamHigh = round4(Math.max(...scores));
    stats.gymMeets = scores.length;
  }

  for (const { field, key } of RANK_FIELDS) {
    const rank = finiteNumber(dashboard?.ranks?.[field]);
    if (rank !== null && rank > 0) stats[key] = rank;
  }
  return stats;
}

/**
 * Map Road to Nationals team ids onto app school ids using the /teams
 * response. Names must match the six MAC schools exactly after normalization.
 */
export function parseRtnTeams(json) {
  const result = new Map();
  const teams = Array.isArray(json?.teams) ? json.teams : [];
  const byName = new Map(
    Object.entries(SCHOOL_NAMES).map(([schoolId, name]) => [normalizedSchoolName(name), schoolId]),
  );
  for (const team of teams) {
    if (!team || team.id === undefined || team.id === null) continue;
    const schoolId = byName.get(normalizedSchoolName(team.team_name));
    if (!schoolId) continue;
    result.set(schoolId, Number(team.id));
  }
  return result;
}

/** Numeric Road to Nationals team id for an app school id, if it is a MAC school. */
export function rtnTeamIdFor(schoolId) {
  return GYMNASTICS_TEAM_IDS[schoolId];
}
