#!/usr/bin/env node
/**
 * Regenerates client/src/data/macTeamStats.ts and server/data/macPlayers.ts.
 *
 *   npm run fetch:stats
 *
 * Sources
 *   - NCAA (https://ncaa-api.henrygd.me, MIT): conference standings, team stat
 *     leaderboards, individual stat leaderboards for the current and past seasons.
 *   - Each school's own Sidearm athletics site: the current roster page, which is
 *     where jersey numbers, heights, weights, academic year, hometown, last school
 *     and headshots come from. Those fields are not published by the NCAA feeds.
 *
 *   - getsomemaction.com: the conference's own standings page for every sport it
 *     sponsors, which is where win-loss records come from for the sports ncaa.com
 *     does not publish standings for (baseball, softball, soccer, volleyball,
 *     field hockey, lacrosse, wrestling, gymnastics, tennis, swimming).
 *   - Each school's Sidearm season archive (/sports/<sport>/stats/<year>), which
 *     holds that season's cumulative numbers for the whole team. Those pages
 *     embed the season as JSON, so every player's totals are available rather
 *     than only the league leaders.
 *
 * Career stats come from the school archives, so every current player gets a
 * line for each season they played there. The NCAA leaderboards are still read
 * for earlier seasons and fill in whatever the archive does not carry. Nothing is
 * estimated: a season with no data is simply absent.
 *
 * MAC membership for 2026: Northern Illinois has left and Sacramento State is a
 * football-only affiliate, so Sacramento State is only looked up for football.
 *
 * Golf, cross country and track & field are scored by meet rather than by
 * dual-meet record, so the conference publishes no standings or stats for them.
 */

import { readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  parsePlayersFile,
  parseTeamStatsFile,
  validateGeneratedData,
} from "./lib/generatedDataValidation.mjs";

const BASE = "https://ncaa-api.henrygd.me";
const REQUEST_GAP_MS = 240;
const ROSTER_GAP_MS = 350;
const ARCHIVE_GAP_MS = 300;
const OUT_TEAM_STATS = path.resolve("client/src/data/macTeamStats.ts");
// The server reads players from server/data/macPlayers.ts (server/routes.ts).
const OUT_PLAYERS = path.resolve("server/data/macPlayers.ts");

// ncaa.com prints shortened school names; map them onto the app's school ids.
// `roster` is the school's athletics host, `sports` limits affiliate members to
// the sports they actually compete in the MAC.
const SCHOOLS = [
  { id: "akron", names: ["akron"], roster: "gozips.com" },
  { id: "ballstate", names: ["ball st", "ball state"], roster: "ballstatesports.com" },
  { id: "bowlinggreen", names: ["bowling green", "bowling green st"], roster: "bgsufalcons.com" },
  { id: "buffalo", names: ["buffalo"], roster: "ubbulls.com" },
  { id: "centralmichigan", names: ["central mich", "central michigan"], roster: "cmuchippewas.com" },
  { id: "easternmichigan", names: ["eastern mich", "eastern michigan"], roster: "emueagles.com" },
  { id: "kentstate", names: ["kent st", "kent state"], roster: "kentstatesports.com" },
  { id: "miamioh", names: ["miami (oh)", "miami (ohio)", "miami oh", "miami"], roster: "miamiredhawks.com" },
  { id: "ohio", names: ["ohio"], roster: "ohiobobcats.com" },
  { id: "toledo", names: ["toledo"], roster: "utrockets.com" },
  { id: "westernmichigan", names: ["western mich", "western michigan"], roster: "wmubroncos.com" },
  { id: "massachusetts", names: ["massachusetts", "umass"], roster: "umassathletics.com" },
  {
    id: "sacramentostate",
    names: ["sacramento st", "sacramento state"],
    roster: "hornetsports.com",
    sports: ["football"],
  },
];

const ROSTER_PATHS = {
  football: "football",
  mbball: "mens-basketball",
  wbball: "womens-basketball",
  baseball: "baseball",
  softball: "softball",
  wsoc: "womens-soccer",
  wvball: "womens-volleyball",
  fhockey: "field-hockey",
  wlax: "womens-lacrosse",
  wrestling: "wrestling",
  gym: "gymnastics",
  mten: "mens-tennis",
  wten: "womens-tennis",
  wswim: "womens-swimming-and-diving",
  mswim: "mens-swimming-and-diving",
  mgolf: "mens-golf",
  wgolf: "womens-golf",
  msoccer: "mens-soccer",
  mtennis: "mens-tennis",
  wtennis: "womens-tennis",
  crosscountry: "cross-country",
  track: "track-and-field",
};

// Sports the conference sponsors that ncaa.com has no team/individual stats feed
// for. The MAC standings page still ranks them, so they get a record block.
const STANDINGS_ONLY_SPORTS = [
  { sportId: "wrestling", path: "wrestling" },
  { sportId: "gym", path: "gym" },
  { sportId: "mten", path: "mten" },
  { sportId: "wten", path: "wten" },
  { sportId: "wswim", path: "wswim" },
];

