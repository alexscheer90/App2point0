/**
 * Validation for the generated MAC statistics files:
 *   - client/src/data/macTeamStats.ts  (macTeamStats)
 *   - server/data/macPlayers.ts        (macPlayers)
 *
 * scripts/fetch-mac-stats.mjs runs these checks on the new data BEFORE it
 * overwrites the committed files, so a failed or partial fetch cannot replace
 * verified statistics with an incomplete set. scripts/verify-generated-data.mjs
 * runs the same checks on the committed files in CI and the data workflow.
 *
 * The floors below come from the verified set (December 2026): 124 team stat
 * blocks for 14 sports across all 13 schools, and 4,609 players. They leave
 * room for normal roster changes while stopping a whole feed or school from
 * silently dropping out.
 */

/** The 13 football/basketball/etc. members the fetch script reads. */
export const EXPECTED_SCHOOLS = [
  "akron",
  "ballstate",
  "bowlinggreen",
  "buffalo",
  "centralmichigan",
  "easternmichigan",
  "kentstate",
  "massachusetts",
  "miamioh",
  "ohio",
  "sacramentostate",
  "toledo",
  "westernmichigan",
];

/** Sports with a team stat block. Golf, cross country, track and rowing are meet-scored and have none. */
export const EXPECTED_TEAM_STAT_SPORTS = [
  "baseball",
  "fhockey",
  "football",
  "gym",
  "mbball",
  "mten",
  "softball",
  "wbball",
  "wlax",
  "wrestling",
  "wsoc",
  "wswim",
  "wten",
  "wvball",
];

/** Sports that have at least one player in the verified set. */
export const EXPECTED_PLAYER_SPORTS = EXPECTED_TEAM_STAT_SPORTS;

// Absolute floors. The current verified counts are 124 team stat blocks and
// about 3,700 athletes, so these block an empty or badly broken run.
export const MIN_TEAM_STAT_COUNT = 90;
export const MIN_PLAYER_COUNT = 2500;
export const MIN_PLAYERS_PER_SCHOOL = 25;

// Roster staff who were previously stored as athletes. They must never come
// back; the roster parser rejects staff cards by their bio link.
const KNOWN_STAFF = new Set([
  "toledo|brandon hannum",
  "toledo|carrie schonter-cherry",
]);

const ATHLETE_FIELDS = [
  "position",
  "year",
  "number",
  "height",
  "weight",
  "hometown",
  "previousSchool",
];

function hasStats(stats) {
  return isPlainObject(stats) && Object.keys(stats).length > 0;
}

/**
 * A roster card with no athlete fields and no stats at all is a coach or
 * support-staff card, not an athlete. Athletes on a roster card carry at least
 * one of position, year, jersey number, height, weight, hometown or last
 * school, or have a stat line.
 */
export function looksLikeStaffRow(player) {
  if (!isPlainObject(player)) return false;
  if (ATHLETE_FIELDS.some((field) => isNonEmptyString(player[field]))) return false;
  if (hasStats(player.stats)) return false;
  const lines = Array.isArray(player.seasonStats) ? player.seasonStats : [];
  if (lines.some((line) => hasStats(line?.stats))) return false;
  return true;
}

