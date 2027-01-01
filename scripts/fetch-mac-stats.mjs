#!/usr/bin/env node
/**
 * Regenerates client/src/data/macTeamStats.ts and server/data/macPlayers.ts.
 *
 *   npm run fetch:stats
 *
 * Sources
 *   - Each school's own Sidearm cumulative statistics pages
 *     (/sports/<sport>/stats/<year>) are the primary source for individual
 *     player statistics. They cover the current season (when published) and
 *     earlier seasons for the whole roster, not only the league leaders. Rows
 *     are tied to roster athletes by Sidearm roster bio id first, then by an
 *     exact full name or a unique jersey number plus last name. Newer Sidearm
 *     pages ship a Nuxt data payload; older Sidearm sites (Western Michigan,
 *     Sacramento State) publish the same cumulative tables as HTML, so both
 *     templates are parsed. Sidearm numbers its pages by the season start
 *     year: 2026-27 basketball is /stats/2026 and 2025-26 is /stats/2025.
 *   - Each school's Sidearm roster page: where jersey numbers, heights, weights,
 *     academic year, hometown, last school, headshots and roster bio ids come
 *     from.
 *   - NCAA (https://ncaa-api.henrygd.me, MIT): conference standings, team stat
 *     leaderboards, and current-season individual leaderboards. The current
 *     leaderboards fill per-game averages and any key a school page does not
 *     publish. Earlier NCAA individual leaderboards are no longer the career
 *     source.
 *   - getsomemaction.com: the conference's own standings page for every sport it
 *     sponsors, which is where win-loss records come from for the sports ncaa.com
 *     does not publish standings for (baseball, softball, soccer, volleyball,
 *     field hockey, lacrosse, wrestling, gymnastics, tennis, swimming).
 *
 * Every current player gets a line for each season the school published. Nothing
 * is estimated: a missing value stays absent, a real 0 from the source is kept,
 * and a failed page keeps the previously verified numbers.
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
import {
  carryForwardVerifiedPlayers,
  cloneVerifiedPlayer,
} from "./lib/playerHistory.mjs";
import {
  decodeHtmlEntities,
  normalizeName,
  playersFromSidearmRoster,
  stripTags,
  toClass,
} from "./lib/rosterParsing.mjs";
import {
  createRosterIndex,
  matchStatsEntry,
  parseSidearmSeason as parseSidearmStatsPage,
  preserveSeasonStats,
  sidearmSeasonsForSport,
} from "./lib/sidearmStatsParsing.mjs";
import { buildStatsCoverage, formatStatsCoverageMarkdown } from "./lib/statsCoverage.mjs";
import { isMacMemberForSport } from "./lib/macSportMembership.mjs";
import { parseTennisSeason } from "./lib/tennisStatsParsing.mjs";
import { importSupplementalSports } from "./lib/supplementalStats.mjs";
import {
  currentSeasonLabels,
  getSportSeason,
  recentSeasonLabels,
  resolveReferenceDate,
  seasonYearRange,
} from "./lib/seasonCalendar.mjs";
import { createRunMetrics } from "./lib/dataMonitoring.mjs";
import {
  parseWrestlingPdf,
  wrestlingSeasonFromFileName,
} from "./lib/wrestlingStatsParsing.mjs";

const REFERENCE_DATE = resolveReferenceDate(process.env.SPORTS_REFERENCE_DATE);
const SCHEDULED_REFRESH = process.env.SCHEDULED_REFRESH === "1";
const DUE_FILTER = process.env.REFRESH_DUE
  ? new Set(process.env.REFRESH_DUE.split(",").map((part) => part.trim()).filter(Boolean))
  : null;
const BASE = "https://ncaa-api.henrygd.me";
const REQUEST_GAP_MS = 240;
const ROSTER_GAP_MS = 350;
const ARCHIVE_GAP_MS = 300;
const OUT_TEAM_STATS = path.resolve("client/src/data/macTeamStats.ts");
// The server reads players from server/data/macPlayers.ts (server/routes.ts).
const OUT_PLAYERS = path.resolve("server/data/macPlayers.ts");
const OUT_COVERAGE = path.resolve("docs/stats-coverage.md");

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
    sports: ["football", "rowing"],
  },
  // Affiliate members. Each entry lists only the sports the school currently
  // competes in as a MAC affiliate (future sports are added when active).
  {
    id: "appstate",
    names: ["app state", "appalachian st", "appalachian state"],
    roster: "appstatesports.com",
    sports: ["fhockey"],
  },
  {
    id: "bellarmine",
    names: ["bellarmine"],
    roster: "athletics.bellarmine.edu",
    sports: ["fhockey"],
  },
  {
    id: "jmu",
    names: ["james madison", "jmu"],
    roster: "jmusports.com",
    sports: ["fhockey"],
  },
  {
    id: "longwood",
    names: ["longwood"],
    roster: "longwoodlancers.com",
    sports: ["fhockey"],
  },
  {
    id: "delaware",
    names: ["delaware"],
    roster: "bluehens.com",
    sports: ["rowing", "fhockey"],
  },
  {
    id: "highpoint",
    names: ["high point", "high point university"],
    roster: "highpointpanthers.com",
    sports: ["rowing"],
  },
  {
    id: "temple",
    names: ["temple"],
    roster: "owlsports.com",
    sports: ["rowing"],
  },
  {
    id: "bloomsburg",
    names: ["bloomsburg"],
    roster: "bloomsburgathletics.com",
    sports: ["wrestling"],
  },
  {
    id: "clarion",
    names: ["clarion"],
    roster: "clariongoldeneagles.com",
    sports: ["wrestling"],
  },
  {
    id: "edinboro",
    names: ["edinboro"],
    roster: "gofightingscots.com",
    sports: ["wrestling"],
  },
  {
    id: "georgemason",
    names: ["george mason"],
    roster: "gomason.com",
    sports: ["wrestling"],
  },
  {
    id: "lockhaven",
    names: ["lock haven"],
    roster: "lockhavenathletics.com",
    sports: ["wrestling"],
  },
  {
    id: "rider",
    names: ["rider"],
    roster: "gobroncs.com",
    sports: ["wrestling"],
  },
  {
    id: "siuedwardsville",
    names: ["siue", "siu edwardsville", "siu-edwardsville"],
    roster: "siuecougars.com",
    sports: ["wrestling"],
  },
  {
    id: "detroitmercy",
    names: ["detroit mercy", "detroit", "university of detroit mercy"],
    roster: "detroittitans.com",
    sports: ["wlax"],
  },
  {
    id: "robertmorris",
    names: ["robert morris", "rmu"],
    roster: "rmucolonials.com",
    sports: ["wlax"],
  },
  {
    id: "youngstownstate",
    names: ["youngstown st", "youngstown state"],
    roster: "ysusports.com",
    sports: ["wlax"],
  },
  {
    id: "drake",
    names: ["drake"],
    roster: "godrakebulldogs.com",
    sports: ["mten"],
  },
  {
    id: "omaha",
    names: ["omaha", "nebraska omaha"],
    roster: "omahamavs.com",
    sports: ["mten"],
  },
  {
    id: "uic",
    names: ["uic", "illinois chicago"],
    roster: "uicflames.com",
    sports: ["mten"],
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
  gym: "womens-gymnastics",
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
  rowing: "womens-rowing",
};

// Some schools use short Sidearm sport paths. Ohio's long basketball,
// volleyball, field hockey and swimming paths do not resolve; its short slugs do.
const SPORT_PATH_OVERRIDES = {
  "ohiobobcats.com": {
    mbball: "mbball",
    wbball: "wbball",
    wvball: "wvball",
    fhockey: "fhockey",
    wswim: "wswim",
    mgolf: "mgolf",
    wgolf: "wgolf",
    rowing: "rowing",
  },
};

// Miami's swimming-and-diving roster page lists the men's and women's teams in
// one table, so it cannot be imported as the women's roster.
const SKIP_ROSTER_SPORTS = new Set(["miamioh|wswim"]);

function sportPathFor(host, sportId) {
  return SPORT_PATH_OVERRIDES[host]?.[sportId] || ROSTER_PATHS[sportId];
}

function shouldSkipRoster(schoolId, sportId) {
  return SKIP_ROSTER_SPORTS.has(`${schoolId}|${sportId}`);
}

// Sports the conference sponsors that ncaa.com has no team/individual stats feed
// for. The MAC standings page still ranks them, so they get a record block.
// Wrestling and tennis also have school-published individual stats importers;
// gymnastics and swimming/diving have no cumulative school stats feed.
const STANDINGS_ONLY_SPORTS = [
  { sportId: "wrestling", path: "wrestling", season: "2026-27", importer: "wrestling" },
  { sportId: "gym", path: "gym", season: "2027", importer: null },
  {
    sportId: "mten",
    path: "mten",
    season: "2026-27",
    standingsSeason: "2026",
    importer: "tennis",
  },
  {
    sportId: "wten",
    path: "wten",
    season: "2026-27",
    standingsSeason: "2026",
    importer: "tennis",
  },
  { sportId: "wswim", path: "wswim", season: "2026-27", importer: null },
];

// Tennis cumulative pages are addressed by season label, including the current
// season, not by the season start year. Older seasons fill the career view.
// Seasons are derived from the reference date so rollover needs no code edits.
for (const entry of STANDINGS_ONLY_SPORTS) {
  entry.season = getSportSeason(entry.sportId, REFERENCE_DATE).label;
  if (entry.sportId === "mten" || entry.sportId === "wten") {
    const range = seasonYearRange(entry.sportId, entry.season);
    entry.standingsSeason = String(range?.startYear ?? new Date().getFullYear());
  }
}
const TENNIS_ARCHIVE_SEASONS = recentSeasonLabels("mten", REFERENCE_DATE, 4);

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
    // Basketball pages use the season start year: /stats/2025 is 2025-26.
    archive: [
      { year: "2025", label: "2025-26" },
      { year: "2024", label: "2024-25" },
      { year: "2023", label: "2023-24" },
      { year: "2022", label: "2022-23" },
      { year: "2021", label: "2021-22" },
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
    // Basketball pages use the season start year: /stats/2025 is 2025-26.
    archive: [
      { year: "2025", label: "2025-26" },
      { year: "2024", label: "2024-25" },
      { year: "2023", label: "2023-24" },
      { year: "2022", label: "2022-23" },
      { year: "2021", label: "2021-22" },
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

// Derive every sport's current season and archive pages from the calendar.
// The literal season/archive values above are only historical examples; these
// assignments replace them so 2027-28, 2028-29 and later years work unchanged.
for (const sport of SPORTS) {
  const current = getSportSeason(sport.sportId, REFERENCE_DATE);
  sport.season = current.label;
  const labels = recentSeasonLabels(sport.sportId, REFERENCE_DATE, 6);
  const archives = labels.slice(1).map((label) => {
    const range = seasonYearRange(sport.sportId, label);
    const year = label.includes("-") ? String(range?.startYear ?? label.slice(0, 4)) : label;
    return { year, label };
  });
  sport.archive = archives;
  sport.pastSeasons = archives.slice(0, 3).map((entry) => entry.year);
}

const ACTIVE_SPORTS = DUE_FILTER ? SPORTS.filter((sport) => DUE_FILTER.has(sport.sportId)) : SPORTS;
const ACTIVE_STANDINGS_ONLY_SPORTS = DUE_FILTER
  ? STANDINGS_ONLY_SPORTS.filter((sport) => DUE_FILTER.has(sport.sportId))
  : STANDINGS_ONLY_SPORTS;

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

async function getText(url, attempts = 3) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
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

const NAME_TO_SCHOOL = new Map();
for (const school of SCHOOLS) {
  for (const alias of school.names) NAME_TO_SCHOOL.set(normalizeName(alias), school.id);
}

function schoolIdFor(rawName) {
  return NAME_TO_SCHOOL.get(normalizeName(rawName)) || null;
}

/** Affiliate members only compete in their own sports; full members only in
 * the MAC sports their school sponsors. Akron does not play MAC women's tennis
 * and Eastern Michigan does not play MAC wrestling, so old roster pages for
 * those sports cannot enter the data. */