const SPORTS = [
  {
    api: "football/fbs",
    sportId: "football",
    macPath: "football",
    season: "2026",
    // School archive pages, one per season, for the career view.
    archive: [
      { year: "2025", label: "2025" },
      { year: "2024", label: "2024" },
      { year: "2023", label: "2023" },
      { year: "2022", label: "2022" },
      { year: "2021", label: "2021" },
    ],
    pastSeasons: ["2025", "2024", "2023"],
    teamStats: [
      { id: "27", key: "scoringOffense" },
      { id: "28", key: "scoringDefense" },
      { id: "21", key: "totalOffense" },
      { id: "22", key: "totalDefense" },
      { id: "23", key: "rushingOffense" },
      { id: "24", key: "rushingDefense" },
      { id: "25", key: "passingOffense" },
      { id: "695", key: "passingDefense" },
      { id: "29", key: "turnoverMargin" },
      { id: "466", key: "sacks" },
      { id: "467", key: "tacklesForLoss" },
      // ncaa.com reports these two as ratios (.434); scale them to 0-100 so the
      // stats card shows "43.4%" instead of "0.4%".
      { id: "699", key: "thirdDownPercentage", scale: 100 },
      { id: "703", key: "redZonePercentage", scale: 100 },
      { id: "98", key: "netPunting" },
    ],
    players: [
      { id: "454", key: "passingYardsPerGame" },
      { id: "7", key: "rushingYardsPerGame" },
      { id: "13", key: "receivingYardsPerGame" },
      { id: "34", key: "totalTackles" },
      { id: "36", key: "sacks" },
      { id: "14", key: "interceptionsPerGame" },
    ],
  },
  {
    api: "basketball-men/d1",
    sportId: "mbball",
    macPath: "mbball",
    season: "2026-27",
    // Winter sports archive by the season's ending year.
    archive: [
      { year: "2026", label: "2025-26" },
      { year: "2025", label: "2024-25" },
      { year: "2024", label: "2023-24" },
      { year: "2023", label: "2022-23" },
      { year: "2022", label: "2021-22" },
    ],
    pastSeasons: ["2025", "2024", "2023"],
    teamStats: [
      { id: "145", key: "scoringOffense" },
      { id: "146", key: "scoringDefense" },
      { id: "147", key: "scoringMargin" },
      { id: "148", key: "fieldGoalPercentage" },
      { id: "149", key: "fieldGoalPercentageDefense" },
      { id: "152", key: "threePointPercentage" },
      { id: "518", key: "threePointPercentageDefense" },
      { id: "150", key: "freeThrowPercentage" },
      { id: "932", key: "reboundsPerGame" },
      { id: "151", key: "reboundMargin" },
      { id: "216", key: "assistsPerGame" },
      { id: "217", key: "turnoversPerGame" },
      { id: "215", key: "stealsPerGame" },
      { id: "214", key: "blocksPerGame" },
      { id: "474", key: "assistTurnoverRatio" },
    ],
    players: [
      { id: "136", key: "pointsPerGame" },
      { id: "137", key: "reboundsPerGame" },
      { id: "140", key: "assistsPerGame" },
      { id: "139", key: "stealsPerGame" },
      { id: "138", key: "blocksPerGame" },
    ],
  },
  {
    api: "basketball-women/d1",
    sportId: "wbball",
    macPath: "wbball",
    season: "2026-27",
    archive: [
      { year: "2026", label: "2025-26" },
      { year: "2025", label: "2024-25" },
      { year: "2024", label: "2023-24" },
      { year: "2023", label: "2022-23" },
      { year: "2022", label: "2021-22" },
    ],
    pastSeasons: ["2025", "2024", "2023"],
    teamStats: [
      { id: "111", key: "scoringOffense" },
      { id: "112", key: "scoringDefense" },
      { id: "113", key: "scoringMargin" },
      { id: "114", key: "fieldGoalPercentage" },
      { id: "115", key: "fieldGoalPercentageDefense" },
      { id: "118", key: "threePointPercentage" },
      { id: "517", key: "threePointPercentageDefense" },
      { id: "116", key: "freeThrowPercentage" },
      { id: "1015", key: "reboundsPerGame" },
      { id: "117", key: "reboundMargin" },
      { id: "220", key: "assistsPerGame" },
      { id: "289", key: "turnoversPerGame" },
      { id: "219", key: "stealsPerGame" },
      { id: "218", key: "blocksPerGame" },
      { id: "472", key: "assistTurnoverRatio" },
    ],
    players: [
      { id: "102", key: "pointsPerGame" },
      { id: "103", key: "reboundsPerGame" },
      { id: "106", key: "assistsPerGame" },
      { id: "105", key: "stealsPerGame" },
      { id: "104", key: "blocksPerGame" },
    ],
  },
  // From here on ncaa.com is addressed by category name, because the stat ids
  // differ per sport and are resolved from the sport's own category list.
  {
    api: "baseball/d1",
    sportId: "baseball",
    macPath: "baseball",
    season: "2026",
    archive: [
      { year: "2025", label: "2025" },
      { year: "2024", label: "2024" },
      { year: "2023", label: "2023" },
      { year: "2022", label: "2022" },
      { year: "2021", label: "2021" },
    ],
    pastSeasons: ["2025", "2024", "2023"],
    calendarSeasons: true,
    teamStats: [
      { name: "Batting Average", key: "battingAverage" },
      { name: "Earned Run Average", key: "earnedRunAverage" },
      { name: "Fielding Percentage", key: "fieldingPercentage", scale: 100 },
      { name: "Scoring", key: "runsPerGame" },
      { name: "Home Runs", key: "homeRuns" },
      { name: "Hits", key: "hits" },
      { name: "Stolen Bases", key: "stolenBases" },
      { name: "On Base Percentage", key: "onBasePercentage", scale: 100 },
      { name: "Slugging Percentage", key: "sluggingPercentage", scale: 100 },
      { name: "Strikeouts Per Nine Innings", key: "strikeoutsPerNine" },
      { name: "WHIP", key: "whip" },
    ],
    players: [
      { name: "Batting Average", key: "battingAverage" },
      { name: "Home Runs", key: "homeRuns" },
      { name: "Runs Batted In", key: "runsBattedIn" },
      { name: "Hits", key: "hits" },
      { name: "Stolen Bases", key: "stolenBases" },
      { name: "Earned Run Average", key: "earnedRunAverage" },
      { name: "Strikeouts", key: "strikeouts" },
    ],
  },
  {
    api: "softball/d1",
    sportId: "softball",
    macPath: "softball",
    season: "2026",
    archive: [
      { year: "2025", label: "2025" },
      { year: "2024", label: "2024" },
      { year: "2023", label: "2023" },
      { year: "2022", label: "2022" },
      { year: "2021", label: "2021" },
    ],
    pastSeasons: ["2025", "2024", "2023"],
    calendarSeasons: true,
    teamStats: [
      { name: "Batting Average", key: "battingAverage" },
      { name: "Earned Run Average", key: "earnedRunAverage" },
      { name: "Fielding Percentage", key: "fieldingPercentage", scale: 100 },
      { name: "Scoring", key: "runsPerGame" },
      { name: "Home Runs", key: "homeRuns" },
      { name: "Runs Batted In", key: "runsBattedIn" },
      { name: "On Base Percentage", key: "onBasePercentage", scale: 100 },
      { name: "Slugging Percentage", key: "sluggingPercentage", scale: 100 },
      { name: "WHIP", key: "whip" },
    ],
    players: [
      { name: "Batting Average", key: "battingAverage" },
      { name: "Home Runs", key: "homeRuns" },
      { names: ["Runs Batted In", "RBIs"], key: "runsBattedIn" },
      { name: "Hits", key: "hits" },
      { name: "Earned Run Average", key: "earnedRunAverage" },
      { name: "Strikeouts", key: "strikeouts" },
    ],
  },
  {
    api: "soccer-women/d1",
    sportId: "wsoc",
    macPath: "wsoc",
    season: "2026",
    archive: [
      { year: "2025", label: "2025" },
      { year: "2024", label: "2024" },
      { year: "2023", label: "2023" },
      { year: "2022", label: "2022" },
      { year: "2021", label: "2021" },
    ],
    pastSeasons: ["2025", "2024", "2023"],
    calendarSeasons: true,
    teamStats: [
      { name: "Scoring Offense", key: "goalsPerGame" },
      { name: "Goals-Against Average", key: "goalsAgainstAverage" },
      { name: "Assists Per Game", key: "assistsPerGame" },
      { name: "Points Per Game", key: "pointsPerGame" },
      { name: "Shots Per Game", key: "shotsPerGame" },
      { name: "Shots on Goal Per Game", key: "shotsOnGoalPerGame" },
      { name: "Goal Differential", key: "goalDifferential" },
      { name: "Corner Kicks Per Game", key: "cornerKicksPerGame" },
      { name: "Fouls Per Game", key: "foulsPerGame" },
      { name: "Save Pct", key: "savePercentage", scale: 100 },
      { name: "Shutout Percentage", key: "shutoutPercentage", scale: 100 },
    ],
    players: [
      { name: "Goals Per Game", key: "goalsPerGame" },
      { name: "Assists Per Game", key: "assistsPerGame" },
      { name: "Points Per Game", key: "pointsPerGame" },
      { name: "Saves Per Game", key: "savesPerGame" },
      { name: "Goals Against Average", key: "goalsAgainstAverage" },
      { name: "Game-Winning Goals", key: "gameWinningGoals" },
    ],
  },
  {
    api: "volleyball-women/d1",
    sportId: "wvball",
    macPath: "wvball",
    season: "2026",
    archive: [
      { year: "2025", label: "2025" },
      { year: "2024", label: "2024" },
      { year: "2023", label: "2023" },
      { year: "2022", label: "2022" },
      { year: "2021", label: "2021" },
    ],
    pastSeasons: ["2025", "2024", "2023"],
    calendarSeasons: true,
    teamStats: [
      { name: "Hitting Percentage", key: "hittingPercentage", scale: 100 },
      { name: "Kills Per Set", key: "killsPerSet" },
      { name: "Assists Per Set", key: "assistsPerSet" },
      { name: "Aces Per Set", key: "acesPerSet" },
      { name: "Blocks Per Set", key: "blocksPerSet" },
      { name: "Digs Per Set", key: "digsPerSet" },
      { name: "Opp Hitting Percentage", key: "opponentHittingPercentage", scale: 100 },

    ],
    players: [
      { name: "Kills Per Set", key: "killsPerSet" },
      { name: "Hitting Percentage", key: "hittingPercentage", scale: 100 },
      { name: "Assists Per Set", key: "assistsPerSet" },
      { name: "Digs Per Set", key: "digsPerSet" },
      { name: "Blocks Per Set", key: "blocksPerSet" },
      { name: "Aces Per Set", key: "acesPerSet" },
      { name: "Points Per Set", key: "pointsPerSet" },
    ],
  },
  {
    api: "fieldhockey/d1",
    sportId: "fhockey",
    macPath: "fhockey",
    season: "2026",
    archive: [
      { year: "2025", label: "2025" },
      { year: "2024", label: "2024" },
      { year: "2023", label: "2023" },
      { year: "2022", label: "2022" },
      { year: "2021", label: "2021" },
    ],
    pastSeasons: ["2025", "2024", "2023"],
    calendarSeasons: true,
    teamStats: [
      { name: "Goals Per Game", key: "goalsPerGame" },
      { name: "Goals Against Average", key: "goalsAgainstAverage" },
      { name: "Assists Per Game", key: "assistsPerGame" },
      { name: "Points Per Game", key: "pointsPerGame" },
      { name: "Saves Per Game", key: "savesPerGame" },
      { name: "Save Percentage", key: "savePercentage", scale: 100 },
      { name: "Penalty Corners Per Game", key: "penaltyCornersPerGame" },
      { name: "Scoring Margin", key: "scoringMargin" },
      { name: "Shutouts Per Game", key: "shutoutsPerGame" },
    ],
    players: [
      { name: "Goals Per Game", key: "goalsPerGame" },
      { name: "Assists Per Game", key: "assistsPerGame" },
      { name: "Points Per Game", key: "pointsPerGame" },
      { name: "Saves Per Game", key: "savesPerGame" },
      { name: "Save Percentage", key: "savePercentage", scale: 100 },
      { name: "Defensive Saves", key: "defensiveSaves" },
    ],
  },
  {
    api: "lacrosse-women/d1",
    sportId: "wlax",
    macPath: "wlax",
    season: "2026",
    archive: [
      { year: "2025", label: "2025" },
      { year: "2024", label: "2024" },
      { year: "2023", label: "2023" },
      { year: "2022", label: "2022" },
      { year: "2021", label: "2021" },
    ],
    pastSeasons: ["2025", "2024", "2023"],
    calendarSeasons: true,
    teamStats: [
      { name: "Scoring Offense", key: "goalsPerGame" },
      { name: "Scoring Defense", key: "goalsAgainstPerGame" },
      { name: "Scoring Margin", key: "scoringMargin" },
      { name: "Assists Per Game", key: "assistsPerGame" },
      { name: "Points Per Game", key: "pointsPerGame" },
      { name: "Shots Per Game", key: "shotsPerGame" },
      { name: "Draw Controls Per Game", key: "drawControlsPerGame" },
      { name: "Caused Turnovers Per Game", key: "causedTurnoversPerGame" },
      { name: "Ground Balls Per Game", key: "groundBallsPerGame" },
      { name: "Saves Percentage", key: "savePercentage", scale: 100 },
      { name: "Clearing Percentage", key: "clearingPercentage", scale: 100 },
      { name: "Free Position Percentage", key: "freePositionPercentage", scale: 100 },
    ],
    players: [
      { name: "Goals Per Game", key: "goalsPerGame" },
      { name: "Assists Per Game", key: "assistsPerGame" },
      { name: "Points Per Game", key: "pointsPerGame" },
      { name: "Draw Controls Per Game", key: "drawControlsPerGame" },
      { name: "Caused Turnovers Per Game", key: "causedTurnoversPerGame" },
      { name: "Ground Balls Per Game", key: "groundBallsPerGame" },
      { name: "Free Position Goals Per Game", key: "freePositionGoalsPerGame" },
    ],
  },
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function getJson(route) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const res = await fetch(BASE + route, { headers: { "User-Agent": "mobile-maction-stats" } });
    if (res.ok) {
      await sleep(REQUEST_GAP_MS);
      return res.json();
    }
    if (res.status === 404) {
      await sleep(REQUEST_GAP_MS);
      return null;
    }
    // 429 / 5xx: back off and retry.
    await sleep(800 * (attempt + 1));
  }
  throw new Error(`Failed to fetch ${route}`);
}