/** True for a known roster staff member stored as a player. */
export function isKnownStaffPlayer(player) {
  if (!isPlainObject(player)) return false;
  const name = String(player.name ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  return KNOWN_STAFF.has(`${player.schoolId}|${name}`);
}

/** True for Team IMPACT honorary team members, who are not varsity athletes. */
export function isTeamImpactRow(player) {
  if (!isPlainObject(player)) return false;
  const name = String(player.name ?? "");
  const position = String(player.position ?? "");
  return /\(\s*team impact\s*\)/i.test(name) || /team impact/i.test(position);
}

/** Only real athlete rows from a previous file are used for keep-ratio checks. */
function previousAthletes(players) {
  if (!Array.isArray(players)) return [];
  return players.filter(
    (player) => !looksLikeStaffRow(player) && !isKnownStaffPlayer(player) && !isTeamImpactRow(player),
  );
}

// A normal run must keep at least this share of the existing verified rows.
// Overall 80%; per school and per sport 70% (small groups can lose a few rows
// to normal roster changes, but not a whole feed).
const OVERALL_KEEP_RATIO = 0.8;
const GROUP_KEEP_RATIO = 0.7;

const TEAM_STATS_MARKER = "export const macTeamStats: TeamStat[] =";
const PLAYERS_MARKER = "export const macPlayers =";
const PLAYERS_SUFFIX = "] as unknown as Player[]";

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function checkStatValues(stats, where, errors) {
  if (!isPlainObject(stats)) {
    errors.push(`${where} is not an object.`);
    return 0;
  }
  let numbers = 0;
  for (const [key, value] of Object.entries(stats)) {
    if (value === null) {
      errors.push(`${where}.${key} is null (a missing number would corrupt stats).`);
    } else if (typeof value === "number") {
      if (!Number.isFinite(value)) errors.push(`${where}.${key} is not a finite number.`);
      else numbers += 1;
    } else if (typeof value === "string") {
      if (!value.trim()) errors.push(`${where}.${key} is an empty string.`);
    } else if (typeof value === "boolean") {
      // fine
    } else {
      errors.push(`${where}.${key} has an unexpected ${typeof value} value.`);
    }
  }
  return numbers;
}

function countBy(items, key) {
  const counts = new Map();
  for (const item of items) {
    const value = item?.[key];
    if (typeof value !== "string") continue;
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

function checkTeamStats(teamStats, errors, warnings) {
  if (!Array.isArray(teamStats)) {
    errors.push("macTeamStats is not an array.");
    return;
  }
  if (teamStats.length < MIN_TEAM_STAT_COUNT) {
    errors.push(
      `macTeamStats has ${teamStats.length} blocks; at least ${MIN_TEAM_STAT_COUNT} are required.`,
    );
  }

  const ids = new Set();
  const schools = new Set(EXPECTED_SCHOOLS);
  const sports = new Set(EXPECTED_TEAM_STAT_SPORTS);

  teamStats.forEach((entry, index) => {
    const where = `macTeamStats[${index}]`;
    if (!isPlainObject(entry)) {
      errors.push(`${where} is not an object.`);
      return;
    }
    if (!isNonEmptyString(entry.id)) errors.push(`${where}.id is missing.`);
    else if (ids.has(entry.id)) errors.push(`${where}.id "${entry.id}" is duplicated.`);
    else ids.add(entry.id);
    if (!schools.has(entry.schoolId)) errors.push(`${where}.schoolId "${entry.schoolId}" is not a MAC school.`);
    if (!sports.has(entry.sportId)) errors.push(`${where}.sportId "${entry.sportId}" is not a supported stat sport.`);
    if (!isNonEmptyString(entry.season)) errors.push(`${where}.season is missing.`);
    if (!isNonEmptyString(entry.lastUpdated) || Number.isNaN(Date.parse(entry.lastUpdated))) {
      errors.push(`${where}.lastUpdated is not a valid date.`);
    }
    const numbers = checkStatValues(entry.stats, `${where}.stats`, errors);
    if (numbers === 0) errors.push(`${where}.stats has no numeric values.`);
  });

  const bySport = countBy(teamStats, "sportId");
  for (const sport of EXPECTED_TEAM_STAT_SPORTS) {
    if (!bySport.has(sport)) errors.push(`macTeamStats has no blocks for ${sport}.`);
  }
  const bySchool = countBy(teamStats, "schoolId");
  for (const school of EXPECTED_SCHOOLS) {
    if (!bySchool.has(school)) errors.push(`macTeamStats has no blocks for ${school}.`);
  }

  if (teamStats.length > 0 && warnings) {
    const coveredSports = EXPECTED_TEAM_STAT_SPORTS.filter((sport) => bySport.has(sport)).length;
    if (coveredSports < EXPECTED_TEAM_STAT_SPORTS.length) {
      warnings.push(`macTeamStats covers ${coveredSports} of ${EXPECTED_TEAM_STAT_SPORTS.length} sports.`);
    }
  }
}

function checkPlayers(players, errors, warnings) {
  if (!Array.isArray(players)) {
    errors.push("macPlayers is not an array.");
    return;
  }
  if (players.length < MIN_PLAYER_COUNT) {
    errors.push(`macPlayers has ${players.length} players; at least ${MIN_PLAYER_COUNT} are required.`);
  }

  const schools = new Set(EXPECTED_SCHOOLS);
  const sports = new Set(EXPECTED_PLAYER_SPORTS);
  const ids = new Map();

  players.forEach((player, index) => {
    const where = `macPlayers[${index}]`;
    if (!isPlainObject(player)) {
      errors.push(`${where} is not an object.`);
      return;
    }
    if (!isNonEmptyString(player.id)) errors.push(`${where}.id is missing.`);
    else ids.set(player.id, (ids.get(player.id) ?? 0) + 1);
    if (!schools.has(player.schoolId)) errors.push(`${where}.schoolId "${player.schoolId}" is not a MAC school.`);
    if (!sports.has(player.sportId)) errors.push(`${where}.sportId "${player.sportId}" is not a supported player sport.`);
    if (!isNonEmptyString(player.name)) errors.push(`${where}.name is missing.`);
    if (isKnownStaffPlayer(player)) {
      errors.push(`${where} "${player.name}" is roster staff, not an athlete.`);
    } else if (isTeamImpactRow(player)) {
      errors.push(`${where} "${player.name}" is a Team IMPACT honorary member, not a varsity athlete.`);
    } else if (looksLikeStaffRow(player)) {
      errors.push(
        `${where} "${player.name}" has no athlete profile fields and no stats; it looks like a roster staff card.`,
      );
    }
    checkStatValues(player.stats ?? {}, `${where}.stats`, errors);
    if (!Array.isArray(player.seasonStats) || player.seasonStats.length === 0) {
      errors.push(`${where}.seasonStats is empty.`);
    } else {
      player.seasonStats.forEach((line, lineIndex) => {
        const lineWhere = `${where}.seasonStats[${lineIndex}]`;
        if (!isPlainObject(line)) {
          errors.push(`${lineWhere} is not an object.`);
          return;
        }
        if (!isNonEmptyString(line.season)) errors.push(`${lineWhere}.season is missing.`);
        checkStatValues(line.stats, `${lineWhere}.stats`, errors);
      });
    }
  });

  const bySchool = countBy(players, "schoolId");
  for (const school of EXPECTED_SCHOOLS) {
    const count = bySchool.get(school) ?? 0;
    if (count === 0) errors.push(`macPlayers has no players for ${school}.`);
    else if (count < MIN_PLAYERS_PER_SCHOOL) {
      errors.push(`macPlayers has only ${count} players for ${school}; at least ${MIN_PLAYERS_PER_SCHOOL} are required.`);
    }
  }
  const bySport = countBy(players, "sportId");
  for (const sport of EXPECTED_PLAYER_SPORTS) {
    if (!bySport.has(sport)) errors.push(`macPlayers has no players for ${sport}.`);
  }

  // Duplicate ids make React keys and player lookups ambiguous. This was a
  // warning once; it is now a failure so an HTML-encoded name cannot slip in.
  const duplicateIds = Array.from(ids.entries()).filter(([, count]) => count > 1);
  for (const [id, count] of duplicateIds) {
    errors.push(
      `macPlayers id "${id}" appears ${count} times; check for HTML-encoded names in the source feeds.`,
    );
  }
}

function checkAgainstPrevious(current, previous, label, keyField, errors) {
  if (!Array.isArray(previous) || previous.length === 0) return;
  const minOverall = Math.floor(previous.length * OVERALL_KEEP_RATIO);
  if (current.length < minOverall) {
    errors.push(
      `${label} has ${current.length} rows, down from ${previous.length}; at least ${minOverall} (${Math.round(OVERALL_KEEP_RATIO * 100)}%) are required to replace verified data.`,
    );
  }

  const before = countBy(previous, keyField);
  const after = countBy(current, keyField);
  for (const [group, previousCount] of before) {
    const currentCount = after.get(group) ?? 0;
    const minGroup = Math.max(1, Math.floor(previousCount * GROUP_KEEP_RATIO));
    if (currentCount < minGroup) {
      errors.push(
        `${label} ${keyField} "${group}" has ${currentCount} rows, down from ${previousCount}; at least ${minGroup} are required.`,
      );
    }
  }
}

/**
 * Compare groups such as school/sport ("akron/football"). A school total or a
 * sport total can hide one school/sport group falling out (a roster page that
 * has flipped to next season, or a team stat block that was not fetched).
 */
function checkAgainstPreviousGroups(current, previous, label, groupOf, errors) {
  if (!Array.isArray(previous) || previous.length === 0) return;
  const count = (items) => {
    const counts = new Map();
    for (const item of items) {
      const group = groupOf(item);
      if (typeof group !== "string" || !group) continue;
      counts.set(group, (counts.get(group) ?? 0) + 1);
    }
    return counts;
  };
  const before = count(previous);
  const after = count(current);
  for (const [group, previousCount] of before) {
    const currentCount = after.get(group) ?? 0;
    const minGroup = Math.max(1, Math.floor(previousCount * GROUP_KEEP_RATIO));
    if (currentCount < minGroup) {
      errors.push(
        `${label} school/sport "${group}" has ${currentCount} rows, down from ${previousCount}; at least ${minGroup} are required.`,
      );
    }
  }
}

/**
 * Validate the generated arrays. Pass `previous` ({ teamStats, players }) to
 * also compare against the committed files; leave it out for the static check.
 * Returns { ok, errors, warnings, counts }.
 */
export function validateGeneratedData({ teamStats, players, previous = null }) {
  const errors = [];
  const warnings = [];

  checkTeamStats(teamStats, errors, warnings);
  checkPlayers(players, errors, warnings);

  if (previous) {
    if (Array.isArray(teamStats)) {
      checkAgainstPrevious(teamStats, previous.teamStats, "macTeamStats", "sportId", errors);
      checkAgainstPrevious(teamStats, previous.teamStats, "macTeamStats", "schoolId", errors);
      checkAgainstPreviousGroups(
        teamStats,
        previous.teamStats,
        "macTeamStats",
        (entry) => `${entry?.schoolId}/${entry?.sportId}`,
        errors,
      );
    }
    if (Array.isArray(players)) {
      // Previous files may hold roster staff rows from before the parser skip;
      // compare athletes only, so removing staff does not look like data loss.
      const baseline = previousAthletes(previous.players);
      checkAgainstPrevious(players, baseline, "macPlayers", "sportId", errors);
      checkAgainstPrevious(players, baseline, "macPlayers", "schoolId", errors);
      checkAgainstPreviousGroups(
        players,
        baseline,
        "macPlayers",
        (player) => `${player?.schoolId}/${player?.sportId}`,
        errors,
      );
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    counts: {
      teamStats: Array.isArray(teamStats) ? teamStats.length : 0,
      players: Array.isArray(players) ? players.length : 0,
      teamStatsBySport: Object.fromEntries(countBy(teamStats ?? [], "sportId")),
      playersBySport: Object.fromEntries(countBy(players ?? [], "sportId")),
      teamStatsBySchool: Object.fromEntries(countBy(teamStats ?? [], "schoolId")),
      playersBySchool: Object.fromEntries(countBy(players ?? [], "schoolId")),
    },
  };
}

/** Read macTeamStats out of the generated TypeScript file text. */
export function parseTeamStatsFile(text) {
  const start = text.indexOf(TEAM_STATS_MARKER);
  if (start < 0) throw new Error("macTeamStats declaration not found.");
  const afterMarker = text.slice(start + TEAM_STATS_MARKER.length);
  const end = afterMarker.lastIndexOf("]");
  if (end < 0) throw new Error("macTeamStats array end not found.");
  const body = afterMarker.slice(afterMarker.indexOf("[") , end + 1);
  return JSON.parse(body);
}

/** Read macPlayers out of the generated TypeScript file text. */
export function parsePlayersFile(text) {
  const start = text.indexOf(PLAYERS_MARKER);
  if (start < 0) throw new Error("macPlayers declaration not found.");
  let afterMarker = text.slice(start + PLAYERS_MARKER.length);
  const suffixAt = afterMarker.indexOf(PLAYERS_SUFFIX);
  if (suffixAt >= 0) afterMarker = afterMarker.slice(0, suffixAt + 1);
  const arrayStart = afterMarker.indexOf("[");
  const end = afterMarker.lastIndexOf("]");
  if (arrayStart < 0 || end < arrayStart) throw new Error("macPlayers array end not found.");
  return JSON.parse(afterMarker.slice(arrayStart, end + 1));
}