function schoolPlaysSport(schoolId, sportId) {
  const school = SCHOOLS.find((entry) => entry.id === schoolId);
  if (!school) return false;
  if (school.sports) return school.sports.includes(sportId) && isMacMemberForSport(schoolId, sportId, REFERENCE_DATE);
  return isMacMemberForSport(schoolId, sportId, REFERENCE_DATE);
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

/**
 * Read a school's Sidearm roster. If the current roster page has no players
 * (sites flip to next season weeks early and show only coaches for a while),
 * fall back to that season's roster archive, for example /roster/2026.
 */
async function fetchRoster(host, sportId, season = "") {
  const sportPath = sportPathFor(host, sportId);
  if (!host || !sportPath) return new Map();
  const base = `https://${host}/sports/${sportPath}/roster`;
  const seasonText = String(season || "");
  const seasonYear = Number(seasonText.match(/\b(20\d{2})\b/)?.[1] ?? 0);

  const readPlayers = async (url, label) => {
    try {
      const html = await getText(url);
      if (!html) return [];
      return playersFromSidearmRoster(html);
    } catch (error) {
      console.warn(`   ! roster ${host} ${sportId} (${label}): ${error.message}`);
      return [];
    }
  };

  let raw = [];
  if (/^\d{4}$/.test(seasonText)) {
    // Calendar-year sports: the stats season roster is the right athlete list.
    // Spring sports such as baseball and lacrosse already show next season on
    // the default roster page while their latest stats are for this year.
    raw = await readPlayers(`${base}/${seasonText}`, `season ${seasonText}`);
    if (raw.length === 0) raw = await readPlayers(base, "current page");
  } else {
    // Basketball and other split-year seasons: the default page is the
    // current roster, for example the 2026-27 team.
    raw = await readPlayers(base, "current page");
  }

  if (raw.length === 0 && seasonYear) {
    const candidates = [String(seasonYear), String(seasonYear - 1)].filter(
      (year) => year !== seasonText,
    );
    for (const year of candidates) {
      const players = await readPlayers(`${base}/${year}`, `archive ${year}`);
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

async function fetchSidearmSeason(host, sportId, year) {
  const sportPath = sportPathFor(host, sportId);
  if (!host || !sportPath) return null;
  try {
    const html = await getText(`https://${host}/sports/${sportPath}/stats/${year}`, 1);
    if (!html) return null;
    // parseSidearmStatsPage reads both the newer Nuxt payload and the older
    // Sidearm HTML tables. PDF-only or empty pages return an empty map.
    const entries = parseSidearmStatsPage(html, sportId);
    return entries.size > 0 ? entries : null;
  } catch (error) {
    console.warn(`   ! archive ${host} ${sportId} ${year}: ${error.message}`);
    return null;
  }
}

/* ------------------------------------------------ JSON/document helpers */

/** Fetch a binary document. Returns null when the response is not a PDF. */
async function getBuffer(url, attempts = 2) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122 Safari/537.36",
          Accept: "application/pdf,*/*",
        },
      });
      if (res.ok) {
        const buffer = Buffer.from(await res.arrayBuffer());
        await sleep(ROSTER_GAP_MS);
        if (buffer.subarray(0, 5).toString() === "%PDF-") return buffer;
        console.warn(`   ! document is not a PDF: ${url}`);
        return null;
      }
      if (res.status === 404) {
        await sleep(ROSTER_GAP_MS);
        return null;
      }
    } catch {
      // Retry below.
    }
    await sleep(900 * (attempt + 1));
  }
  return null;
}