async function getText(url) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
      },
    });
    if (res.ok) {
      await sleep(ROSTER_GAP_MS);
      return res.text();
    }
    if (res.status === 404) {
      await sleep(ROSTER_GAP_MS);
      return null;
    }
    await sleep(900 * (attempt + 1));
  }
  return null;
}

/** Turn HTML entities from school roster pages back into plain text. */
function decodeHtmlEntities(value) {
  const named = {
    amp: "&",
    quot: '"',
    apos: "'",
    lt: "<",
    gt: ">",
    nbsp: " ",
    rsquo: "\u2019",
    lsquo: "\u2018",
    ldquo: "\u201c",
    rdquo: "\u201d",
    ndash: "\u2013",
    mdash: "\u2014",
  };
  return String(value || "")
    .replace(/&#x([0-9a-fA-F]+);/g, (_match, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_match, code) => String.fromCodePoint(Number(code)))
    .replace(/&([a-zA-Z]+);/g, (match, name) => named[name] ?? match);
}

function normalizeName(name) {
  return decodeHtmlEntities(name)
    .toLowerCase()
    .replace(/[.'\u2019,]/g, "")
    // Keep what is inside the brackets: "Miami (OH)" must not collide with
    // "Miami (FL)", and ncaa.com prints MAC Miami as "Miami (OH)".
    .replace(/[()]/g, " ")
    .replace(/[^a-z ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const NAME_TO_SCHOOL = new Map();
for (const school of SCHOOLS) {
  for (const alias of school.names) NAME_TO_SCHOOL.set(normalizeName(alias), school.id);
}

function schoolIdFor(rawName) {
  return NAME_TO_SCHOOL.get(normalizeName(rawName)) || null;
}

/** Sacramento State only competes in MAC football. */
function schoolPlaysSport(schoolId, sportId) {
  const school = SCHOOLS.find((entry) => entry.id === schoolId);
  if (!school) return false;
  return school.sports ? school.sports.includes(sportId) : true;
}

const IGNORED_COLUMNS = new Set(["Rank", "Team", "School", "Cl", "Position", "Height", "Name", "G", "GM", "GP"]);

/** The headline number for a stat row is the last numeric column after Rank/Team/G. */
function headlineValue(row) {
  const keys = Object.keys(row);
  for (let i = keys.length - 1; i >= 0; i -= 1) {
    const key = keys[i];
    if (IGNORED_COLUMNS.has(key)) continue;
    const raw = String(row[key]).replace(/[%,]/g, "").trim();
    if (raw === "" || raw === "-") continue;
    const value = Number(raw);
    if (Number.isFinite(value)) return value;
  }
  return undefined;
}

function toNumber(raw) {
  if (raw === undefined || raw === null) return undefined;
  const value = Number(String(raw).replace(/[%,]/g, "").trim());
  return Number.isFinite(value) ? value : undefined;
}

const CLASS_MAP = {
  fr: "FR",
  freshman: "FR",
  "redshirt freshman": "FR",
  "r-fr": "FR",
  so: "SO",
  sophomore: "SO",
  "redshirt sophomore": "SO",
  "r-so": "SO",
  jr: "JR",
  junior: "JR",
  "redshirt junior": "JR",
  "r-jr": "JR",
  sr: "SR",
  senior: "SR",
  "redshirt senior": "SR",
  "r-sr": "SR",
  gr: "GR",
  graduate: "GR",
  "graduate student": "GR",
  "5th": "GR",
  "5th yr": "GR",
};

function toClass(raw) {
  if (!raw) return undefined;
  const key = String(raw).toLowerCase().replace(/\./g, "").replace(/\s+/g, " ").trim();
  return CLASS_MAP[key];
}

/**
 * Leaderboards are paginated 50 rows per page. Team lists are short, but the
 * national individual lists can run 20+ pages, so cap them and treat a failed
 * page as the end of the list rather than losing the whole run.
 */
async function fetchStatList(route, maxPages = 10) {
  const first = await getJson(route);
  if (!first?.data) return { rows: [], updated: first?.updated };
  const rows = [...first.data];
  const pages = Math.min(first.pages || 1, maxPages);
  for (let page = 2; page <= pages; page += 1) {
    try {
      const next = await getJson(`${route}?page=${page}`);
      if (next?.data) rows.push(...next.data);
    } catch (error) {
      console.warn(`   ! stopped at page ${page} of ${route}: ${error.message}`);
      break;
    }
  }
  return { rows, updated: first.updated };
}

async function fetchEveryPage(route, maxPages = 10) {
  const { rows } = await fetchStatList(route, maxPages);
  return rows;
}

/**
 * ncaa.com lists the stat categories for a sport; neighbouring seasons keep the
 * same ids, so the list is only needed once per sport.
 */
function categoryMap(categories) {
  const map = new Map();
  for (const category of categories || []) {
    const name = String(category.name || "").toLowerCase().trim();
    if (name && !map.has(name)) map.set(name, category.id);
  }
  return map;
}

async function fetchCategories(api) {
  try {
    const json = await getJson(`/stats/${api}`);
    return { team: categoryMap(json?.team), individual: categoryMap(json?.individual) };
  } catch (error) {
    console.warn(`   ! stat categories ${api}: ${error.message}`);
    return { team: new Map(), individual: new Map() };
  }
}

/**
 * Football and basketball pin their stat ids; every other sport resolves by
 * name, and some categories are spelled differently between sports (softball
 * calls runs batted in "RBIs"), so a category may list alternates.
 */
function resolveCategories(categories, lookup) {
  const resolved = [];
  for (const category of categories || []) {
    const candidates = category.names || [category.name || category.key];
    const id =
      category.id ||
      candidates.map((name) => lookup.get(String(name).toLowerCase().trim())).find(Boolean);
    if (!id) {
      console.warn(`   ! no stat category for ${candidates[0]}`);
      continue;
    }
    resolved.push({ ...category, id });
  }
  return resolved;
}

async function fetchStandings(api) {
  const json = await getJson(`/standings/${api}`);
  if (!json?.data) return new Map();
  const conference = json.data.find((entry) => /mid-?american|\bMAC\b/i.test(entry.conference || ""));
  if (!conference) return new Map();

  const records = new Map();
  for (const row of conference.standings || []) {
    const schoolId = schoolIdFor(row.School);
    if (!schoolId) continue;
    const record = {
      conferenceWins: toNumber(row["Conference W"]),
      conferenceLosses: toNumber(row["Conference L"]),
      wins: toNumber(row["Overall W"]),
      losses: toNumber(row["Overall L"]),
    };
    const pointsFor = toNumber(row["Overall PF"]);
    const pointsAgainst = toNumber(row["Overall PA"]);
    if (pointsFor !== undefined) record.pointsFor = pointsFor;
    if (pointsAgainst !== undefined) record.pointsAgainst = pointsAgainst;
    records.set(schoolId, record);
  }
  return records;
}

/* ----------------------------------------------------------------- standings */

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/**
 * ncaa.com stamps each leaderboard with the date it was published. Seasons that
 * end in the winter are published in January or February of the following year,
 * so that year is rolled back to label the season correctly.
 */
function seasonLabelFromUpdated(updated, fallback) {
  const match = String(updated || "").match(/([A-Z][a-z]+)\s+\d{1,2},\s+(\d{4})/);
  if (!match) return fallback;
  const month = MONTHS.indexOf(match[1]);
  let year = Number(match[2]);
  if (month === 0 || month === 1) year -= 1;
  return String(year);
}

/** "2026-27 Wrestling Standings" -> "2026-27" */
function seasonFromTitle(title, fallback) {
  const match = String(title || "").match(/(\d{4})(?:-(\d{2}))?/);
  if (!match) return fallback;
  return match[2] ? `${match[1]}-${match[2]}` : match[1];
}

function parseRecord(raw) {
  const [wins, losses, ties] = String(raw).split("-").map(Number);
  const record = {};
  if (Number.isFinite(wins)) record.wins = wins;
  if (Number.isFinite(losses)) record.losses = losses;
  if (Number.isFinite(ties)) record.ties = ties;
  return record;
}

/**
 * The conference site publishes one standings table per sport. The responsive
 * markup repeats each record in two adjacent columns, so repeated values are
 * collapsed and the first two remaining records are conference and overall.
 */
function parseMacStandings(html) {
  const title = (html.match(/<title>([^<]*)</) || [])[1] || "";
  const tableStart = html.indexOf("sidearm-standings-table");
  if (tableStart === -1) return { records: new Map(), title };
  const tableEnd = html.indexOf("</table>", tableStart);
  const table = html.slice(tableStart, tableEnd === -1 ? undefined : tableEnd);

  const records = new Map();
  for (const chunk of table.split(/<tr[^>]*>/).slice(1)) {
    const row = chunk.split("</tr>")[0];
    const names = [...row.matchAll(/<a[^>]*>([\s\S]*?)<\/a>/g)]
      .map((match) => stripTags(match[1]).replace(/\|/g, "").trim())
      .filter(Boolean);
    if (!names.length) continue;
    const schoolId = schoolIdFor(names[0]);
    if (!schoolId) continue;

    const found = stripTags(row).match(/\b\d+-\d+(?:-\d+)?\b/g) || [];
    const unique = found.filter((value, index) => index === 0 || value !== found[index - 1]);
    if (!unique.length) continue;

    const conference = parseRecord(unique[0]);
    const overall = parseRecord(unique[1] || unique[0]);
    const record = {
      conferenceWins: conference.wins,
      conferenceLosses: conference.losses,
      wins: overall.wins,
      losses: overall.losses,
    };
    if (conference.ties) record.conferenceTies = conference.ties;
    if (overall.ties) record.ties = overall.ties;
    records.set(schoolId, record);
  }
  return { records, title };
}

async function fetchMacStandings(path) {
  if (!path) return { records: new Map(), title: "" };
  try {
    const html = await getText(`https://getsomemaction.com/standings.aspx?path=${path}`);
    if (!html) return { records: new Map(), title: "" };
    return parseMacStandings(html);
  } catch (error) {
    console.warn(`   ! MAC standings ${path}: ${error.message}`);
    return { records: new Map(), title: "" };
  }
}

/* ------------------------------------------------------------------ rosters */

const ENTITIES = {
  "&nbsp;": " ",
  "&amp;": "&",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&#x27;": "'",
  "&lt;": "<",
  "&gt;": ">",
};

function stripTags(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " | ")
    .replace(/&nbsp;|&amp;|&quot;|&#39;|&apos;|&#x27;|&lt;|&gt;/g, (entity) => ENTITIES[entity])
    .replace(/\s*\|\s*(\|\s*)+/g, " | ")
    .replace(/[ \t]+/g, " ")
    .trim();
}

/** `6' 3''` / `6-3` -> `6-3`, `5'10"` -> `5-10`. */
function normalizeHeight(raw) {
  if (!raw) return undefined;
  const text = String(raw).replace(/[^0-9'-]/g, "").trim();
  const feetInches = text.match(/^(\d)\s*['-]\s*(\d{1,2})/);
  if (feetInches) return `${feetInches[1]}-${feetInches[2]}`;
  return text || undefined;
}

function normalizeWeight(raw) {
  if (!raw) return undefined;
  const match = String(raw).match(/(\d{2,3})/);
  return match ? match[1] : undefined;
}

function imageFromSidearmUrl(encoded) {
  if (!encoded) return undefined;
  try {
    return decodeURIComponent(encoded);
  } catch {
    return undefined;
  }
}

/** Field/value pairs from a tag-stripped next-gen Sidearm roster card. */
function readLabel(text, label) {
  const match = text.match(new RegExp(`${label}\\s*\\|\\s*([^|]+?)\\s*(?=\\||$)`));
  return match ? match[1].trim() : undefined;
}

function parseNextGenRoster(html) {
  const players = [];
  const chunks = html.split('data-test-id="s-person-card-list__root"').slice(1);
  for (const chunk of chunks) {
    // Coach and staff cards share the roster layout. Skip them so a page that
    // has flipped to next season (players not posted yet) adds no staff names.
    if (/\/roster\/(?:coaches|staff)\//.test(chunk)) continue;
    const label = chunk.match(/aria-label="([^"]+?)(?: jersey number \d+)? full bio"/);
    const text = stripTags(chunk);
    const clean = (value) => (value === undefined ? undefined : decodeHtmlEntities(value).trim());
    const name = clean(label?.[1]?.trim() || readLabel(text, "Name"));
    if (!name) continue;

    // Prefer the uncropped school image behind Sidearm's resize proxy.
    const crop = chunk.match(/images\.sidearmdev\.com\/crop\?url=([^&"]+)/);
    const original = chunk.match(/src="(https?:\/\/[^"]+\.(?:jpg|jpeg|png|webp))"/i);
    const imageUrl = imageFromSidearmUrl(crop?.[1]) || original?.[1];

    players.push({
      name,
      number: clean(readLabel(text, "Jersey Number")),
      position: clean(readLabel(text, "Position")),
      year: toClass(clean(readLabel(text, "Academic Year"))),
      height: normalizeHeight(clean(readLabel(text, "Height"))),
      weight: normalizeWeight(clean(readLabel(text, "Weight"))),
      hometown: clean(readLabel(text, "Hometown")),
      previousSchool: clean(readLabel(text, "Last School")),
      imageUrl,
    });
  }
  return players;
}

/** Older Sidearm roster markup still used by some affiliate schools. */
function classValues(chunk, cls) {
  const pattern = new RegExp(`class="[^"]*\\b${cls}\\b[^"]*"[^>]*>\\s*([^<]*)<`, "g");
  return [...chunk.matchAll(pattern)].map((match) => match[1].trim()).filter(Boolean);
}

function parseLegacyRoster(html) {
  const players = [];
  const seen = new Set();
  const linkPattern = /href="\/sports\/[a-z0-9-]+\/roster\/[a-z0-9-]+\/(\d+)"[^>]*?aria-label="([^"]+?) - View Full Bio"/g;

  for (const match of html.matchAll(linkPattern)) {
    const [, id, rawName] = match;
    if (seen.has(id)) continue;
    seen.add(id);

    // Heights, weights, jersey and position sit above the name link for a row;
    // academic year, hometown and last school sit below it.
    const before = html.slice(Math.max(0, match.index - 2400), match.index);
    const after = html.slice(match.index, match.index + 2600);
    const above = (cls) => {
      const values = classValues(before, cls);
      return values.length ? values[values.length - 1] : undefined;
    };
    const below = (cls) => {
      const values = classValues(after, cls);
      return values.length ? values[0] : undefined;
    };

    const positions = classValues(before, "sidearm-roster-player-position-long-short");
    const position = positions.find((value) => value.length <= 4) || positions[positions.length - 1];
    const images = before.match(/(?:data-src|src)="([^"]*\/images\/[^"]+\.(?:jpg|jpeg|png|webp))"/i);

    players.push({
      name: decodeHtmlEntities(rawName.trim()),
      number: above("sidearm-roster-player-jersey-number"),
      position: position ? decodeHtmlEntities(position) : undefined,
      year: toClass(below("sidearm-roster-player-academic-year")),
      height: normalizeHeight(above("sidearm-roster-player-height")),
      weight: normalizeWeight(above("sidearm-roster-player-weight")),
      hometown: below("sidearm-roster-player-hometown")
        ? decodeHtmlEntities(below("sidearm-roster-player-hometown"))
        : undefined,
      previousSchool: decodeHtmlEntities(
        below("sidearm-roster-player-previous-school") || below("sidearm-roster-player-highschool") || "",
      ) || undefined,
      imageUrl: images?.[1],
    });
  }
  return players;
}

function playersFromSidearmRoster(html) {
  return html.includes("s-person-card-list__root")
    ? parseNextGenRoster(html)
    : parseLegacyRoster(html);
}

/**
 * Read a school's Sidearm roster. If the current roster page has no players
 * (sites flip to next season weeks early and show only coaches for a while),
 * fall back to that season's roster archive, for example /roster/2026.
 */
async function fetchRoster(host, sportId, season = "") {
  const sportPath = ROSTER_PATHS[sportId];
  if (!host || !sportPath) return new Map();
  const base = `https://${host}/sports/${sportPath}/roster`;
  const html = await getText(base);
  if (!html) {
    console.warn(`   ! roster ${host} ${sportId}: page could not be read`);
    return new Map();
  }

  let raw = playersFromSidearmRoster(html);
  if (raw.length === 0) {
    const seasonYear = Number(String(season).match(/\b(20\d{2})\b/)?.[1] ?? 0);
    const candidates = seasonYear
      ? [String(seasonYear), String(seasonYear - 1)]
      : [];
    for (const year of candidates) {
      const archived = await getText(`${base}/${year}`);
      if (!archived) continue;
      const players = playersFromSidearmRoster(archived);
      if (players.length > 0) {
        console.warn(
          `   ! roster ${host} ${sportId}: current page has no players; using the ${year} roster`,
        );
        raw = players;
        break;
      }
    }
  }

  const byName = new Map();
  for (const player of raw) {
    const key = normalizeName(player.name);
    if (!key) continue;
    // Legacy markup links headshots with site-relative paths.
    if (player.imageUrl && player.imageUrl.startsWith("/")) {
      player.imageUrl = `https://${host}${player.imageUrl}`;
    }
    byName.set(key, player);
  }
  return byName;
}

/** Exact name first, then a unique last-name match (nicknames, initials). */
function findRosterEntry(roster, name) {
  const key = normalizeName(name);
  if (roster.has(key)) return roster.get(key);

  const lastName = key.split(" ").pop();
  if (!lastName) return undefined;
  const matches = [...roster.values()].filter((entry) => normalizeName(entry.name).split(" ").pop() === lastName);
  if (matches.length === 1) return matches[0];
  return undefined;
}

/* ----------------------------------------------------------- team archives */

/**
 * Sidearm keeps one cumulative stats page per season at
 * /sports/<sport>/stats/<year>, and that page ships the season's numbers as JSON
 * in its __NUXT_DATA__ payload. The rendered tables only carry a sport's first
 * category (football shows passing, baseball shows hitting), so the payload is
 * the one complete source: every player's totals for every category.
 */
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

// How many games a player got into, as opposed to what they did in them. Baseball
// and softball repeat these per category (a pitcher's batting games, her fielding
// games), so the largest is the number of games she actually appeared in.
const BIGGEST_WINS = new Set([
  "gamesPlayed",
  "gamesStarted",
  "gamesPlayedAndStarted",
  "appearances",
  "minutesPlayed",
  "setsPlayed",
]);

// A zero in a counting stat is worth showing ("0 home runs"); a zero in a rate
// is not (a hitter does not have a 0.00 ERA). Everything else that is zero is
// dropped so a career view stays readable.
const KEEP_ZERO = new Set([
  "gamesPlayed",
  "gamesStarted",
  "appearances",
  "atBats",
  "totalPlateAppearances",
  "setsPlayed",
  "points",
  "goals",
  "assists",
  "hits",
  "homeRuns",
  "runsBattedIn",
  "stolenBases",
  "kills",
  "receptions",
  "digs",
  "totalTackles",
]);

// Columns some school templates publish that describe the page rather than the
// player (lacrosse ships "count" and elapsed "seconds").
const IGNORED_ARCHIVE_FIELDS = new Set(["count", "matches", "seconds", "totalTimeInSeconds"]);

function parseNuxtPayload(html) {
  const match = String(html || "").match(/id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!match) return null;
  try {
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}

/** Nuxt serializes state as a flat array in which integers index other entries. */
function resolvePayload(array, value, depth = 0) {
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

/** "Gleason, Tucker" -> "Gleason Tucker" -> normalized "gleason tucker". */
function personKey(raw) {
  let name = String(raw || "").trim();
  if (name.includes(",")) {
    const [last, first] = name.split(",");
    name = `${first.trim()} ${last.trim()}`;
  }
  return normalizeName(name);
}

function archiveNumber(raw, key) {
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

/**
 * Every player's totals for one archived season, keyed by normalized name.
 * Football publishes one category per position group with generic column names
 * (attempts, yards, average), so those categories always prefix their fields;
 * the other sports only prefix where two categories share a column name.
 */
function parseSidearmSeason(html, sportId) {
  const array = parseNuxtPayload(html);
  if (!array) return new Map();
  const holder = array.find(
    (entry) => entry && typeof entry === "object" && !Array.isArray(entry) && "overallIndividualStats" in entry
  );
  if (!holder) return new Map();
  const overall = resolvePayload(array, holder.overallIndividualStats);
  if (!overall || typeof overall !== "object") return new Map();

  // A sport is published as one player list, or as one list per category
  // (football). Each list also appears a second time for conference games only.
  const rows = [];
  const collect = (value, category) => {
    if (Array.isArray(value)) {
      for (const row of value) {
        if (!row || typeof row !== "object" || row.isAFooterStat) continue;
        const name = String(row.playerName || "").trim();
        if (!name || AGGREGATE_ROWS.has(name.toLowerCase())) continue;
        rows.push({ name, number: rosterField(row.playerUniform), category, leaves: flattenStatRow(row) });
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

  // A column name that appears in more than one nested group needs its group in
  // the key, otherwise two different numbers land under the same label.
  const groupsByLeaf = new Map();
  for (const row of rows) {
    for (const { leaf, group } of row.leaves) {
      if (!group) continue;
      if (!groupsByLeaf.has(leaf)) groupsByLeaf.set(leaf, new Set());
      groupsByLeaf.get(leaf).add(group);
    }
  }
  // Only football reuses generic column names (attempts, yards, average) across
  // its categories; everywhere else the field names already say what they are.
  const prefixCategory = sportId === "football";
  const keyFor = (leaf, group, category) => {
    if (group) {
      if ((groupsByLeaf.get(leaf)?.size || 0) <= 1) return leaf;
      return group + leaf.charAt(0).toUpperCase() + leaf.slice(1);
    }
    if (!prefixCategory || !category || SHARED_STAT_FIELDS.has(leaf)) return leaf;
    return category + leaf.charAt(0).toUpperCase() + leaf.slice(1);
  };

  const byPlayer = new Map();
  for (const row of rows) {
    const key = personKey(row.name);
    if (!key) continue;
    const player = byPlayer.get(key) || { name: row.name, number: row.number, stats: {} };
    if (!player.number && row.number) player.number = row.number;
    for (const { leaf, group, value } of row.leaves) {
      // The payload repeats grouped stats as flattened copies (attackStatsKills
      // next to attackStats.kills); the grouped form is the one to keep.
      if (IGNORED_ARCHIVE_FIELDS.has(leaf) || /^[a-z0-9]+Stats[A-Z]/.test(leaf)) continue;
      const statKey = keyFor(leaf, group, row.category);
      const number = archiveNumber(value, statKey);
      if (number === undefined) continue;
      if (number === 0 && !KEEP_ZERO.has(statKey)) continue;
      // Baseball and softball repeat every column in each category, so a pitcher's
      // empty batting line can arrive after the real one. Keep the number that
      // was actually played.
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

async function fetchSidearmSeason(host, sportId, year) {
  const sportPath = ROSTER_PATHS[sportId];
  if (!host || !sportPath) return null;
  try {
    const html = await getText(`https://${host}/sports/${sportPath}/stats/${year}`);
    if (!html) return null;
    // Older pages are plain markup rather than a Nuxt payload.
    if (!html.includes("overallIndividualStats")) return null;
    await sleep(ARCHIVE_GAP_MS);
    return parseSidearmSeason(html, sportId);
  } catch (error) {
    console.warn(`   ! archive ${host} ${sportId} ${year}: ${error.message}`);
    return null;
  }
}

function rosterField(value) {
  if (value === undefined || value === null) return undefined;
  const text = String(value).trim();
  return text ? text : undefined;
}

/** Same rule as the roster: exact name, then a unique last name. */
function matchArchiveEntry(archive, name) {
  if (!archive || archive.size === 0) return undefined;
  const key = personKey(name);
  if (archive.has(key)) return archive.get(key);
  const lastName = key.split(" ").pop();
  if (!lastName) return undefined;
  const matches = [...archive.entries()].filter(([candidate]) => candidate.split(" ").pop() === lastName);
  if (matches.length === 1) return matches[0][1];
  return undefined;
}

function pickRosterFields(entry) {
  if (!entry) return {};
  const fields = {
    number: rosterField(entry.number),
    position: rosterField(entry.position),
    year: entry.year,
    height: rosterField(entry.height),
    weight: rosterField(entry.weight),
    hometown: rosterField(entry.hometown),
    previousSchool: rosterField(entry.previousSchool),
    imageUrl: rosterField(entry.imageUrl),
  };
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));
}

/* --------------------------------------------------------------------- main */

/** Write a file through a temp copy in the same folder so a crash cannot leave half a file. */
async function writeFileAtomic(target, content) {
  const temp = `${target}.tmp-${process.pid}`;
  try {
    await writeFile(temp, content);
    await rename(temp, target);
  } catch (error) {
    await unlink(temp).catch(() => {});
    throw error;
  }
}

/** Read an existing generated file for the before/after comparison; null when absent. */
async function readExistingGenerated(file, parser) {
  try {
    return parser(await readFile(file, "utf8"));
  } catch {
    return null;
  }
}

async function main() {
  const teamStats = [];
  const players = [];
  const updated = new Date().toISOString();

  for (const sport of SPORTS) {
    console.log(`\n== ${sport.sportId} (${sport.api})`);

    // Conference records come from the MAC's own standings page, which covers
    // every sport the conference sponsors. ncaa.com only publishes standings for
    // football and basketball, so it is used as the fallback.
    const mac = await fetchMacStandings(sport.macPath);
    let records = mac.records;
    let ncaaRecords = new Map();
    if (records.size === 0) {
      try {
        records = await fetchStandings(sport.api);
      } catch (error) {
        console.warn(`   ! standings ${sport.api}: ${error.message}`);
        records = new Map();
      }
    } else if (sport.sportId === "football") {
      // ncaa.com also carries season points for and against.
      try {
        ncaaRecords = await fetchStandings(sport.api);
      } catch {
        ncaaRecords = new Map();
      }
    }
    console.log(`   standings rows for MAC schools: ${records.size}`);

    // Football and basketball pin their stat ids; the other sports are resolved
    // by name from ncaa.com's own category list.
    const categories = await fetchCategories(sport.api);
    const teamCategories = resolveCategories(sport.teamStats, categories.team);
    const playerCategories = resolveCategories(sport.players, categories.individual);

    // team stats, one leaderboard per category
    const bySchool = new Map();
    for (const category of teamCategories) {
      let rows = [];
      try {
        rows = await fetchEveryPage(`/stats/${sport.api}/current/team/${category.id}`, 12);
      } catch (error) {
        console.warn(`   ! team ${category.key}: ${error.message}`);
        continue;
      }
      let matched = 0;
      for (const row of rows) {
        const schoolId = schoolIdFor(row.Team || row.School);
        if (!schoolId || !schoolPlaysSport(schoolId, sport.sportId)) continue;
        let value = headlineValue(row);
        if (value === undefined) continue;
        if (category.scale && Math.abs(value) <= 1) value = Number((value * category.scale).toFixed(1));
        matched += 1;
        if (!bySchool.has(schoolId)) bySchool.set(schoolId, {});
        bySchool.get(schoolId)[category.key] = value;
      }
      console.log(`   team ${category.key.padEnd(28)} rows=${String(rows.length).padStart(4)} MAC=${matched}`);
    }

    for (const school of SCHOOLS) {
      if (!schoolPlaysSport(school.id, sport.sportId)) continue;
      const stats = {
        ...(ncaaRecords.get(school.id) || {}),
        ...(records.get(school.id) || {}),
        ...(bySchool.get(school.id) || {}),
      };
      const wins = stats.wins;
      const losses = stats.losses;
      const ties = stats.ties || 0;
      if (wins !== undefined && losses !== undefined && wins + losses + ties > 0) {
        // Ties count as half a win, the way every NCAA sport scores them.
        stats.winPercentage = Number(
          (((wins + ties / 2) / (wins + losses + ties)) * 100).toFixed(1)
        );
      }
      const numericKeys = Object.keys(stats).filter((key) => Number.isFinite(stats[key]));
      if (numericKeys.length === 0) continue;
      teamStats.push({
        id: `${school.id}-${sport.sportId}-${sport.season}`,
        schoolId: school.id,
        sportId: sport.sportId,
        season: sport.season,
        stats,
        lastUpdated: updated,
      });
    }

    // players, from the current individual leaderboards
    const playerMap = new Map(); // `${schoolId}:${name}` -> player
    for (const category of playerCategories) {
      let rows = [];
      try {
        rows = await fetchEveryPage(`/stats/${sport.api}/current/individual/${category.id}`, 12);
      } catch (error) {
        console.warn(`   ! players ${category.key}: ${error.message}`);
        continue;
      }
      let matched = 0;
      for (const row of rows) {
        const schoolId = schoolIdFor(row.Team);
        if (!schoolId || !row.Name || !schoolPlaysSport(schoolId, sport.sportId)) continue;
        let value = headlineValue(row);
        if (value === undefined) continue;
        if (category.scale && Math.abs(value) <= 1) value = Number((value * category.scale).toFixed(1));
        matched += 1;
        const playerName = decodeHtmlEntities(row.Name).trim();
        const key = `${schoolId}:${normalizeName(playerName)}`;
        const player =
          playerMap.get(key) ||
          {
            id: `${schoolId}-${sport.sportId}-${normalizeName(playerName).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`,
            schoolId,
            sportId: sport.sportId,
            name: playerName,
            position: row.Position || undefined,
            year: toClass(row.Cl),
            height: row.Height || undefined,
            stats: {},
          };
        if (!player.position && row.Position) player.position = row.Position;
        if (!player.year && toClass(row.Cl)) player.year = toClass(row.Cl);
        if (!player.height && row.Height) player.height = row.Height;
        player.stats[category.key] = value;
        playerMap.set(key, player);
      }
      console.log(`   players ${category.key.padEnd(25)} rows=${String(rows.length).padStart(4)} MAC=${matched}`);
    }

    // career numbers: the same leaderboards for earlier seasons
    const seasonHistory = new Map(); // `${schoolId}:${name}` -> { season: {key: value} }
    const labelByPastSeason = new Map();
    const usedSeasonLabels = new Set([sport.season]);
    for (const pastSeason of sport.pastSeasons || []) {
      for (const category of playerCategories) {
        let list;
        try {
          // Earlier seasons are only used for the players we already track, so read
          // deeper into each national list to find them.
          list = await fetchStatList(`/stats/${sport.api}/${pastSeason}/individual/${category.id}`, 12);
        } catch (error) {
          console.warn(`   ! ${pastSeason} ${category.key}: ${error.message}`);
          continue;
        }

        // Archived years are not available for every season. When a year resolves
        // to the page already loaded, skip it instead of filing the same numbers
        // under a second season.
        const label = sport.calendarSeasons
          ? seasonLabelFromUpdated(list.updated, pastSeason)
          : pastSeason;
        if (!labelByPastSeason.has(pastSeason)) {
          if (usedSeasonLabels.has(label)) {
            labelByPastSeason.set(pastSeason, null);
            continue;
          }
          labelByPastSeason.set(pastSeason, label);
          usedSeasonLabels.add(label);
        } else if (labelByPastSeason.get(pastSeason) !== label) {
          continue;
        }

        let matched = 0;
        for (const row of list.rows) {
          const schoolId = schoolIdFor(row.Team);
          if (!schoolId || !row.Name || !schoolPlaysSport(schoolId, sport.sportId)) continue;
          const key = `${schoolId}:${row.Name}`;
          if (!playerMap.has(key)) continue; // only current players get a career view
          let value = headlineValue(row);
          if (value === undefined) continue;
          if (category.scale && Math.abs(value) <= 1) value = Number((value * category.scale).toFixed(1));
          matched += 1;
          if (!seasonHistory.has(key)) seasonHistory.set(key, {});
          const seasons = seasonHistory.get(key);
          if (!seasons[label]) seasons[label] = {};
          seasons[label][category.key] = value;
        }
        console.log(`   ${label.padEnd(8)} ${category.key.padEnd(25)} rows=${String(list.rows.length).padStart(4)} MAC=${matched}`);
      }
    }

    // Season archives, for the career view: the school publishes a cumulative
    // stats page for every season, so a player gets a line for each year they
    // were there instead of only the years they made a national leaderboard.
    const archive = new Map(); // schoolId -> Map(personKey -> { label: stats })
    let archivedSeasons = 0;
    for (const entry of sport.archive || []) {
      for (const school of SCHOOLS) {
        if (!schoolPlaysSport(school.id, sport.sportId)) continue;
        const tracked = [...playerMap.values()].filter((player) => player.schoolId === school.id);
        if (tracked.length === 0) continue;
        const season = await fetchSidearmSeason(school.roster, sport.sportId, entry.year);
        if (!season || season.size === 0) {
          console.warn(`   ! archive ${school.id} ${entry.year}: nothing published`);
          continue;
        }
        if (!archive.has(school.id)) archive.set(school.id, new Map());
        const byPlayer = archive.get(school.id);
        for (const [key, player] of season) {
          const seasons = byPlayer.get(key) || {};
          seasons[entry.label] = player.stats;
          byPlayer.set(key, seasons);
          archivedSeasons += 1;
        }
      }
    }
    console.log(`   archive player-seasons: ${archivedSeasons}`);

    // rosters, for the fields the NCAA feeds do not publish
    const rosters = new Map();
    for (const school of SCHOOLS) {
      if (!schoolPlaysSport(school.id, sport.sportId)) continue;
      try {
        rosters.set(school.id, await fetchRoster(school.roster, sport.sportId, sport.season));
      } catch (error) {
        console.warn(`   ! roster ${school.id}: ${error.message}`);
        rosters.set(school.id, new Map());
      }
    }

    let archiveHits = 0;
    for (const player of playerMap.values()) {
      const roster = rosters.get(player.schoolId) || new Map();
      Object.assign(player, pickRosterFields(findRosterEntry(roster, player.name)));

      const history = seasonHistory.get(`${player.schoolId}:${normalizeName(player.name)}`) || {};
      const archived = matchArchiveEntry(archive.get(player.schoolId) || new Map(), player.name);
      if (archived) {
        for (const [label, stats] of Object.entries(archived)) {
          history[label] = { ...(history[label] || {}), ...stats };
          archiveHits += 1;
        }
      }
      const seasonStats = [{ season: sport.season, stats: { ...player.stats } }];
      for (const season of Object.keys(history).sort().reverse()) {
        seasonStats.push({ season, stats: history[season] });
      }
      player.seasonStats = seasonStats;
    }

    let rosterHits = 0;
    for (const player of playerMap.values()) {
      if (player.number || player.height || player.imageUrl) rosterHits += 1;
    }
    // Roster-only players: a school's Sidearm roster lists every athlete, but
    // only national leaders appear in the NCAA feeds. Add everyone on the roster
    // so the team page is complete; they simply carry no stat line yet.
    const knownNames = new Set(
      [...playerMap.values()].map((p) => `${p.schoolId}|${normalizeName(p.name)}`)
    );
    for (const school of SCHOOLS) {
      if (!schoolPlaysSport(school.id, sport.sportId)) continue;
      const roster = rosters.get(school.id) || new Map();
      for (const entry of roster.values()) {
        const key = `${school.id}|${normalizeName(entry.name)}`;
        if (knownNames.has(key)) continue;
        knownNames.add(key);
        const rosterFields = pickRosterFields(entry);
        const player = {
          id: `${school.id}-${sport.sportId}-${normalizeName(entry.name)
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "")}`,
          schoolId: school.id,
          sportId: sport.sportId,
          name: entry.name,
          position: entry.position,
          year: entry.year,
          height: entry.height,
          weight: entry.weight,
          hometown: entry.hometown,
          previousSchool: entry.previousSchool,
          imageUrl: entry.imageUrl,
          number: entry.number,
          stats: {},
          seasonStats: [{ season: sport.season, stats: {} }],
        };
        Object.assign(player, rosterFields);
        playerMap.set(`${school.id}:${normalizeName(entry.name)}`, player);
      }
    }

    console.log(`   roster details for ${playerMap.size} players`);
    console.log(`   archived seasons attached: ${archiveHits}`);

    players.push(...playerMap.values());
  }

  // Sports ncaa.com has no stats feed for still publish a MAC standings table,
  // so they get a conference record block rather than being left out.
  for (const sport of STANDINGS_ONLY_SPORTS) {
    console.log(`\n== ${sport.sportId} (MAC standings)`);
    const mac = await fetchMacStandings(sport.path);
    const season = seasonFromTitle(mac.title, "2026");
    console.log(`   standings rows for MAC schools: ${mac.records.size} (season ${season})`);
    for (const school of SCHOOLS) {
      if (!schoolPlaysSport(school.id, sport.sportId)) continue;
      const record = mac.records.get(school.id);
      if (!record) continue;
      const stats = { ...record };
      const wins = stats.wins || 0;
      const losses = stats.losses || 0;
      const ties = stats.ties || 0;
      if (wins + losses + ties > 0) {
        stats.winPercentage = Number((((wins + ties / 2) / (wins + losses + ties)) * 100).toFixed(1));
      }
      teamStats.push({
        id: `${school.id}-${sport.sportId}-${season}`,
        schoolId: school.id,
        sportId: sport.sportId,
        season,
        stats,
        lastUpdated: updated,
      });
    }

    // Rosters for sports with no NCAA stat feed: every player comes from the
    // school's own roster page.
    const rosters = new Map();
    for (const school of SCHOOLS) {
      if (!schoolPlaysSport(school.id, sport.sportId)) continue;
      try {
        rosters.set(school.id, await fetchRoster(school.roster, sport.sportId, season));
      } catch (error) {
        console.warn(`   ! roster ${school.id}: ${error.message}`);
        rosters.set(school.id, new Map());
      }
    }
    for (const school of SCHOOLS) {
      if (!schoolPlaysSport(school.id, sport.sportId)) continue;
      const roster = rosters.get(school.id) || new Map();
      for (const entry of roster.values()) {
        const rosterFields = pickRosterFields(entry);
        const player = {
          id: `${school.id}-${sport.sportId}-${normalizeName(entry.name)
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "")}`,
          schoolId: school.id,
          sportId: sport.sportId,
          name: entry.name,
          position: entry.position,
          year: entry.year,
          height: entry.height,
          weight: entry.weight,
          hometown: entry.hometown,
          previousSchool: entry.previousSchool,
          imageUrl: entry.imageUrl,
          number: entry.number,
          stats: {},
          seasonStats: [{ season, stats: {} }],
        };
        Object.assign(player, rosterFields);
        players.push(player);
      }
    }
  }

  teamStats.sort((a, b) => a.schoolId.localeCompare(b.schoolId) || a.sportId.localeCompare(b.sportId));
  players.sort((a, b) => a.schoolId.localeCompare(b.schoolId) || a.name.localeCompare(b.name));

  const header = (what) =>
    `// @ts-nocheck\n` +
    `// AUTO-GENERATED by scripts/fetch-mac-stats.mjs - do not edit by hand.\n` +
    `// Sources: ncaa.com via https://ncaa-api.henrygd.me (MIT) and each school's Sidearm roster.\n` +
    `// ${what}\n` +
    `// Regenerate with: npm run fetch:stats\n\n`;

  const teamStatsContent =
    header(`${teamStats.length} team stat blocks, generated ${updated}.`) +
      `import { TeamStat } from "@shared/schema";\n\n` +
      `export const macTeamStats: TeamStat[] = ${JSON.stringify(teamStats, null, 2)};\n`;
  const playersContent =
    header(`${players.length} players from season leaderboards, generated ${updated}.`) +
      `import { Player } from "@shared/schema";\n\n` +
      `export const macPlayers = ${JSON.stringify(players, null, 2)} as unknown as Player[];\n`;

  // Check the new data before it can replace the verified files. A partial run
  // (a feed or roster site down) must not overwrite good statistics.
  const previous = {
    teamStats: await readExistingGenerated(OUT_TEAM_STATS, parseTeamStatsFile),
    players: await readExistingGenerated(OUT_PLAYERS, parsePlayersFile),
  };
  const validation = validateGeneratedData({ teamStats, players, previous });
  for (const warning of validation.warnings) console.warn(`   ! ${warning}`);
  if (!validation.ok) {
    console.error(
      `\nGenerated data failed validation (${validation.errors.length} error(s)). Existing files were NOT changed.`,
    );
    for (const error of validation.errors) console.error(`  - ${error}`);
    throw new Error("Generated data failed validation; existing statistics were kept.");
  }
  console.log(
    `\nValidation passed: ${teamStats.length} team stat blocks (was ${previous.teamStats?.length ?? "none"}), ` +
      `${players.length} players (was ${previous.players?.length ?? "none"}).`,
  );

  await writeFileAtomic(OUT_TEAM_STATS, teamStatsContent);
  await writeFileAtomic(OUT_PLAYERS, playersContent);

  console.log(`\nWrote ${teamStats.length} team stat blocks and ${players.length} players.`);
  console.log(`  ${OUT_TEAM_STATS}`);
  console.log(`  ${OUT_PLAYERS}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
