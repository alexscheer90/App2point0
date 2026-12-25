/**
 * School Sidearm cumulative statistics parsing and player matching.
 *
 * Each school's Sidearm site publishes one cumulative stats page per team and
 * season (/sports/<sport>/stats/<year>). The page ships every player's totals
 * as JSON in its __NUXT_DATA__ payload. That page is the primary source for
 * individual player statistics; NCAA leaderboards cover only the national
 * leaders, so most roster athletes never appeared there.
 *
 * Rules kept here so they can be tested without the network:
 * - a stat the source marks with -1, blank or "-" is unavailable and is left
 *   out; a real 0 from the source is kept as 0;
 * - rows are matched to roster athletes by Sidearm roster bio id first, then
 *   by an exact full name, then by a unique jersey number plus last name. A
 *   conflicting bio id blocks a name-only match, so two athletes with the same
 *   name never share stats;
 * - football publishes separate position-group lists with the same generic
 *   column names, so those keys carry their category prefix;
 * - baseball and softball repeat the same player in hitting, fielding and
 *   pitching lists. Their ambiguous columns (strikeouts, picked off) carry the
 *   category prefix so a two-way player keeps both numbers;
 * - earlier seasons are kept next to new ones, and previously verified numbers
 *   fill any season or key that a failed or partial import did not return.
 */

import { decodeHtmlEntities, normalizeName } from "./rosterParsing.mjs";

const PAYLOAD_META = new Set([
  "playerName",
  "playerUrl",
  "playerImageUrl",
  "playerUniform",
  "playerUniform2",
  "playerRosterBioId",
  "nameFromStats",
  "isAFooterStat",
  "number",
  "meetsMinHittingStats",
  "meetsMinPitchingStats",
  "meetsMinFieldingStats",
]);

// Fields repeated by every category for the same player; they are not prefixed.
const SHARED_STAT_FIELDS = new Set(["gamesPlayed", "gamesStarted", "gamesPlayedAndStarted"]);

const AGGREGATE_ROWS = new Set(["team", "opponents", "total", "totals"]);

// How many games a player got into, as opposed to what they did in them.
const BIGGEST_WINS = new Set([
  "gamesPlayed",
  "gamesStarted",
  "gamesPlayedAndStarted",
  "appearances",
  "minutesPlayed",
  "setsPlayed",
]);

// Columns some school templates publish that describe the page, not the player.
const IGNORED_ARCHIVE_FIELDS = new Set(["count", "matches", "seconds", "totalTimeInSeconds"]);

// Columns whose meaning depends on the category list in these sports.
const CATEGORY_AMBIGUOUS_FIELDS = {
  baseball: new Set(["strikeouts", "pickedOff"]),
  softball: new Set(["strikeouts", "pickedOff"]),
};