/** Sidearm document pages embed the PDF; /documents/download/ serves the file. */
function toPdfDownloadUrl(href, host) {
  const url = new URL(href, `https://${host}/`);
  const sameSite = url.hostname === host || url.hostname.endsWith(`.${host}`);
  if (sameSite) {
    if (/^\/documents\//i.test(url.pathname) && !/^\/documents\/download\//i.test(url.pathname)) {
      url.pathname = `/documents/download/${url.pathname.replace(/^\/documents\//i, "")}`;
    }
    url.search = "";
  }
  return url.href;
}

function extractAnchors(html) {
  const anchors = [];
  for (const match of String(html).matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = decodeHtmlEntities(match[1]).trim();
    const text = decodeHtmlEntities(stripTags(match[2])).replace(/\s+/g, " ").trim();
    anchors.push({ href, text });
  }
  return anchors;
}

/** True when text or a file name mentions "2026-27" as "2026-27" or "26-27". */
function seasonMentioned(text, season) {
  const clean = String(text ?? "");
  const match = String(season ?? "").match(/^(\d{4})-(\d{2})$/);
  if (!match) return clean.includes(String(season));
  const pattern = new RegExp(`(?:${match[1]}|${match[1].slice(2)})[-_/ ]?${match[2]}(?!\\d)`);
  return pattern.test(clean);
}

/** Sort key from a Sidearm document path such as /documents/2026/12/21/. */
function documentDateScore(href) {
  const match = String(href).match(/\/documents\/(?:download\/)?(\d{4})\/(\d{1,2})\/(\d{1,2})\//);
  if (!match) return 0;
  return Number(match[1]) * 10000 + Number(match[2]) * 100 + Number(match[3]);
}

/**
 * Pick the wrestling statistics PDF linked from a school's wrestling stats
 * page. Prefer the current season when the link or file name names it; if no
 * link names the current season, take the newest published statistics PDF
 * (its own text decides the season).
 */
function pickWrestlingPdf(html, host, currentSeason) {
  const candidates = [];
  for (const anchor of extractAnchors(html)) {
    if (!anchor.href || /^(#|javascript:|mailto:)/i.test(anchor.href)) continue;
    if (!/\/documents\//i.test(anchor.href)) continue;
    let url;
    try {
      url = new URL(anchor.href, `https://${host}/`);
    } catch {
      continue;
    }
    if (!/\.pdf$/i.test(url.pathname)) continue;
    let fileName = url.pathname.split("/").pop() || "";
    try {
      fileName = decodeURIComponent(fileName);
    } catch {
      // Keep the raw file name.
    }
    const label = `${anchor.text} ${fileName}`;
    if (/record[\s_-]*book|media[\s_-]*guide|ticket|promo|eada|academic|champions|history|facilit|guide/i.test(label)) {
      continue;
    }
    const isWrestlingFile = /(wrestl|wre)/i.test(fileName) && /stat/i.test(fileName);
    const isWrestlingText = /\bwrestling\b/i.test(anchor.text);
    if (!isWrestlingFile && !isWrestlingText) continue;
    if (!/\b(stats?|statistics)\b/i.test(anchor.text) && !isWrestlingFile) continue;
    candidates.push({
      href: anchor.href,
      fileName,
      url: toPdfDownloadUrl(anchor.href, host),
      mentionsSeason: seasonMentioned(`${anchor.text} ${fileName}`, currentSeason),
      dateScore: documentDateScore(anchor.href),
      statisticsText: /\bstatistics\b/i.test(anchor.text) ? 1 : 0,
    });
  }
  if (candidates.length === 0) return null;
  candidates.sort(
    (a, b) =>
      Number(b.mentionsSeason) - Number(a.mentionsSeason) ||
      b.dateScore - a.dateScore ||
      b.statisticsText - a.statisticsText ||
      a.fileName.localeCompare(b.fileName),
  );
  return candidates[0];
}

async function fetchWrestlingSeason(host, currentSeason) {
  const page = await getText(`https://${host}/sports/${sportPathFor(host, "wrestling")}/stats`);
  if (!page) return null;
  const candidate = pickWrestlingPdf(page, host, currentSeason);
  if (!candidate) return null;
  const buffer = await getBuffer(candidate.url);
  if (!buffer) return null;
  let parsed;
  try {
    parsed = parseWrestlingPdf(buffer);
  } catch (error) {
    console.warn(`   ! wrestling PDF ${host}: ${error.message}`);
    return null;
  }
  if (!parsed.format || parsed.entries.size === 0) return null;
  const season =
    parsed.season ||
    wrestlingSeasonFromFileName(candidate.href) ||
    wrestlingSeasonFromFileName(candidate.url);
  if (!season) {
    console.warn(`   ! wrestling PDF ${host}: no season label; skipped`);
    return null;
  }
  return { url: candidate.url, season, format: parsed.format, entries: parsed.entries };
}

async function fetchTennisSeason(host, sportId, seasonLabel) {
  const sportPath = sportPathFor(host, sportId);
  if (!host || !sportPath) return null;
  try {
    const html = await getText(`https://${host}/sports/${sportPath}/stats/${seasonLabel}`);
    if (!html) return null;
    const entries = parseTennisSeason(html);
    return entries.size > 0 ? entries : null;
  } catch (error) {
    console.warn(`   ! tennis ${host} ${sportId} ${seasonLabel}: ${error.message}`);
    return null;
  }
}

function rosterField(value) {
  if (value === undefined || value === null) return undefined;
  const text = String(value).trim();
  return text ? text : undefined;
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
    rosterBioId: rosterField(entry.bioId),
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

/** Read a generated timestamp constant such as macPlayersUpdatedAt. */
function readTimestampConst(source, name) {
  if (!source) return null;
  const match = source.match(new RegExp(`export const ${name} = "([^"]+)"`));
  return match ? match[1] : null;
}

/** Run async work with a small fixed number of workers, keeping input order. */
async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = next;
      next += 1;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}

/** Previous verified players by id and by Sidearm bio id, for safe carry-forward. */
function buildPreviousIndex(players) {
  const byId = new Map();
  const byBio = new Map();
  for (const player of players ?? []) {
    if (!player || typeof player.id !== "string") continue;
    byId.set(player.id, player);
    if (player.rosterBioId) {
      byBio.set(`${player.schoolId}|${player.sportId}|${player.rosterBioId}`, player);
    }
  }
  return { byId, byBio };
}

/**
 * Find the previous row for the same athlete. A conflicting Sidearm bio id
 * blocks the id or name match, so a recycled name cannot inherit old stats.
 */
function findPreviousPlayer(player, index) {
  if (!index) return null;
  const candidates = [];
  const byId = index.byId.get(player.id);
  if (byId) candidates.push(byId);
  if (player.rosterBioId) {
    const byBio = index.byBio.get(`${player.schoolId}|${player.sportId}|${player.rosterBioId}`);
    if (byBio && !candidates.includes(byBio)) candidates.push(byBio);
  }
  for (const previous of candidates) {
    if (previous.schoolId !== player.schoolId || previous.sportId !== player.sportId) continue;
    if (
      previous.rosterBioId &&
      player.rosterBioId &&
      String(previous.rosterBioId) !== String(player.rosterBioId)
    ) {
      continue;
    }
    return previous;
  }
  return null;
}

async function main() {
  const teamStats = [];
  const players = [];
  const metrics = createRunMetrics(new Date().toISOString());
  const updated = new Date().toISOString();
  // Read the existing files first. Their verified numbers fill any season or
  // key that a failed or partial source fetch does not return this run.
  const previousPlayersSource = await readFile(OUT_PLAYERS, "utf8").catch(() => null);
  const previousPlayersUpdatedAt = readTimestampConst(previousPlayersSource, "macPlayersUpdatedAt");
  let previousPlayers = null;
  if (previousPlayersSource) {
    try {
      previousPlayers = parsePlayersFile(previousPlayersSource);
    } catch {
      previousPlayers = null;
    }
  }
  const previous = {
    teamStats: await readExistingGenerated(OUT_TEAM_STATS, parseTeamStatsFile),
    players: previousPlayers,
  };
  const previousIndex = buildPreviousIndex(previous.players);
  // Previous verified rows by school and sport, used when a school roster page
  // cannot be read so those athletes are kept instead of silently dropped.
  const previousByGroup = new Map();
  for (const player of previous.players ?? []) {
    if (!player || typeof player.schoolId !== "string" || typeof player.sportId !== "string") continue;
    const key = `${player.schoolId}|${player.sportId}`;
    if (!previousByGroup.has(key)) previousByGroup.set(key, []);
    previousByGroup.get(key).push(player);
  }

  for (const sport of ACTIVE_SPORTS) {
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

    // Rosters: jersey numbers, heights, weights, academic year, hometown, last
    // school, headshots and the Sidearm roster bio id. Fetched three schools at
    // once; results keep school order.
    const rosterSchools = SCHOOLS.filter((school) => schoolPlaysSport(school.id, sport.sportId));
    const rosterResults = await mapLimit(rosterSchools, 3, async (school) => {
      try {
        return [school.id, await fetchRoster(school.roster, sport.sportId, sport.season)];
      } catch (error) {
        console.warn(`   ! roster ${school.id}: ${error.message}`);
        return [school.id, new Map()];
      }
    });
    const rosters = new Map(rosterResults);

    // If a school roster page could not be read, keep that group's previous
    // verified athletes. The preserve step below then keeps their verified
    // numbers too. Add them before roster-only players so every downstream
    // lookup sees the full group.
    const carriedGroups = new Map();
    for (const school of rosterSchools) {
      const roster = rosters.get(school.id);
      if (roster && roster.size > 0) continue;
      const previousRows = previousByGroup.get(`${school.id}|${sport.sportId}`) || [];
      if (previousRows.length === 0) continue;
      carriedGroups.set(school.id, previousRows);
      console.warn(
        `   ! roster ${school.id} ${sport.sportId}: no players read; keeping ${previousRows.length} previous verified players`,
      );
      for (const previous of previousRows) {
        const key = `${school.id}:${normalizeName(previous.name)}`;
        if (playerMap.has(key)) continue;
        playerMap.set(key, cloneVerifiedPlayer(previous, sport.season));
      }
    }

    // Attach roster fields to the NCAA leaderboard players.
    for (const player of playerMap.values()) {
      if (carriedGroups.has(player.schoolId)) continue;
      const roster = rosters.get(player.schoolId) || new Map();
      Object.assign(player, pickRosterFields(findRosterEntry(roster, player.name)));
    }

    // Roster-only players: every athlete on the school roster, even with no
    // NCAA leaderboard row. Their numbers come from the school cumulative pages.
    const knownNames = new Set(
      [...playerMap.values()].map((player) => `${player.schoolId}|${normalizeName(player.name)}`),
    );
    // Sidearm bio ids are unique within one school site, not across schools.
    const knownBioKeys = new Set(
      [...playerMap.values()]
        .filter((player) => player.rosterBioId)
        .map((player) => `${player.schoolId}|${player.rosterBioId}`),
    );
    for (const school of rosterSchools) {
      const roster = rosters.get(school.id) || new Map();
      for (const entry of roster.values()) {
        const key = `${school.id}|${normalizeName(entry.name)}`;
        if (knownNames.has(key)) continue;
        const bioKey = entry.bioId ? `${school.id}|${entry.bioId}` : null;
        if (bioKey && knownBioKeys.has(bioKey)) continue;
        knownNames.add(key);
        if (bioKey) knownBioKeys.add(bioKey);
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

    // A successful roster read still drops athletes who left the team. Keep
    // every previously stored athlete with recorded statistics so historical
    // seasons are not lost when the current roster changes. Never-statted
    // roster-only rows are not kept; a failed roster read already kept all of
    // that group's previous rows above.
    for (const school of rosterSchools) {
      const roster = rosters.get(school.id);
      if (!roster || roster.size === 0) continue;
      const carried = carryForwardVerifiedPlayers(
        playerMap,
        previousByGroup.get(`${school.id}|${sport.sportId}`) || [],
        {
          schoolId: school.id,
          sportId: sport.sportId,
          fallbackSeason: sport.season,
          keyFor: (player) => `${player.schoolId}:${normalizeName(player.name)}`,
        },
      );
      if (carried.length > 0) {
        console.warn(
          `   ! roster ${school.id} ${sport.sportId}: kept ${carried.length} previous player(s) with recorded stats who are not on the current roster`,
        );
      }
    }

    // School cumulative statistics pages are the primary source for individual
    // numbers: current season first (when the school has published it), then
    // each archive season. Pages are read three at a time; matching and merging
    // happen in school/season order. Each school gets its own index because
    // Sidearm bio ids are only unique inside one school site.
    const rosterIndexes = new Map();
    for (const school of rosterSchools) {
      const schoolPlayers = [...playerMap.values()].filter((player) => player.schoolId === school.id);
      rosterIndexes.set(school.id, createRosterIndex(schoolPlayers));
    }
    const sidearmSeasons = sidearmSeasonsForSport(sport);
    // Scheduled refreshes skip older archive pages once the current season is
    // read; historical lines already stored are preserved by merge logic.
    if (SCHEDULED_REFRESH) sidearmSeasons.splice(1);
    const seasonTasks = [];
    for (const season of sidearmSeasons) {
      for (const school of rosterSchools) {
        seasonTasks.push({ school, season });
      }
    }
    const sidearmResults = await mapLimit(seasonTasks, 3, async ({ school, season }) => ({
      school,
      season,
      entries: await fetchSidearmSeason(school.roster, sport.sportId, season.year),
    }));

    const sidearmCurrent = new Map(); // player.id -> current-season stats
    const sidearmHistory = new Map(); // player.id -> { season label: stats }
    let sidearmPages = 0;
    let sidearmMatched = 0;
    let sidearmUnmatched = 0;
    for (const { school, season, entries } of sidearmResults) {
      if (!entries || entries.size === 0) {
        console.warn(`   ! sidearm ${school.id} ${season.label}: no cumulative stats page`);
        continue;
      }
      sidearmPages += 1;
      let matched = 0;
      for (const entry of entries.values()) {
        const player = matchStatsEntry(entry, rosterIndexes.get(school.id));
        if (!player) {
          sidearmUnmatched += 1;
          continue;
        }
        matched += 1;
        if (season.current) {
          sidearmCurrent.set(player.id, {
            ...(sidearmCurrent.get(player.id) || {}),
            ...entry.stats,
          });
        } else {
          const history = sidearmHistory.get(player.id) || {};
          history[season.label] = { ...(history[season.label] || {}), ...entry.stats };
          sidearmHistory.set(player.id, history);
        }
      }
      sidearmMatched += matched;
      console.log(
        `   sidearm ${season.label.padEnd(8)} ${school.id.padEnd(16)} players=${String(matched).padStart(3)} rows=${String(entries.size).padStart(3)}`,
      );
    }
    console.log(
      `   sidearm pages: ${sidearmPages}/${seasonTasks.length}, matched player-seasons: ${sidearmMatched}, unmatched stat rows: ${sidearmUnmatched}`,
    );

    // Finalize every athlete. School numbers lead; NCAA current leaderboard
    // numbers fill missing keys; previously verified numbers fill any failed or
    // missing season or key.
    for (const player of playerMap.values()) {
      const currentStats = {
        ...(player.stats || {}),
        ...(sidearmCurrent.get(player.id) || {}),
      };
      const preserved = preserveSeasonStats({
        currentSeason: sport.season,
        currentStats,
        history: sidearmHistory.get(player.id) || {},
        previousPlayer: findPreviousPlayer(player, previousIndex),
        updatedAt: updated,
        previousUpdatedAt: previousPlayersUpdatedAt,
      });
      player.stats = preserved.stats;
      player.seasonStats = preserved.seasonStats;
    }

    console.log(`   roster details for ${playerMap.size} players`);

    players.push(...playerMap.values());
  }

  // Sports ncaa.com has no stats feed for still publish a MAC standings table,
  // so they get a conference record block rather than being left out. Wrestling
  // and tennis also import the school-published individual stats described in
  // the header; gymnastics and swimming/diving keep standings and rosters only.
  for (const sport of ACTIVE_STANDINGS_ONLY_SPORTS) {
    console.log(`\n== ${sport.sportId} (MAC standings)`);
    const mac = await fetchMacStandings(sport.path);
    const teamSeason = seasonFromTitle(mac.title, sport.standingsSeason || sport.season);
    const playerSeason = sport.season;
    console.log(
      `   standings rows for MAC schools: ${mac.records.size} (team season ${teamSeason}, player season ${playerSeason})`,
    );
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
        id: `${school.id}-${sport.sportId}-${teamSeason}`,
        schoolId: school.id,
        sportId: sport.sportId,
        season: teamSeason,
        stats,
        lastUpdated: updated,
      });
    }

    // Rosters for sports with no NCAA stat feed: every player comes from the
    // school's own roster page. Three schools are read at once; iteration below
    // keeps SCHOOLS order.
    const rosterSchools = SCHOOLS.filter((school) => schoolPlaysSport(school.id, sport.sportId));
    const rosters = new Map();
    await mapLimit(rosterSchools, 3, async (school) => {
      if (shouldSkipRoster(school.id, sport.sportId)) {
        console.warn(
          `   ! roster ${school.id} ${sport.sportId}: combined men's and women's roster is not imported`,
        );
        rosters.set(school.id, new Map());
        return;
      }
      try {
        rosters.set(school.id, await fetchRoster(school.roster, sport.sportId, playerSeason));
      } catch (error) {
        console.warn(`   ! roster ${school.id}: ${error.message}`);
        rosters.set(school.id, new Map());
      }
    });

    const playerMap = new Map();
    for (const school of rosterSchools) {
      const roster = rosters.get(school.id) || new Map();
      if (roster.size === 0) {
        // Keep a group whose roster page could not be read (or is skipped)
        // instead of silently dropping verified athletes.
        const previousRows = previousByGroup.get(`${school.id}|${sport.sportId}`) || [];
        if (previousRows.length > 0) {
          console.warn(
            `   ! roster ${school.id} ${sport.sportId}: no players read; keeping ${previousRows.length} previous verified players`,
          );
          for (const previous of previousRows) {
            playerMap.set(previous.id, cloneVerifiedPlayer(previous, playerSeason));
          }
        }
        continue;
      }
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
          seasonStats: [{ season: playerSeason, stats: {} }],
        };
        Object.assign(player, rosterFields);
        playerMap.set(player.id, player);
      }
    }

    // Keep previously stored athletes with recorded statistics after a roster
    // change. A failed roster read already kept all of that group's rows above.
    for (const school of rosterSchools) {
      const roster = rosters.get(school.id);
      if (!roster || roster.size === 0) continue;
      const carried = carryForwardVerifiedPlayers(
        playerMap,
        previousByGroup.get(`${school.id}|${sport.sportId}`) || [],
        { schoolId: school.id, sportId: sport.sportId, fallbackSeason: playerSeason },
      );
      if (carried.length > 0) {
        console.warn(
          `   ! roster ${school.id} ${sport.sportId}: kept ${carried.length} previous player(s) with recorded stats who are not on the current roster`,
        );
      }
    }

    const rosterIndexes = new Map();
    for (const school of rosterSchools) {
      const schoolPlayers = [...playerMap.values()].filter((player) => player.schoolId === school.id);
      rosterIndexes.set(school.id, createRosterIndex(schoolPlayers));
    }

    const importedCurrent = new Map(); // player.id -> current-season stats
    const importedHistory = new Map(); // player.id -> { season label: stats }
    const applyEntries = (school, seasonLabel, entries) => {
      if (!entries || entries.size === 0) return 0;
      let matched = 0;
      for (const entry of entries.values()) {
        const player = matchStatsEntry(entry, rosterIndexes.get(school.id));
        if (!player) continue;
        matched += 1;
        if (seasonLabel === playerSeason) {
          importedCurrent.set(player.id, {
            ...(importedCurrent.get(player.id) || {}),
            ...entry.stats,
          });
        } else {
          const history = importedHistory.get(player.id) || {};
          history[seasonLabel] = { ...(history[seasonLabel] || {}), ...entry.stats };
          importedHistory.set(player.id, history);
        }
      }
      return matched;
    };

    const activeSchools = rosterSchools.filter((school) => (rosters.get(school.id)?.size ?? 0) > 0);

    if (sport.importer === "wrestling") {
      const wrestlingResults = await mapLimit(activeSchools, 2, async (school) => ({
        school,
        result: await fetchWrestlingSeason(school.roster, playerSeason),
      }));
      for (const { school, result } of wrestlingResults) {
        if (!result) {
          console.warn(`   ! wrestling ${school.id} ${playerSeason}: no readable statistics PDF`);
          continue;
        }
        const matched = applyEntries(school, result.season, result.entries);
        console.log(
          `   wrestling ${result.season.padEnd(8)} ${school.id.padEnd(16)} players=${String(matched).padStart(3)} rows=${String(result.entries.size).padStart(3)}`,
        );
      }
    }

    if (sport.importer === "tennis") {
      const archiveLabels = SCHEDULED_REFRESH
        ? []
        : TENNIS_ARCHIVE_SEASONS.filter((label) => label !== playerSeason);
      const seasons = [
        playerSeason,
        ...archiveLabels,
      ].map((label) => ({ label, current: label === playerSeason }));
      const tasks = [];
      for (const season of seasons) {
        for (const school of activeSchools) tasks.push({ school, season });
      }
      const tennisResults = await mapLimit(tasks, 3, async ({ school, season }) => ({
        school,
        season,
        entries: await fetchTennisSeason(school.roster, sport.sportId, season.label),
      }));
      let missingCurrent = 0;
      for (const { school, season, entries } of tennisResults) {
        if (!entries || entries.size === 0) {
          if (season.current) missingCurrent += 1;
          continue;
        }
        const matched = applyEntries(school, season.label, entries);
        console.log(
          `   tennis ${season.label.padEnd(8)} ${school.id.padEnd(16)} players=${String(matched).padStart(3)} rows=${String(entries.size).padStart(3)}`,
        );
      }
      if (missingCurrent > 0) {
        console.log(
          `   tennis ${playerSeason}: ${missingCurrent} of ${activeSchools.length} schools have no cumulative stats page yet`,
        );
      }
    }

    for (const player of playerMap.values()) {
      const preserved = preserveSeasonStats({
        currentSeason: playerSeason,
        currentStats: importedCurrent.get(player.id) || {},
        history: importedHistory.get(player.id) || {},
        previousPlayer: findPreviousPlayer(player, previousIndex),
        updatedAt: updated,
        previousUpdatedAt: previousPlayersUpdatedAt,
      });
      player.stats = preserved.stats;
      player.seasonStats = preserved.seasonStats;
      players.push(player);
    }

    console.log(`   roster details for ${playerMap.size} players`);
  }

  await importSupplementalSports({
    players,
    teamStats,
    schools: SCHOOLS,
    previousIndex,
    updated,
    previousPlayersUpdatedAt,
    referenceDate: REFERENCE_DATE,
    seasons: currentSeasonLabels(REFERENCE_DATE),
    dueSports: DUE_FILTER ? [...DUE_FILTER] : null,
    metrics,
    fetchRosterFor: (host, sportId, season) => fetchRoster(host, sportId, season),
  });

  teamStats.sort((a, b) => a.schoolId.localeCompare(b.schoolId) || a.sportId.localeCompare(b.sportId));
  players.sort((a, b) => a.schoolId.localeCompare(b.schoolId) || a.name.localeCompare(b.name));

  // Last successful statistical update is the newest timestamp on any season
  // line. Preserved lines keep their old timestamp, so a failed refresh does not
  // move it forward. The refresh timestamp always records this completed run.
  const statStamps = [];
  for (const player of players) {
    for (const line of player.seasonStats || []) {
      if (typeof line.updatedAt === "string" && line.updatedAt) statStamps.push(line.updatedAt);
    }
  }
  statStamps.sort();
  const playersUpdatedAt = statStamps[statStamps.length - 1] || previousPlayersUpdatedAt || updated;
  const playersRefreshedAt = updated;

  const header = (what) =>
    `// @ts-nocheck\n` +
    `// AUTO-GENERATED by scripts/fetch-mac-stats.mjs - do not edit by hand.\n` +
    `// Sources: each school's Sidearm roster and cumulative stats pages, MAC standings, and ncaa.com via https://ncaa-api.henrygd.me (MIT).\n` +
    `// ${what}\n` +
    `// Regenerate with: npm run fetch:stats\n\n`;

  const teamStatsContent =
    header(`${teamStats.length} team stat blocks, generated ${updated}.`) +
      `import { TeamStat } from "@shared/schema";\n\n` +
      `export const macTeamStats: TeamStat[] = ${JSON.stringify(teamStats, null, 2)};\n`;
  const playersContent =
    header(
      `${players.length} players from the school rosters and cumulative stats pages; last data update ${playersUpdatedAt}, refresh run ${playersRefreshedAt}.`,
    ) +
      `import { Player } from "@shared/schema";\n\n` +
      `export const macPlayersUpdatedAt = ${JSON.stringify(playersUpdatedAt)};\n` +
      `export const macPlayersRefreshedAt = ${JSON.stringify(playersRefreshedAt)};\n\n` +
      `export const macPlayers = ${JSON.stringify(players, null, 2)} as unknown as Player[];\n`;

  // Check the new data before it can replace the verified files. A partial run
  // (a feed or roster site down) must not overwrite good statistics.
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
      `${players.length} players (was ${previous.players?.length ?? "none"}), ` +
      `${validation.counts.playersWithCurrentStats} with current-season stats, ` +
      `${validation.counts.playersWithAnyStats} with stats in any season.`,
  );

  const coverage = buildStatsCoverage(players, { updatedAt: playersUpdatedAt });
  const coverageContent = formatStatsCoverageMarkdown(coverage);

  await writeFileAtomic(OUT_TEAM_STATS, teamStatsContent);
  await writeFileAtomic(OUT_PLAYERS, playersContent);
  await writeFileAtomic(OUT_COVERAGE, coverageContent);

  console.log(`\nWrote ${teamStats.length} team stat blocks and ${players.length} players.`);
  console.log(`  ${OUT_TEAM_STATS}`);
  console.log(`  ${OUT_PLAYERS}`);
  console.log(`  ${OUT_COVERAGE}`);

  if (process.env.REFRESH_SUMMARY_PATH) {
    metrics.finishedAt = new Date().toISOString();
    await writeFile(
      process.env.REFRESH_SUMMARY_PATH,
      `${JSON.stringify({ metrics, coverage, referenceDate: REFERENCE_DATE.toISOString().slice(0, 10) }, null, 2)}\n`,
    );
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