function capitalise(value) {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

/** Read the Nuxt state array embedded in a Sidearm page. */
export function parseNuxtPayload(html) {
  const match = String(html || "").match(/id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!match) return null;
  try {
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}

/** Nuxt serializes state as a flat array in which integers index other entries. */
export function resolvePayload(array, value, depth = 0) {
  if (depth > 12) return undefined;
  if (typeof value === "number" && Number.isInteger(value) && value >= 0 && value < array.length) {
    const target = array[value];
    if (Array.isArray(target)) return target.map((entry) => resolvePayload(array, entry, depth + 1));
    if (target && typeof target === "object") {
      const resolved = {};
      for (const [key, entry] of Object.entries(target)) {
        resolved[key] = resolvePayload(array, entry, depth + 1);
      }
      return resolved;
    }
    return target;
  }
  return value;
}

/** "Gleason, Tucker" -> "gleason tucker" -> normalized "tucker gleason". */
export function personKey(raw) {
  let name = String(raw || "").trim();
  if (name.includes(",")) {
    const [last, first] = name.split(",");
    name = `${first.trim()} ${last.trim()}`;
  }
  return normalizeName(name);
}

/** Convert one published cell into a number; -1, "-" and blanks mean unavailable. */
export function archiveNumber(raw, key) {
  if (raw === null || raw === undefined) return undefined;
  const text = String(raw).replace(/[%,]/g, "").trim();
  if (text === "" || text === "-") return undefined;
  const value = Number(text);
  if (!Number.isFinite(value)) return undefined;
  // Sidearm writes -1 for a column that does not apply to this player.
  if (value === -1) return undefined;
  if (/percentage/i.test(key)) {
    return Math.abs(value) <= 1 ? Number((value * 100).toFixed(1)) : value;
  }
  return value;
}

/** Named fields per category, plus whatever is nested a level down. */
function flattenStatRow(row) {
  const leaves = [];
  const walk = (source, group) => {
    for (const [key, value] of Object.entries(source)) {
      if (PAYLOAD_META.has(key)) continue;
      if (value && typeof value === "object") {
        walk(value, key.replace(/Stats$/i, "").toLowerCase());
      } else {
        leaves.push({ leaf: key, group, value });
      }
    }
  };
  walk(row, "");
  return leaves;
}

function rosterField(value) {
  if (value === undefined || value === null) return undefined;
  const text = String(value).trim();
  return text ? text : undefined;
}

/** Sidearm bio id from the row, or from the trailing number of its bio URL. */
export function statsEntryBioId(row) {
  const direct = rosterField(row?.playerRosterBioId);
  if (direct && direct !== "-1") return direct;
  const url = String(row?.playerUrl || "");
  const match = url.match(/\/roster\/[^/]+\/(\d+)(?:[/?#]|$)/);
  return match ? match[1] : undefined;
}

/**
 * Every player's totals for one published season, keyed by Sidearm bio id when
 * available. Values are `{ name, bioId, number, stats }`.
 *
 * Newer Sidearm pages ship the numbers in a Nuxt payload. Some schools (for
 * example Western Michigan and Sacramento State) still use the older Sidearm
 * template, where the same cumulative numbers are rendered as HTML tables.
 * Both templates produce the same map shape.
 */
export function parseSidearmSeason(html, sportId) {
  const nuxt = parseNuxtSidearmSeason(html, sportId);
  if (nuxt.size > 0) return nuxt;
  return parseLegacySidearmSeason(html, sportId);
}

function parseNuxtSidearmSeason(html, sportId) {
  const array = parseNuxtPayload(html);
  if (!array) return new Map();
  const holder = array.find(
    (entry) =>
      entry && typeof entry === "object" && !Array.isArray(entry) && "overallIndividualStats" in entry,
  );
  if (!holder) return new Map();
  const overall = resolvePayload(array, holder.overallIndividualStats);
  if (!overall || typeof overall !== "object") return new Map();

  const rows = [];
  const collect = (value, category) => {
    if (Array.isArray(value)) {
      for (const row of value) {
        if (!row || typeof row !== "object" || row.isAFooterStat) continue;
        const name = String(row.playerName || "").trim();
        if (!name || AGGREGATE_ROWS.has(name.toLowerCase())) continue;
        rows.push({
          name,
          number: rosterField(row.playerUniform),
          bioId: statsEntryBioId(row),
          category,
          leaves: flattenStatRow(row),
        });
      }
      return;
    }
    if (!value || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value)) {
      if (/conference/i.test(key)) continue;
      const label = key.replace(/^individual/i, "").replace(/Stats$/i, "").toLowerCase();
      collect(child, label || category);
    }
  };
  collect(overall, "");
  if (rows.length === 0) return new Map();

  // A nested column name that appears in more than one nested group needs its
  // group in the key, otherwise two different numbers land under one label.
  const groupsByLeaf = new Map();
  for (const row of rows) {
    for (const { leaf, group } of row.leaves) {
      if (!group) continue;
      if (!groupsByLeaf.has(leaf)) groupsByLeaf.set(leaf, new Set());
      groupsByLeaf.get(leaf).add(group);
    }
  }
  const ambiguous = CATEGORY_AMBIGUOUS_FIELDS[sportId] ?? new Set();
  const keyFor = (leaf, group, category) => {
    if (group) {
      if ((groupsByLeaf.get(leaf)?.size || 0) <= 1) return leaf;
      return group + capitalise(leaf);
    }
    if (SHARED_STAT_FIELDS.has(leaf)) return leaf;
    if (sportId === "football" && category) {
      // The football AVG/G column is per-game yards. Use the same key as the
      // NCAA per-game leaderboard so one stat never appears under two keys.
      const name = leaf === "averagePerGame" ? "yardsPerGame" : leaf;
      return category + capitalise(name);
    }
    if (ambiguous.has(leaf) && category) return category + capitalise(leaf);
    return leaf;
  };

  const byPlayer = new Map();
  for (const row of rows) {
    const key = row.bioId ? `bio:${row.bioId}` : `name:${personKey(row.name)}`;
    if (!key) continue;
    const player = byPlayer.get(key) || {
      name: row.name,
      bioId: row.bioId,
      number: row.number,
      stats: {},
    };
    if (!player.number && row.number) player.number = row.number;
    for (const { leaf, group, value } of row.leaves) {
      // The payload repeats grouped stats as flattened copies (attackStatsKills
      // next to attackStats.kills); the grouped form is the one to keep.
      if (IGNORED_ARCHIVE_FIELDS.has(leaf) || /^[a-z0-9]+Stats[A-Z]/.test(leaf)) continue;
      const statKey = keyFor(leaf, group, row.category);
      const number = archiveNumber(value, statKey);
      if (number === undefined) continue;
      // Keep a real 0 from the source. -1 / blank values were already dropped,
      // so a zero here means zero, not "unavailable".
      const existing = player.stats[statKey];
      if (existing === undefined) {
        player.stats[statKey] = number;
      } else if (BIGGEST_WINS.has(statKey)) {
        player.stats[statKey] = Math.max(existing, number);
      } else if (existing === 0 && number !== 0) {
        player.stats[statKey] = number;
      }
    }
    byPlayer.set(key, player);
  }
  for (const [key, player] of byPlayer) {
    if (Object.keys(player.stats).length === 0) byPlayer.delete(key);
  }
  return byPlayer;
}

/* ------------------------------------------- legacy Sidearm stats tables */

// The older Sidearm template prints the same cumulative numbers as HTML
// tables, one table per category. Column labels are short codes (GP, AVG,
// 3PT%). These maps turn those columns into the same stat keys the Nuxt
// payload uses, so both templates feed one player record.
const LEGACY_BASKETBALL_TABLES = {
  Overall: {
    GP: "gamesPlayed",
    GS: "gamesStarted",
    MIN: "minutesPlayed",
    "MIN/G": "minutesPerGame",
    FGM: "fieldGoals",
    FGA: "fieldGoalsAttempted",
    "FG%": "fieldGoalsPercentage",
    "3PT": "threePointFieldGoals",
    "3PTA": "threePointFieldGoalsAttempted",
    "3PT%": "threePointFieldGoalsPercentage",
    FT: "freeThrows",
    FTM: "freeThrows",
    FTA: "freeThrowsAttempted",
    "FT%": "freeThrowsPercentage",
    PTS: "points",
    AVG: "pointsPerGame",
    "OFF REB": "reboundsOffensive",
    "DEF REB": "reboundsDefensive",
    REB: "rebounds",
    "REB/G": "reboundsPerGame",
    PF: "personalFouls",
    AST: "assists",
    TO: "turnovers",
    STL: "steals",
    BLK: "blocks",
  },
  Averages: {
    GP: "gamesPlayed",
    "MIN/G": "minutesPerGame",
    "FG%": "fieldGoalsPercentage",
    "3PT%": "threePointFieldGoalsPercentage",
    "FT%": "freeThrowsPercentage",
    "OFF REB": "reboundsOffensivePerGame",
    "DEF REB": "reboundsDefensivePerGame",
    "REB/G": "reboundsPerGame",
    "AST/G": "assistsPerGame",
    STL: "stealsPerGame",
    BLK: "blocksPerGame",
    "PTS/G": "pointsPerGame",
  },
};

const LEGACY_BASEBALL_TABLES = {
  Batting: {
    AVG: "battingAverage",
    OPS: "ops",
    "GP-GS": ["gamesPlayed", "gamesStarted"],
    AB: "atBats",
    R: "runs",
    H: "hits",
    "2B": "doubles",
    "3B": "triples",
    HR: "homeRuns",
    RBI: "runsBattedIn",
    TB: "totalBases",
    "SLG%": "sluggingPercentage",
    BB: "walks",
    HBP: "hitByPitch",
    SO: "hittingStrikeouts",
    GDP: "groundedIntoDoublePlay",
    "OB%": "onBasePercentage",
    SF: "sacrificeFlies",
    SH: "sacrificeHits",
    SB: "legacyStolenBases",
  },
  Pitching: {
    ERA: "earnedRunAverage",
    WHIP: "whip",
    "W-L": ["wins", "losses"],
    "APP-GS": ["appearances", "gamesStarted"],
    CG: "gamesCompleted",
    SHO: "legacyShutoutPair",
    SV: "saves",
    IP: "inningsPitched",
    H: "hitsAllowed",
    R: "runsAllowed",
    ER: "earnedRunsAllowed",
    BB: "walksAllowed",
    SO: "pitchingStrikeouts",
    "2B": "doublesAllowed",
    "3B": "triplesAllowed",
    HR: "homeRunsAllowed",
    AB: "opponentsAtBats",
    "B/AVG": "opponentsBattingAverage",
    WP: "wildPitches",
    HBP: "hitBatters",
    BK: "balks",
    SFA: "sacrificeFliesAllowed",
    SHA: "sacrificeHitsAllowed",
  },
  Fielding: {
    TC: "totalChances",
    PO: "putouts",
    A: "assists",
    E: "errors",
    "FLD%": "fieldingPercentage",
    DP: "doublePlays",
    SBA: "stolenBasesAgainst",
    CSB: "caughtStealingBy",
    PB: "passedBalls",
    CI: "catchersInterference",
  },
};

const LEGACY_FOOTBALL_TABLES = {
  Rushing: {
    GP: "gamesPlayed",
    ATT: "rushingAttempts",
    Gain: "rushingGain",
    Loss: "rushingLoss",
    Net: "rushingNet",
    AVG: "rushingAverage",
    TD: "rushingTouchdowns",
    Long: "rushingLongest",
    "AVG/G": "rushingYardsPerGame",
  },
  Passing: {
    GP: "gamesPlayed",
    RTG: "passingEfficiency",
    CMP: "passingCompletions",
    COMP: "passingCompletions",
    ATT: "passingAttempts",
    INT: "passingInterceptions",
    "%": "passingPercentage",
    YDS: "passingYards",
    TD: "passingTouchdowns",
    Long: "passingLongest",
    "AVG/G": "passingYardsPerGame",
  },
  Receiving: {
    GP: "gamesPlayed",
    NO: "receivingReceptions",
    YDS: "receivingYards",
    AVG: "receivingAverage",
    TD: "receivingTouchdowns",
    Long: "receivingLongest",
    "AVG/G": "receivingYardsPerGame",
  },
  Defensive: {
    GP: "gamesPlayed",
    Solo: "defensiveTacklesUnassisted",
    ASST: "defensiveTacklesAssisted",
    TOT: "defensiveTotalTackles",
    "TFL-YDS": ["defensiveTotalTacklesForLoss", "defensiveTackleForLossYards"],
    "SCK-YDS": ["defensiveTotalSacks", "defensiveSackYardsForLoss"],
    "Sacks-YDS": ["defensiveTotalSacks", "defensiveSackYardsForLoss"],
    INT: "defensivePassesIntercepted",
    BU: "defensivePassBreakups",
    QBH: "defensiveQuarterbackHurries",
    FR: "defensiveFumblesRecovered",
    FF: "defensiveFumblesForces",
    KICK: "defensiveBlockedKicks",
    SAF: "defensiveSafety",
  },
  Punting: {
    NO: "puntingAttempts",
    YDS: "puntingYards",
    AVG: "puntingAverage",
    Long: "puntingLongest",
    TB: "puntingTouchbacks",
    FC: "puntingFairCatches",
    I20: "puntingInside20",
    "50+": "puntingFiftyPlus",
    BLK: "puntingBlocked",
  },
  "Field Goals": {
    "FGM-FGA": ["fieldgoalMade", "fieldgoalAttempts"],
    "%": "fieldgoalPercentage",
    Long: "fieldgoalLongestFieldGoal",
    BLK: "fieldgoalBlocked",
  },
  Kickoffs: {
    NO: "kickoffAttempts",
    YDS: "kickoffYards",
    AVG: "kickoffAverage",
    TB: "kickoffTouchbacks",
    OB: "kickoffOutofBounds",
  },
  "Punt Return": {
    NO: "puntReturns",
    YDS: "puntreturnYards",
    AVG: "puntreturnAverage",
    TD: "puntreturnTouchdowns",
    Long: "puntreturnLongest",
  },
  "Kickoff Return": {
    NO: "kickReturns",
    YDS: "kickreturnYards",
    AVG: "kickreturnAverage",
    TD: "kickreturnTouchdowns",
    Long: "kickreturnLongest",
  },
  Scoring: {
    TD: "scoringTouchdowns",
    FG: "scoringFieldgoals",
    SAF: "scoringSafeties",
    KICK: ["scoringPatKicksMade", "scoringPatKicksAtt"],
    RUSH: ["scoringPatRushesMade", "scoringPatRushesAtt"],
    RCV: "scoringPatReceptions",
    PASS: ["scoringPatPassesMade", "scoringPatPassesAtt"],
    DXP: "scoringDxp",
    PTS: "scoringPoints",
  },
};

const LEGACY_SOCCER_TABLES = {
  Offensive: {
    GP: "gamesPlayed",
    GS: "gamesStarted",
    G: "goals",
    A: "assists",
    PTS: "points",
    SH: "shots",
    "SH%": "shotPercentage",
    SOG: "shotsOnGoal",
    "SOG%": "shotsOnGoalPercentage",
    GW: "gameWinners",
  },
  Goalkeeping: {
    GP: "gamesPlayed",
    GS: "gamesStarted",
    MIN: "legacyClockMinutes",
    GA: "goalsAllowed",
    GAA: "goalsAgainstAverage",
    SV: "saves",
    "SV%": "savesPercentage",
    W: "wins",
    L: "losses",
    T: "ties",
    "SHO/CBO": "legacyShutoutPair",
    SF: "shotsFaced",
    SHO: "shutouts",
  },
};

const LEGACY_VOLLEYBALL_TABLES = {
  Offensive: {
    SP: "setsPlayed",
    MP: "gamesPlayed",
    MS: "gamesStarted",
    PTS: "points",
    "PTS/S": "pointsPerSet",
    K: "kills",
    "K/S": "killsPerSet",
    E: "attackErrors",
    TA: "attackTotalAttempts",
    PCT: "hittingPercentage",
    A: "setAssists",
    "A/S": "assistsPerSet",
    SA: "serviceAces",
    "SA/S": "serviceAcesPerSet",
    SE: "serviceErrors",
  },
  Defensive: {
    labels: {
      SP: "setsPlayed",
      DIG: "digs",
      "DIG/S": "digsPerSet",
      "RE/S": "receptionErrorsPerSet",
      BS: "solos",
      BA: "blockAssists",
      BLK: "totalBlocks",
      "BLK/S": "blocksPerSet",
      BE: "blockErrors",
      BHE: "ballHandlingErrors",
    },
    // The defensive table prints three RE columns in a row (errors, attempts,
    // percentage) with the same data-label, so the cell order names them.
    sequences: {
      RE: ["receptionErrors", "totalReceptionAttempts", "receptionPercentage"],
    },
  },
};

const LEGACY_TABLES = {
  football: LEGACY_FOOTBALL_TABLES,
  mbball: LEGACY_BASKETBALL_TABLES,
  wbball: LEGACY_BASKETBALL_TABLES,
  baseball: LEGACY_BASEBALL_TABLES,
  softball: LEGACY_BASEBALL_TABLES,
  wsoc: LEGACY_SOCCER_TABLES,
  wvball: LEGACY_VOLLEYBALL_TABLES,
};

function legacyText(fragment) {
  return decodeHtmlEntities(String(fragment || "").replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

/** Only individual cumulative tables; team, game-by-game and conference tables are skipped. */
function isLegacyIndividualTable(caption) {
  if (!caption) return false;
  if (/Conference|Game|High|Category|Leaders|Participation|Superlative|Team|Opponent/i.test(caption)) return false;
  if (/^Individual Player Averages$/i.test(caption)) return true;
  return (/^Individual\b/i.test(caption) || /^Overall Individual\b/i.test(caption)) && /Statistics$/i.test(caption);
}

/** "Individual Overall Batting Statistics" -> "Batting". */
function legacyCategory(caption) {
  if (/^Overall Individual Statistics$/i.test(caption)) return "Overall";
  if (/^Individual Player Averages$/i.test(caption)) return "Averages";
  const match = caption.match(/^Individual (?:Overall )?(.+?) Statistics$/i);
  return match ? match[1].trim() : "";
}

function legacyTableConfig(sportId, category) {
  const tables = LEGACY_TABLES[sportId];
  if (!tables) return null;
  const key = Object.keys(tables).find((name) => name.toLowerCase() === category.toLowerCase());
  return key ? tables[key] : null;
}

/** Player name and Sidearm bio id from the row's bio link. */
function legacyRowPlayer(row) {
  for (const anchor of row.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const attrs = anchor[1];
    const text = legacyText(anchor[2]);
    const bioId =
      (attrs.match(/data-player-id="(\d+)"/i) || [])[1] ||
      (attrs.match(/\/roster\/[a-z0-9-]+\/(\d+)\b/i) || [])[1];
    if (!bioId) continue;
    if (!text || /^(?:view|full) bio$/i.test(text)) continue;
    return { name: text, bioId };
  }
  return null;
}

function addLegacyStat(stats, key, value) {
  if (value === undefined || !key) return;
  const existing = stats[key];
  if (existing === undefined) {
    stats[key] = value;
  } else if (BIGGEST_WINS.has(key)) {
    stats[key] = Math.max(existing, value);
  } else if (existing === 0 && value !== 0) {
    stats[key] = value;
  }
}

function applyLegacyValues(stats, spec, raw) {
  if (Array.isArray(spec)) {
    const parts = String(raw)
      .split(/[-/]/)
      .map((part) => part.trim());
    spec.forEach((key, index) => {
      if (parts[index] === undefined) return;
      addLegacyStat(stats, key, archiveNumber(parts[index], key));
    });
    return;
  }
  if (spec === "legacyStolenBases") {
    // "19-25" means 19 steals in 25 attempts.
    const parts = String(raw).split(/[-/]/).map((part) => part.trim());
    const made = archiveNumber(parts[0], "stolenBases");
    const attempts = parts[1] === undefined ? undefined : archiveNumber(parts[1], "stolenBasesAttemps");
    addLegacyStat(stats, "stolenBases", made);
    addLegacyStat(stats, "stolenBasesAttemps", attempts);
    if (made !== undefined && attempts !== undefined && attempts >= made) {
      addLegacyStat(stats, "caughtStealing", attempts - made);
    }
    return;
  }
  if (spec === "legacyShutoutPair") {
    // "5-0" or "4/0" means solo shutouts and combined shutouts.
    const parts = String(raw).split(/[-/]/).map((part) => part.trim());
    addLegacyStat(stats, "shutouts", archiveNumber(parts[0], "shutouts"));
    addLegacyStat(stats, "combinedShutouts", archiveNumber(parts[1], "combinedShutouts"));
    return;
  }
  if (spec === "legacyClockMinutes") {
    // Goalkeeper minutes print as "970:24" (minutes:seconds).
    const clock = String(raw).trim().match(/^(\d+):(\d{1,2})$/);
    if (clock) {
      const minutes = Number(clock[1]) + Number(clock[2]) / 60;
      addLegacyStat(stats, "minutesPlayed", Number(minutes.toFixed(1)));
      return;
    }
    addLegacyStat(stats, "minutesPlayed", archiveNumber(raw, "minutesPlayed"));
    return;
  }
  addLegacyStat(stats, spec, archiveNumber(raw, spec));
}

/** Parse one older Sidearm cumulative stats page (server-rendered HTML tables). */
export function parseLegacySidearmSeason(html, sportId) {
  const text = String(html || "");
  if (!text || !LEGACY_TABLES[sportId]) return new Map();
  if (!/sidearm-cume-stats|sidearm-table/i.test(text)) return new Map();

  const byPlayer = new Map();
  for (const tableMatch of text.matchAll(/<table\b[^>]*>[\s\S]*?<\/table>/gi)) {
    const table = tableMatch[0];
    const caption = legacyText((table.match(/<caption[^>]*>([\s\S]*?)<\/caption>/i) || [])[1] || "");
    if (!isLegacyIndividualTable(caption)) continue;
    const config = legacyTableConfig(sportId, legacyCategory(caption));
    if (!config) continue;
    const labels = config.labels || config;
    const sequences = config.sequences || {};

    const body = (table.match(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i) || [])[1] || "";
    for (const rowMatch of body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const row = rowMatch[1];
      const who = legacyRowPlayer(row);
      if (!who) continue;

      const cells = [...row.matchAll(/<(?:td|th)\b([^>]*)>([\s\S]*?)<\/(?:td|th)>/gi)].map((cell) => ({
        attrs: cell[1],
        label: ((cell[1].match(/data-label="([^"]*)"/i) || [])[1] || "").trim(),
        text: legacyText(cell[2]),
      }));

      const jerseyCell = cells.find((cell) => !cell.label && /^#?\d{1,2}$/.test(cell.text));
      const number = jerseyCell ? jerseyCell.text.replace(/^#/, "") : undefined;

      const stats = {};
      const sequenceUse = new Map();
      for (const cell of cells) {
        const label = cell.label;
        if (!label || /^BIO$/i.test(label)) continue;
        if (sequences[label]) {
          const used = sequenceUse.get(label) || 0;
          sequenceUse.set(label, used + 1);
          const keys = sequences[label];
          applyLegacyValues(stats, keys[Math.min(used, keys.length - 1)], cell.text);
          continue;
        }
        const spec = labels[label];
        if (!spec) continue;
        applyLegacyValues(stats, spec, cell.text);
      }
      if (Object.keys(stats).length === 0) continue;

      const key = `bio:${who.bioId}`;
      const player = byPlayer.get(key) || { name: who.name, bioId: who.bioId, number, stats: {} };
      if (!player.number && number) player.number = number;
      for (const [statKey, value] of Object.entries(stats)) {
        addLegacyStat(player.stats, statKey, value);
      }
      byPlayer.set(key, player);
    }
  }
  return byPlayer;
}

/** Jersey numbers compare without leading zeros or spaces. */
export function normalizeJerseyNumber(raw) {
  const text = String(raw ?? "").trim().replace(/^#/, "");
  if (!text) return "";
  return text.replace(/^0+(?=\d)/, "");
}

/** Build the lookup tables used to match a stats row to one roster athlete. */
export function createRosterIndex(players) {
  const byBioId = new Map();
  const byName = new Map();
  const byNameTokens = new Map();
  const byNumberLastName = new Map();
  const byLastName = new Map();
  for (const player of players) {
    if (!player || typeof player.name !== "string") continue;
    const bioId = rosterField(player.rosterBioId);
    if (bioId) {
      if (!byBioId.has(bioId)) byBioId.set(bioId, []);
      byBioId.get(bioId).push(player);
    }
    const nameKey = personKey(player.name);
    if (nameKey) {
      if (!byName.has(nameKey)) byName.set(nameKey, []);
      byName.get(nameKey).push(player);
      // School stat pages print "Last, First" while rosters print "First Last".
      // Comparing sorted tokens catches the same exact name in either order.
      const tokenKey = nameKey.split(" ").sort().join(" ");
      if (!byNameTokens.has(tokenKey)) byNameTokens.set(tokenKey, []);
      byNameTokens.get(tokenKey).push(player);
    }
    const lastName = nameKey.split(" ").pop();
    if (lastName) {
      if (!byLastName.has(lastName)) byLastName.set(lastName, []);
      byLastName.get(lastName).push(player);
    }
    const number = normalizeJerseyNumber(player.number);
    if (lastName && number) {
      const key = `${lastName}|${number}`;
      if (!byNumberLastName.has(key)) byNumberLastName.set(key, []);
      byNumberLastName.get(key).push(player);
    }
  }
  return { byBioId, byName, byNameTokens, byNumberLastName, byLastName };
}

function uniqueMatch(candidates) {
  return Array.isArray(candidates) && candidates.length === 1 ? candidates[0] : null;
}

/** Add a bio id learned from a stats row so later seasons find the athlete. */
function rememberBioId(index, bioId, player) {
  if (!bioId) return;
  const existing = index.byBioId.get(bioId);
  if (!existing) index.byBioId.set(bioId, [player]);
}

/**
 * First names agree when they are equal, one is an initial, or one is a
 * prefix of the other ("Mike" / "Michael"). Used only when a stale bio id on
 * a stats page already disagrees with the roster bio id.
 */
function firstNamesCompatible(entryName, rosterName) {
  const entryKey = personKey(entryName);
  const rosterKey = personKey(rosterName);
  const entryFirst = entryKey.split(" ")[0] ?? "";
  const rosterFirst = rosterKey.split(" ")[0] ?? "";
  if (!entryFirst || !rosterFirst) return false;
  if (entryFirst === rosterFirst) return true;
  if (entryFirst[0] !== rosterFirst[0]) return false;
  return (
    entryFirst.length === 1 ||
    rosterFirst.length === 1 ||
    entryFirst.startsWith(rosterFirst) ||
    rosterFirst.startsWith(entryFirst)
  );
}

// Common short forms used on school stat sheets. Each list is one name group.
const FIRST_NAME_GROUPS = [
  ["nicholas", "nick", "nicky"],
  ["nathan", "nate", "nat"],
  ["ronald", "ron", "ronnie"],
  ["charles", "charlie", "chuck", "chas"],
  ["christopher", "chris"],
  ["aidan", "aiden"],
  ["zachary", "zach", "zac", "zack"],
  ["patrick", "pat", "paddy"],
  ["michael", "mike", "mikey", "mick"],
  ["william", "will", "bill", "billy"],
  ["robert", "rob", "bobby", "bob"],
  ["james", "jim", "jimmy", "jamie"],
  ["joseph", "joe", "joey"],
  ["daniel", "dan", "danny"],
  ["matthew", "matt"],
  ["anthony", "tony"],
  ["andrew", "andy", "drew"],
  ["benjamin", "ben", "benny"],
  ["samuel", "sam", "sammy"],
  ["alexander", "alex"],
  ["jonathan", "jon"],
  ["john", "johnny", "jack"],
  ["timothy", "tim", "timmy"],
  ["thomas", "tom", "tommy"],
  ["edward", "ed", "eddie", "ted"],
  ["david", "dave"],
  ["stephen", "steven", "steve"],
  ["gregory", "greg"],
  ["kenneth", "ken", "kenny"],
  ["lawrence", "larry"],
  ["raymond", "ray"],
];

function canonicalFirstName(name) {
  const first = personKey(name).split(" ")[0] ?? "";
  if (!first) return null;
  for (const group of FIRST_NAME_GROUPS) {
    if (group.includes(first)) return group[0];
  }
  return null;
}

function firstNamesMatchWithAlias(entryName, rosterName) {
  if (firstNamesCompatible(entryName, rosterName)) return true;
  const entryCanonical = canonicalFirstName(entryName);
  return Boolean(entryCanonical && entryCanonical === canonicalFirstName(rosterName));
}

/**
 * Accept a name or jersey match, but on a bio id conflict require extra proof:
 * the same jersey number for an exact full-name match, or compatible first
 * names for a jersey-number + last-name match. The conflicting bio id becomes
 * an alias so later seasons that use the same old id still find the athlete;
 * the roster page's bio id stays the canonical value on the player.
 */
function acceptNameMatch(candidate, entry, bioId, index, proof) {
  const rosterBio = rosterField(candidate.rosterBioId);
  if (bioId && rosterBio && bioId !== rosterBio) {
    if (!proof()) return null;
    rememberBioId(index, bioId, candidate);
    return candidate;
  }
  if (bioId && !rosterBio) {
    candidate.rosterBioId = bioId;
    rememberBioId(index, bioId, candidate);
  }
  return candidate;
}

/**
 * Match one stats row to a roster athlete. Returns null when the row cannot be
 * tied to exactly one athlete; a full-name or jersey match is rejected when the
 * two rows carry different Sidearm bio ids.
 */
export function matchStatsEntry(entry, index) {
  if (!entry || !index) return null;
  const bioId = rosterField(entry.bioId);

  if (bioId) {
    const byBio = uniqueMatch(index.byBioId.get(bioId));
    if (byBio) return byBio;
    const anybodyWithBio = index.byBioId.get(bioId);
    if (anybodyWithBio && anybodyWithBio.length > 1) return null;
  }

  const nameKey = personKey(entry.name);
  let byName = uniqueMatch(index.byName.get(nameKey));
  if (!byName && nameKey) {
    const tokenKey = nameKey.split(" ").sort().join(" ");
    byName = uniqueMatch(index.byNameTokens?.get(tokenKey));
  }
  if (byName) {
    return acceptNameMatch(byName, entry, bioId, index, () => {
      const entryNumber = normalizeJerseyNumber(entry.number);
      const rosterNumber = normalizeJerseyNumber(byName.number);
      return Boolean(entryNumber && rosterNumber && entryNumber === rosterNumber);
    });
  }

  const lastName = nameKey.split(" ").pop();
  const number = normalizeJerseyNumber(entry.number);
  if (lastName && number) {
    const candidate = uniqueMatch(index.byNumberLastName.get(`${lastName}|${number}`));
    if (candidate) {
      return acceptNameMatch(candidate, entry, bioId, index, () =>
        firstNamesCompatible(entry.name, candidate.name),
      );
    }
  }

  // School PDFs and older tables print no jersey number or bio id, and often
  // use a short first name ("Zac" for "Zachary"). Allow that only when the
  // last name belongs to exactly one roster athlete and the first names agree.
  if (!bioId && lastName) {
    const candidates = index.byLastName?.get(lastName) ?? [];
    if (
      candidates.length === 1 &&
      firstNamesMatchWithAlias(entry.name, candidates[0].name)
    ) {
      return candidates[0];
    }
  }
  return null;
}

/** True when a stats object has at least one finite number (zero counts). */
export function hasNumericStats(stats) {
  if (!stats || typeof stats !== "object" || Array.isArray(stats)) return false;
  return Object.values(stats).some((value) => typeof value === "number" && Number.isFinite(value));
}

// Earlier generated data stored the school per-game yardage columns under
// keys ending in AveragePerGame. They are the same numbers as the per-game
// yard keys, so old data is read into the one canonical key.
const STAT_KEY_ALIASES = {
  passingAveragePerGame: "passingYardsPerGame",
  rushingAveragePerGame: "rushingYardsPerGame",
  receivingAveragePerGame: "receivingYardsPerGame",
};

function numericStats(stats) {
  if (!stats || typeof stats !== "object" || Array.isArray(stats)) return {};
  const clean = {};
  for (const [key, value] of Object.entries(stats)) {
    if (typeof value !== "number" || !Number.isFinite(value)) continue;
    const canonical = STAT_KEY_ALIASES[key];
    if (canonical) {
      // The school cumulative page is the primary source, so its old value
      // wins over an older NCAA copy of the same number.
      clean[canonical] = value;
    } else if (clean[key] === undefined) {
      clean[key] = value;
    }
  }
  return clean;
}

function seasonRank(label) {
  const match = String(label).match(/(\d{4})(?:\s*-\s*(\d{2,4}))?/);
  if (!match) return 0;
  const start = Number(match[1]);
  let end = start;
  if (match[2]) {
    end = Number(match[2]);
    if (match[2].length === 2) {
      end += Math.floor(start / 100) * 100 + (end < start % 100 ? 100 : 0);
    }
  }
  return start * 10000 + end;
}

/**
 * Sidearm names its cumulative stats page by the year the season starts, so
 * 2026-27 basketball is /stats/2026 and the 2025-26 archive is /stats/2025.
 * Calendar-year sports use the season year itself. Returns the current season
 * first, then each archive season the sport publishes.
 */
export function sidearmSeasonsForSport(sport) {
  const seasonText = String(sport.season);
  const currentYear = seasonText.match(/\d{4}/)?.[0] ?? seasonText;
  const seasons = [{ year: currentYear, label: seasonText, current: true }];
  for (const entry of sport.archive || []) {
    const year = String(entry.year);
    const label = String(entry.label);
    if (seasons.some((item) => item.label === label || item.year === year)) continue;
    seasons.push({ year, label, current: false });
  }
  return seasons;
}

/** Sort season labels newest first, keeping the current season at the top. */
export function sortSeasonLabels(labels, currentSeason) {
  return [...new Set(labels)].sort((a, b) => {
    if (a === currentSeason) return -1;
    if (b === currentSeason) return 1;
    return seasonRank(b) - seasonRank(a) || b.localeCompare(a);
  });
}

/**
 * Merge a generated player's current numbers and earlier-season history with
 * numbers already verified in the committed data.
 *
 * `history` is an object or Map of season label -> stats. New numbers win for
 * any season or key they contain; previously verified numbers fill every gap,
 * so a failed or partial page fetch cannot erase known statistics. A real zero
 * counts as a number, so it is kept too.
 */
export function preserveSeasonStats({
  currentSeason,
  currentStats,
  history = {},
  previousPlayer = null,
  updatedAt = null,
  previousUpdatedAt = null,
}) {
  const freshStamp = typeof updatedAt === "string" && updatedAt ? updatedAt : null;
  const oldFallbackStamp =
    typeof previousUpdatedAt === "string" && previousUpdatedAt ? previousUpdatedAt : null;
  const currentLine = { season: currentSeason, stats: numericStats(currentStats), updatedAt: null };
  if (hasNumericStats(currentLine.stats)) currentLine.updatedAt = freshStamp;
  const lines = new Map();
  lines.set(currentSeason, currentLine);

  const entries = history instanceof Map ? [...history.entries()] : Object.entries(history || {});
  for (const [label, stats] of entries) {
    if (!label) continue;
    const clean = numericStats(stats);
    if (!hasNumericStats(clean)) continue;
    if (label === currentSeason) {
      currentLine.stats = { ...clean, ...currentLine.stats };
      if (freshStamp && !currentLine.updatedAt) currentLine.updatedAt = freshStamp;
      continue;
    }
    const existing = lines.get(label);
    if (!existing) {
      lines.set(label, { season: label, stats: clean, updatedAt: freshStamp });
    } else {
      const hadStats = hasNumericStats(existing.stats);
      existing.stats = { ...clean, ...existing.stats };
      if (!hadStats && freshStamp) existing.updatedAt = freshStamp;
    }
  }

  if (previousPlayer) {
    const previousLines = Array.isArray(previousPlayer.seasonStats) ? previousPlayer.seasonStats : [];
    for (const line of previousLines) {
      if (!line || typeof line.season !== "string") continue;
      const old = numericStats(line.stats);
      if (!hasNumericStats(old)) continue;
      const oldStamp =
        (typeof line.updatedAt === "string" && line.updatedAt ? line.updatedAt : null) ??
        oldFallbackStamp;
      if (line.season === currentSeason) {
        const hadStats = hasNumericStats(currentLine.stats);
        currentLine.stats = { ...old, ...currentLine.stats };
        // Only retained numbers get the old timestamp; fresh numbers keep the run time.
        if (!hadStats) currentLine.updatedAt = oldStamp;
      } else {
        const existing = lines.get(line.season);
        if (!existing) {
          lines.set(line.season, { season: line.season, stats: old, updatedAt: oldStamp });
        } else {
          const hadStats = hasNumericStats(existing.stats);
          existing.stats = { ...old, ...existing.stats };
          if (!hadStats) existing.updatedAt = oldStamp;
        }
      }
    }
  }

  const order = sortSeasonLabels([...lines.keys()], currentSeason);
  const seasonStats = order
    .map((label) => {
      const line = lines.get(label);
      if (!line) return null;
      if (label !== currentSeason && !hasNumericStats(line.stats)) return null;
      const result = { season: label, stats: line.stats };
      if (line.updatedAt) result.updatedAt = line.updatedAt;
      return result;
    })
    .filter(Boolean);

  return {
    stats: currentLine.stats,
    seasonStats,
  };
}
