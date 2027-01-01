#!/usr/bin/env node
/**
 * Individual statistics ingestion checks: parsing, matching, zero vs missing,
 * historical preservation, coverage report and validation guards.
 *
 * Run with: node scripts/verify-stats-ingestion.mjs
 */

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  archiveNumber,
  createRosterIndex,
  hasNumericStats,
  matchStatsEntry,
  parseLegacySidearmSeason,
  parseSidearmSeason,
  preserveSeasonStats,
  sidearmSeasonsForSport,
  sortSeasonLabels,
} from "./lib/sidearmStatsParsing.mjs";
import {
  buildStatsCoverage,
  formatStatsCoverageMarkdown,
} from "./lib/statsCoverage.mjs";
import { parseTennisSeason } from "./lib/tennisStatsParsing.mjs";
import {
  wrestlingSeasonFromFileName,
  wrestlingSeasonFromText,
} from "./lib/wrestlingStatsParsing.mjs";
import {
  parsePlayersFile,
  parseTeamStatsFile,
  validateGeneratedData,
} from "./lib/generatedDataValidation.mjs";
import {
  SWIM_EVENTS,
  mergeSwimcloudEntries,
  parseSwimcloudTopTimes,
  swimStatKeyForEvent,
} from "./lib/swimcloudParsing.mjs";
import {
  summarizeGymnastMeets,
  summarizeTeamDashboard,
} from "./lib/gymnasticsParsing.mjs";
import {
  golfPlayerStatsToStatKeys,
  summarizeGolfTeamSchedule,
} from "./lib/golfParsing.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");

// --- Number parsing: unavailable vs real zero -------------------------------
assert.equal(archiveNumber("0", "homeRuns"), 0, "a real 0 stays 0");
assert.equal(archiveNumber(0, "hits"), 0);
assert.equal(archiveNumber(-1, "hits"), undefined, "-1 means unavailable");
assert.equal(archiveNumber("-", "hits"), undefined);
assert.equal(archiveNumber("", "hits"), undefined);
assert.equal(archiveNumber(null, "hits"), undefined);
assert.equal(archiveNumber(".280", "battingAverage"), 0.28);
assert.equal(archiveNumber("0.404", "fieldGoalPercentage"), 40.4);
assert.equal(archiveNumber("40.4", "fieldGoalPercentage"), 40.4);
assert.equal(archiveNumber("12", "hits"), 12);
assert.equal(hasNumericStats({ homeRuns: 0 }), true, "zero counts as reported");
assert.equal(hasNumericStats({}), false);
assert.equal(hasNumericStats({ homeRuns: undefined }), false);

// --- Sidearm payload parsing ------------------------------------------------
function nuxtHtml(overall) {
  const payload = [null, { overallIndividualStats: 2 }, overall];
  return `<html><body><script id="__NUXT_DATA__" type="application/json">${JSON.stringify(payload)}</script></body></html>`;
}

const footballHtml = nuxtHtml({
  passingStats: [
    {
      playerName: "Doe, Jane",
      playerUniform: "12",
      playerRosterBioId: "1001",
      yards: 250,
      averagePerGame: 125,
      touchdowns: 0,
      interceptions: -1,
    },
    {
      playerName: "Roe, Rick",
      playerUniform: "7",
      playerRosterBioId: "1002",
      yards: 100,
      touchdowns: 1,
      interceptions: 2,
    },
    { playerName: "Team", playerUniform: "", yards: 350, touchdowns: 1, interceptions: 2, isAFooterStat: true },
  ],
  rushingStats: [
    {
      playerName: "Doe, Jane",
      playerUniform: "12",
      playerRosterBioId: "1001",
      attempts: 4,
      yards: 22,
      averagePerGame: 31,
    },
  ],
  receivingStats: [
    {
      playerName: "Doe, Jane",
      playerUniform: "12",
      playerRosterBioId: "1001",
      receptions: 6,
      yards: 88,
      averagePerGame: 44,
    },
  ],
});
const footballEntries = parseSidearmSeason(footballHtml, "football");
assert.equal(footballEntries.size, 2, "aggregate footer rows are skipped");
const jane = footballEntries.get("bio:1001");
assert.ok(jane, "Jane is keyed by her roster bio id");
assert.equal(jane.stats.passingYards, 250);
assert.equal(jane.stats.passingTouchdowns, 0, "a real zero from the source is kept");
assert.equal("passingInterceptions" in jane.stats, false, "-1 is unavailable and left out");
assert.equal(jane.stats.rushingAttempts, 4, "football category keys do not collide");
assert.equal(jane.stats.rushingYards, 22);
assert.equal(jane.stats.passingYardsPerGame, 125, "Nuxt AVG/G uses the per-game yards key");
assert.equal(jane.stats.rushingYardsPerGame, 31);
assert.equal(jane.stats.receivingYardsPerGame, 44);
assert.equal("passingAveragePerGame" in jane.stats, false, "old duplicate per-game key is not created");
assert.equal("rushingAveragePerGame" in jane.stats, false);
assert.equal("receivingAveragePerGame" in jane.stats, false);
const rick = footballEntries.get("bio:1002");
assert.equal(rick.stats.passingYards, 100);
assert.equal(rick.stats.passingTouchdowns, 1);

const baseballHtml = nuxtHtml({
  hittingStats: [
    {
      playerName: "Two, Way",
      playerUniform: "9",
      playerRosterBioId: "3001",
      strikeouts: 10,
      pickedOff: 0,
      battingAverage: 0.31,
    },
  ],
  pitchingStats: [
    {
      playerName: "Two, Way",
      playerUniform: "9",
      playerRosterBioId: "3001",
      strikeouts: 44,
      pickedOff: -1,
      earnedRunAverage: 2.5,
    },
  ],
  fieldingStats: [
    {
      playerName: "Two, Way",
      playerUniform: "9",
      playerRosterBioId: "3001",
      strikeouts: 0,
      pickedOff: 1,
    },
  ],
});
const baseballEntries = parseSidearmSeason(baseballHtml, "baseball");
assert.equal(baseballEntries.size, 1, "a two-way player is one athlete");
const twoWay = baseballEntries.get("bio:3001");
assert.equal(twoWay.stats.hittingStrikeouts, 10);
assert.equal(twoWay.stats.pitchingStrikeouts, 44);
assert.equal(twoWay.stats.fieldingStrikeouts, 0, "zero in fielding list kept");
assert.equal(twoWay.stats.hittingPickedOff, 0, "zero picked off kept");
assert.equal(twoWay.stats.fieldingPickedOff, 1);
assert.equal("pitchingPickedOff" in twoWay.stats, false, "-1 picked off dropped");
assert.equal(twoWay.stats.battingAverage, 0.31);
assert.equal(twoWay.stats.earnedRunAverage, 2.5);

// A page without the payload or without rows returns no entries.
assert.equal(parseSidearmSeason("<html></html>", "football").size, 0);
assert.equal(parseSidearmSeason(nuxtHtml({}), "football").size, 0);

// --- Older Sidearm template (HTML tables; Western Michigan, Sacramento State) ---
const legacyFootballHtml = `
  <html><body><article class="sidearm-cume-stats">
    <table>
      <caption>Individual Passing Statistics</caption>
      <tbody>
        <tr>
          <td>12</td>
          <td><a data-player-id="5001">Moore, Dillon</a></td>
          <td data-label="GP">13</td>
          <td data-label="YDS">1200</td>
          <td data-label="AVG/G">92.3</td>
        </tr>
      </tbody>
    </table>
    <table>
      <caption>Individual Rushing Statistics</caption>
      <tbody>
        <tr>
          <td>12</td>
          <td><a data-player-id="5001">Moore, Dillon</a></td>
          <td data-label="GP">13</td>
          <td data-label="Net">700</td>
          <td data-label="AVG/G">53.8</td>
        </tr>
      </tbody>
    </table>
    <table>
      <caption>Individual Receiving Statistics</caption>
      <tbody>
        <tr>
          <td>12</td>
          <td><a data-player-id="5001">Moore, Dillon</a></td>
          <td data-label="GP">13</td>
          <td data-label="YDS">410</td>
          <td data-label="AVG/G">31.5</td>
        </tr>
      </tbody>
    </table>
    <table>
      <caption>Individual Defensive Statistics</caption>
      <tbody>
        <tr>
          <td>12</td>
          <td><a data-player-id="5001">Moore, Dillon</a></td>
          <td data-label="GP">13</td>
          <td data-label="Solo">46</td>
          <td data-label="ASST">31</td>
          <td data-label="TOT">77.0</td>
          <td data-label="TFL-YDS">8.0-35</td>
          <td data-label="SCK-YDS">3.5-26</td>
          <td data-label="INT">3</td>
          <td data-label="BU">0</td>
          <td data-label="QBH">1</td>
          <td data-label="FR">0</td>
          <td data-label="FF">1</td>
          <td data-label="KICK">0</td>
          <td data-label="SAF">0</td>
          <td data-label="BIO"><a href="/sports/football/roster/dillon-moore/5001">View Bio</a></td>
        </tr>
      </tbody>
      <tfoot><tr><td></td><th>Total</th><td data-label="GP">13</td><td data-label="TOT">900</td></tr></tfoot>
    </table>
    <table>
      <caption>Individual Conference Defensive Statistics</caption>
      <tbody><tr><td>9</td><td><a data-player-id="5099">Conf, Only</a></td><td data-label="GP">6</td></tr></tbody>
    </table>
  </article></body></html>`;
const legacyFootball = parseSidearmSeason(legacyFootballHtml, "football");
assert.equal(legacyFootball.size, 1, "legacy tables keep player rows and skip totals and conference tables");
const moore = legacyFootball.get("bio:5001");
assert.ok(moore, "legacy rows are keyed by the Sidearm player id");
assert.equal(moore.number, "12");
assert.equal(moore.stats.gamesPlayed, 13);
assert.equal(moore.stats.defensiveTacklesUnassisted, 46);
assert.equal(moore.stats.defensiveTacklesAssisted, 31);
assert.equal(moore.stats.defensiveTotalTackles, 77);
assert.equal(moore.stats.defensiveTotalTacklesForLoss, 8);
assert.equal(moore.stats.defensiveTackleForLossYards, 35);
assert.equal(moore.stats.defensiveTotalSacks, 3.5);
assert.equal(moore.stats.defensiveSackYardsForLoss, 26);
assert.equal(moore.stats.defensivePassBreakups, 0, "a real zero in a legacy table is kept");
assert.equal(moore.stats.passingYardsPerGame, 92.3, "legacy AVG/G uses the per-game yards key");
assert.equal(moore.stats.rushingYardsPerGame, 53.8);
assert.equal(moore.stats.receivingYardsPerGame, 31.5);
assert.equal("passingAveragePerGame" in moore.stats, false, "legacy AVG/G does not create the old duplicate key");
assert.equal("rushingAveragePerGame" in moore.stats, false);
assert.equal("receivingAveragePerGame" in moore.stats, false);
assert.equal(parseLegacySidearmSeason(legacyFootballHtml, "football").size, 1);
assert.equal(parseSidearmSeason(legacyFootballHtml, "mbball").size, 0, "an unknown table for another sport adds nothing");

const legacyBasketballHtml = `
  <html><body><article class="sidearm-cume-stats">
    <table>
      <caption>Overall Individual Statistics</caption>
      <tbody>
        <tr>
          <td>11</td>
          <td><a data-player-id="6001">Kiudulas, Augustinas</a></td>
          <td data-label="GP">13</td>
          <td data-label="GS">12</td>
          <td data-label="MIN">302</td>
          <td data-label="MIN/G">23.2</td>
          <td data-label="FGM">52</td>
          <td data-label="FGA">114</td>
          <td data-label="FG%">.456</td>
          <td data-label="3PT">14</td>
          <td data-label="3PTA">44</td>
          <td data-label="3PT%">.318</td>
          <td data-label="FT">40</td>
          <td data-label="FTA">64</td>
          <td data-label="FT%">.625</td>
          <td data-label="PTS">158</td>
          <td data-label="AVG">12.2</td>
          <td data-label="OFF REB">15</td>
          <td data-label="DEF REB">44</td>
          <td data-label="REB">59</td>
          <td data-label="REB/G">4.5</td>
          <td data-label="PF">36</td>
          <td data-label="AST">24</td>
          <td data-label="TO">34</td>
          <td data-label="STL">7</td>
          <td data-label="BLK">2</td>
          <td data-label="BIO"><a href="/sports/mens-basketball/roster/augustinas-kiudulas/6001">View Bio</a></td>
        </tr>
      </tbody>
    </table>
    <table>
      <caption>Individual Player Averages</caption>
      <tbody>
        <tr>
          <td>11</td>
          <td><a data-player-id="6001">Kiudulas, Augustinas</a></td>
          <td data-label="GP">13</td>
          <td data-label="MIN/G">23.2</td>
          <td data-label="OFF REB">1.2</td>
          <td data-label="DEF REB">3.4</td>
          <td data-label="REB/G">4.5</td>
          <td data-label="AST/G">1.8</td>
          <td data-label="STL">0.5</td>
          <td data-label="BLK">0.2</td>
          <td data-label="PTS/G">12.2</td>
        </tr>
      </tbody>
    </table>
    <table>
      <caption>Conference Individual Statistics</caption>
      <tbody><tr><td>9</td><td><a data-player-id="6099">Conf, Only</a></td><td data-label="GP">4</td></tr></tbody>
    </table>
  </article></body></html>`;
const legacyBasketball = parseSidearmSeason(legacyBasketballHtml, "mbball");
assert.equal(legacyBasketball.size, 1, "legacy basketball totals and averages merge into one athlete");
const kiudulas = legacyBasketball.get("bio:6001");
assert.equal(kiudulas.stats.fieldGoalsPercentage, 45.6, "legacy percentages use the same 0-100 scale");
assert.equal(kiudulas.stats.threePointFieldGoalsPercentage, 31.8);
assert.equal(kiudulas.stats.freeThrowsPercentage, 62.5);
assert.equal(kiudulas.stats.points, 158);
assert.equal(kiudulas.stats.pointsPerGame, 12.2);
assert.equal(kiudulas.stats.steals, 7);
assert.equal(kiudulas.stats.stealsPerGame, 0.5, "averages table supplies per-game numbers");
assert.equal(kiudulas.stats.assistsPerGame, 1.8);
assert.equal(kiudulas.stats.blocksPerGame, 0.2);

const legacyVolleyballHtml = `
  <html><body><article class="sidearm-cume-stats">
    <table>
      <caption>Individual Overall Defensive Statistics</caption>
      <tbody>
        <tr>
          <td>1</td>
          <td><a data-player-id="7001">Swiercz, Izzy</a></td>
          <td data-label="SP">107</td>
          <td data-label="DIG">247</td>
          <td data-label="DIG/S">2.31</td>
          <td data-label="RE">10</td>
          <td data-label="RE">316</td>
          <td data-label="RE">.968</td>
          <td data-label="RE/S">0.09</td>
          <td data-label="BS">3</td>
          <td data-label="BA">45</td>
          <td data-label="BLK">48.0</td>
          <td data-label="BLK/S">0.45</td>
          <td data-label="BE">4</td>
          <td data-label="BHE">0</td>
          <td data-label="BIO"><a href="/sports/womens-volleyball/roster/izzy-swiercz/7001">View Bio</a></td>
        </tr>
      </tbody>
    </table>
  </article></body></html>`;
const legacyVolleyball = parseLegacySidearmSeason(legacyVolleyballHtml, "wvball").get("bio:7001");
assert.equal(legacyVolleyball.stats.receptionErrors, 10, "repeated RE columns use cell order");
assert.equal(legacyVolleyball.stats.totalReceptionAttempts, 316);
assert.equal(legacyVolleyball.stats.receptionPercentage, 96.8);
assert.equal(legacyVolleyball.stats.receptionErrorsPerSet, 0.09);
assert.equal(legacyVolleyball.stats.totalBlocks, 48);
assert.equal(legacyVolleyball.stats.blocksPerSet, 0.45);

const legacyBaseballHtml = `
  <html><body><article class="sidearm-cume-stats">
    <table>
      <caption>Individual Overall Batting Statistics</caption>
      <tbody>
        <tr>
          <td>2</td>
          <td><a data-player-id="8001">Mally, Tanner</a></td>
          <td data-label="AVG">.446</td>
          <td data-label="OPS">1.082</td>
          <td data-label="GP-GS">50-50</td>
          <td data-label="AB">195</td>
          <td data-label="H">87</td>
          <td data-label="SB">19-25</td>
          <td data-label="SLG%">.528</td>
          <td data-label="BIO"><a href="/sports/baseball/roster/tanner-mally/8001">View Bio</a></td>
        </tr>
      </tbody>
    </table>
  </article></body></html>`;
const legacyBaseball = parseSidearmSeason(legacyBaseballHtml, "baseball").get("bio:8001");
assert.equal(legacyBaseball.stats.battingAverage, 0.446, "batting average keeps its .xxx scale");
assert.equal(legacyBaseball.stats.ops, 1.082);
assert.equal(legacyBaseball.stats.gamesPlayed, 50);
assert.equal(legacyBaseball.stats.gamesStarted, 50);
assert.equal(legacyBaseball.stats.stolenBases, 19);
assert.equal(legacyBaseball.stats.stolenBasesAttemps, 25);
assert.equal(legacyBaseball.stats.caughtStealing, 6);
assert.equal(legacyBaseball.stats.sluggingPercentage, 52.8);

// Sidearm links the 2026-27 basketball season to /stats/2026, not /stats/2027.
assert.deepEqual(
  sidearmSeasonsForSport({
    season: "2026-27",
    archive: [
      { year: "2025", label: "2025-26" },
      { year: "2024", label: "2024-25" },
    ],
  }),
  [
    { year: "2026", label: "2026-27", current: true },
    { year: "2025", label: "2025-26", current: false },
    { year: "2024", label: "2024-25", current: false },
  ],
  "split-year sports use the season start year for the stats page",
);
assert.deepEqual(
  sidearmSeasonsForSport({ season: "2026", archive: [{ year: "2025", label: "2025" }] }),
  [
    { year: "2026", label: "2026", current: true },
    { year: "2025", label: "2025", current: false },
  ],
  "calendar-year sports keep the season year",
);

// --- Tennis cumulative stats pages -----------------------------------------
const tennisNuxt = parseTennisSeason(
  nuxtHtml({
    individualStats: {
      singles: [
        {
          playerName: "Doe, Jane",
          playerUniform: "1",
          playerRosterBioId: "1001",
          overall: "10-2",
          dual: "6-1",
          tour: "2-0",
          conf: "4-1",
        },
        // A player listed at two lineup spots has their records summed.
        {
          playerName: "Doe, Jane",
          playerUniform: "1",
          playerRosterBioId: "1001",
          overall: "2-1",
          dual: "0-0",
          tour: "0-0",
          conf: "0-0",
        },
        { playerName: "Total", overall: "12-3", dual: "6-1", tour: "2-0", conf: "4-1", isAFooterStat: true },
      ],
      doubles: [
        {
          playerName: "Doe, Jane",
          playerUniform: "1",
          playerRosterBioId: "1001",
          overall: "8-4",
          dual: "5-2",
          tour: "1-0",
          conf: "3-0",
        },
      ],
    },
  }),
);
assert.equal(tennisNuxt.size, 1, "tennis singles and doubles rows merge into one athlete");
const janeTennis = [...tennisNuxt.values()][0];
assert.equal(janeTennis.name, "Doe, Jane");
assert.equal(janeTennis.stats.singlesOverallWins, 12);
assert.equal(janeTennis.stats.singlesOverallLosses, 3);
assert.equal(janeTennis.stats.singlesDualWins, 6);
assert.equal(janeTennis.stats.singlesConferenceLosses, 1);
assert.equal(janeTennis.stats.singlesWinPercentage, 80);
assert.equal(janeTennis.stats.doublesOverallWins, 8);
assert.equal(janeTennis.stats.doublesWinPercentage, 66.7);
assert.equal("bioId" in janeTennis, false, "tennis rows omit stale stats-page bio ids");

const tennisTable = parseTennisSeason(`
  <table>
    <tr><th>Singles</th><th>Overall</th><th>Dual</th><th>Tour</th><th>Conf</th></tr>
    <tr><td>Roe, Rick</td><td>3-2</td><td>2-1</td><td>0-0</td><td>1-1</td></tr>
    <tr><td>Total</td><td>3-2</td><td>2-1</td><td>0-0</td><td>1-1</td></tr>
  </table>`);
assert.equal(tennisTable.size, 1, "legacy tennis tables skip the Total row");
assert.equal([...tennisTable.values()][0].stats.singlesOverallWins, 3);
assert.equal([...tennisTable.values()][0].stats.singlesWinPercentage, 60);

// --- Wrestling season labels -------------------------------------------------
assert.equal(wrestlingSeasonFromFileName("/documents/2026/12/21/26-27_wrestling_stats.pdf"), "2026-27");
assert.equal(wrestlingSeasonFromFileName("WRE_Stats_2026-27_.docx__1_.pdf"), "2026-27");
assert.equal(wrestlingSeasonFromFileName("Wrestling_Stats_Post-NCAAs.pdf"), null);
assert.equal(wrestlingSeasonFromText("2025-26 Ohio Bobcats Wrestling Statistics"), "2025-26");
assert.equal(wrestlingSeasonFromText("KENT STATE 2026-2027 WRESTLING STATS"), "2026-27");
assert.equal(wrestlingSeasonFromText("Final score 2026-12"), null, "a month is not a season");

// --- Athlete matching -------------------------------------------------------
const rosterPlayers = [
  { id: "p1", name: "Jane Doe", number: "12", rosterBioId: "1001", stats: {}, seasonStats: [] },
  { id: "p2", name: "Rick Roe", number: "7", stats: {}, seasonStats: [] },
  { id: "p3", name: "Trey Unique", number: "88", stats: {}, seasonStats: [] },
  { id: "p4", name: "Alex Smith", number: "5", rosterBioId: "2001", stats: {}, seasonStats: [] },
  { id: "p5", name: "Jordan Smith", number: "6", rosterBioId: "2002", stats: {}, seasonStats: [] },
];
const index = createRosterIndex(rosterPlayers);

// Bio id wins even when the printed name is shortened or reordered.
assert.equal(matchStatsEntry({ name: "Doe, J.", number: "12", bioId: "1001" }, index)?.id, "p1");
// Exact full name across "Last, First" order matches and backfills the bio id.
const rickMatch = matchStatsEntry({ name: "Roe, Rick", number: "7", bioId: "1002" }, index);
assert.equal(rickMatch?.id, "p2");
assert.equal(rickMatch?.rosterBioId, "1002");
// Later-season row with that bio id now finds Rick directly.
assert.equal(matchStatsEntry({ name: "R. Roe", number: "7", bioId: "1002" }, index)?.id, "p2");
// Unique last name + jersey number.
assert.equal(matchStatsEntry({ name: "T. Unique", number: "88" }, index)?.id, "p3");
// A conflicting bio id with no matching jersey number rejects a name match.
assert.equal(matchStatsEntry({ name: "Doe, Jane", bioId: "9999" }, index), null);
assert.equal(matchStatsEntry({ name: "Doe, Jane", number: "13", bioId: "9999" }, index), null);
// A stale stats-page bio id is accepted when exact name and jersey number agree;
// the roster bio id stays canonical and the old id becomes an alias.
const staleBio = matchStatsEntry({ name: "Alex Smith", number: "5", bioId: "9999" }, index);
assert.equal(staleBio?.id, "p4");
assert.equal(staleBio?.rosterBioId, "2001");
assert.equal(matchStatsEntry({ name: "A. Smith", number: "5", bioId: "9999" }, index)?.id, "p4");
// On a bio conflict, a last-name + jersey match needs a compatible first name;
// a different first initial is rejected.
assert.equal(matchStatsEntry({ name: "J. Smith", number: "5", bioId: "8888" }, index), null);
assert.equal(matchStatsEntry({ name: "A. Smith", number: "5", bioId: "8888" }, index)?.id, "p4");
// Ambiguous last name with no number is rejected.
assert.equal(matchStatsEntry({ name: "Sam Smith" }, index), null);
// Unknown athlete is not attached to anyone.
assert.equal(matchStatsEntry({ name: "Nobody Here", number: "99", bioId: "7777" }, index), null);
// Duplicate name on the roster is ambiguous unless a bio id picks one.
const duplicateNameIndex = createRosterIndex([
  { id: "d1", name: "Alex Smith", number: "5", rosterBioId: "3001" },
  { id: "d2", name: "Alex Smith", number: "6", rosterBioId: "3002" },
]);
assert.equal(matchStatsEntry({ name: "Alex Smith" }, duplicateNameIndex), null);
assert.equal(matchStatsEntry({ name: "Alex Smith", bioId: "3001" }, duplicateNameIndex)?.id, "d1");
// Two athletes with the same last name and the same jersey number are ambiguous.
const duplicateNumberIndex = createRosterIndex([
  { id: "n1", name: "Alex Smith", number: "5", rosterBioId: "4001" },
  { id: "n2", name: "Blake Smith", number: "5", rosterBioId: "4002" },
]);
assert.equal(matchStatsEntry({ name: "Sam Smith", number: "5" }, duplicateNumberIndex), null);
// School PDFs and older tables have no jersey number or bio id and sometimes
// print a short first name. A unique last name plus a compatible first name
// matches; a different first name or a shared last name is rejected.
const pdfIndex = createRosterIndex([
  { id: "w1", name: "Zac Belverio", rosterBioId: "5001" },
  { id: "w2", name: "Nicholas Molchak", rosterBioId: "5002" },
  { id: "w3", name: "Alex Smith", rosterBioId: "5003" },
  { id: "w4", name: "Jordan Smith", rosterBioId: "5004" },
]);
assert.equal(matchStatsEntry({ name: "Zachary Belverio" }, pdfIndex)?.id, "w1");
assert.equal(matchStatsEntry({ name: "Nick Molchak" }, pdfIndex)?.id, "w2");
assert.equal(matchStatsEntry({ name: "Sam Belverio" }, pdfIndex), null);
assert.equal(matchStatsEntry({ name: "Sam Smith" }, pdfIndex), null);

// --- Historical preservation -------------------------------------------------
const previousPlayer = {
  id: "p1",
  stats: { passingYards: 200, gamesPlayed: 9 },
  seasonStats: [
    { season: "2026", stats: { passingYards: 200, gamesPlayed: 9 } },
    { season: "2025", stats: { passingYards: 190, rushingYards: 40 } },
    { season: "2024", stats: { passingYards: 90 } },
  ],
};
const preserved = preserveSeasonStats({
  currentSeason: "2026",
  currentStats: { passingYards: 320, passingTouchdowns: 0 },
  history: {
    "2025": { passingYards: 210, passingTouchdowns: 4 },
    "2023": { passingYards: 15 },
  },
  previousPlayer,
});
assert.deepEqual(preserved.seasonStats.map((line) => line.season), ["2026", "2025", "2024", "2023"]);
assert.deepEqual(preserved.stats, { passingYards: 320, gamesPlayed: 9, passingTouchdowns: 0 });
assert.deepEqual(preserved.seasonStats[1].stats, { passingYards: 210, rushingYards: 40, passingTouchdowns: 4 });
assert.deepEqual(preserved.seasonStats[2].stats, { passingYards: 90 });

// A failed import (no new numbers) keeps every previously verified number.
const carried = preserveSeasonStats({
  currentSeason: "2026",
  currentStats: {},
  history: {},
  previousPlayer,
});
assert.deepEqual(carried.stats, previousPlayer.stats);
assert.deepEqual(carried.seasonStats, previousPlayer.seasonStats);

// No previous data and no current data: one empty current line, no invented zero.
const empty = preserveSeasonStats({ currentSeason: "2026-27", currentStats: {}, history: {} });
assert.deepEqual(empty, { stats: {}, seasonStats: [{ season: "2026-27", stats: {} }] });

// Timestamps separate a fresh source update from numbers that were retained.
const runStamp = "2026-12-25T10:00:00.000Z";
const stampedPrevious = {
  id: "p1",
  seasonStats: [
    { season: "2026", stats: { passingYards: 200 }, updatedAt: "2026-01-01T00:00:00.000Z" },
    { season: "2025", stats: { passingYards: 190 }, updatedAt: "2025-06-01T00:00:00.000Z" },
  ],
};
const freshMix = preserveSeasonStats({
  currentSeason: "2026",
  currentStats: { passingYards: 320 },
  history: { "2025": { passingYards: 210 } },
  previousPlayer: stampedPrevious,
  updatedAt: runStamp,
  previousUpdatedAt: "2026-01-01T00:00:00.000Z",
});
assert.equal(freshMix.seasonStats.find((line) => line.season === "2026").updatedAt, runStamp);
assert.equal(freshMix.seasonStats.find((line) => line.season === "2025").updatedAt, runStamp);
const cachedOnly = preserveSeasonStats({
  currentSeason: "2026",
  currentStats: {},
  history: {},
  previousPlayer: stampedPrevious,
  updatedAt: runStamp,
  previousUpdatedAt: "2026-12-20T00:00:00.000Z",
});
assert.equal(
  cachedOnly.seasonStats.find((line) => line.season === "2026").updatedAt,
  "2026-01-01T00:00:00.000Z",
  "retained current-season numbers keep their original timestamp",
);
assert.equal(
  cachedOnly.seasonStats.find((line) => line.season === "2025").updatedAt,
  "2025-06-01T00:00:00.000Z",
);
const migratedStamp = preserveSeasonStats({
  currentSeason: "2026",
  currentStats: {},
  history: {},
  previousPlayer: { seasonStats: [{ season: "2026", stats: { passingYards: 200 } }] },
  updatedAt: runStamp,
  previousUpdatedAt: "2026-12-20T00:00:00.000Z",
});
assert.equal(
  migratedStamp.seasonStats[0].updatedAt,
  "2026-12-20T00:00:00.000Z",
  "an old line without its own stamp uses the previous file update time",
);
assert.equal(
  "updatedAt" in freshMix.seasonStats[0] && freshMix.seasonStats[0].updatedAt === runStamp,
  true,
);
// A zero fresh number is still fresh; a preserved empty line gets no stamp.
const zeroFresh = preserveSeasonStats({
  currentSeason: "2026-27",
  currentStats: { wrestlingFalls: 0 },
  history: {},
  previousPlayer: { seasonStats: [{ season: "2026-27", stats: {} }] },
  updatedAt: runStamp,
  previousUpdatedAt: "2026-12-20T00:00:00.000Z",
});
assert.equal(zeroFresh.seasonStats[0].updatedAt, runStamp);
const emptyCarried = preserveSeasonStats({
  currentSeason: "2026-27",
  currentStats: {},
  history: {},
  previousPlayer: { seasonStats: [{ season: "2026-27", stats: {} }] },
  updatedAt: runStamp,
  previousUpdatedAt: "2026-12-20T00:00:00.000Z",
});
assert.deepEqual(emptyCarried.seasonStats, [{ season: "2026-27", stats: {} }]);

// Old per-game yardage aliases are read into the canonical per-game key.
const unifiedOld = preserveSeasonStats({
  currentSeason: "2026",
  currentStats: { rushingYardsPerGame: 90 },
  history: {},
  previousPlayer: {
    seasonStats: [
      { season: "2026", stats: { rushingYardsPerGame: 75, rushingAveragePerGame: 80 } },
      { season: "2025", stats: { receivingAveragePerGame: 30, passingAveragePerGame: 5 } },
    ],
  },
});
assert.deepEqual(unifiedOld.stats, { rushingYardsPerGame: 90 });
assert.deepEqual(unifiedOld.seasonStats[1], {
  season: "2025",
  stats: { receivingYardsPerGame: 30, passingYardsPerGame: 5 },
});
const carriedUnified = preserveSeasonStats({
  currentSeason: "2026",
  currentStats: {},
  history: {},
  previousPlayer: {
    seasonStats: [{ season: "2026", stats: { rushingYardsPerGame: 75, rushingAveragePerGame: 80 } }],
  },
});
assert.deepEqual(carriedUnified.stats, { rushingYardsPerGame: 80 }, "old school per-game value wins over its NCAA copy");

// A new season is added above old ones without removing them.
const newSeason = preserveSeasonStats({
  currentSeason: "2027",
  currentStats: { rushingYards: 5 },
  history: { "2026": { rushingYards: 5 } },
  previousPlayer: { seasonStats: [{ season: "2026", stats: { rushingYards: 5, gamesPlayed: 11 } }] },
});
assert.deepEqual(newSeason.seasonStats.map((line) => line.season), ["2027", "2026"]);
assert.deepEqual(newSeason.seasonStats[1].stats, { rushingYards: 5, gamesPlayed: 11 });

assert.deepEqual(sortSeasonLabels(["2024-25", "2026-27", "2025-26"], "2026-27"), ["2026-27", "2025-26", "2024-25"]);
assert.deepEqual(sortSeasonLabels(["2025", "2026", "2024"], "2026"), ["2026", "2025", "2024"]);

// --- Coverage report --------------------------------------------------------
const coverage = buildStatsCoverage(
  [
    {
      id: "a",
      schoolId: "toledo",
      sportId: "football",
      stats: { passingTouchdowns: 0 },
      seasonStats: [
        { season: "2026", stats: { passingTouchdowns: 0 } },
        { season: "2025", stats: { passingYards: 50 } },
      ],
    },
    {
      id: "b",
      schoolId: "toledo",
      sportId: "football",
      stats: {},
      seasonStats: [{ season: "2026", stats: {} }],
    },
    {
      id: "c",
      schoolId: "akron",
      sportId: "wsoc",
      stats: { goals: 3 },
      seasonStats: [{ season: "2026", stats: { goals: 3 } }],
    },
  ],
  { updatedAt: "2026-12-24T20:52:55.507Z" },
);
assert.equal(coverage.totals.players, 3);
assert.equal(coverage.totals.playersWithCurrentStats, 2, "zero-only stats count as reported");
assert.equal(coverage.totals.playersWithAnyStats, 2);
assert.equal(coverage.totals.zeroValues, 1);
assert.equal(coverage.bySchoolSport.length, 2);
assert.equal(coverage.bySchoolSportSeason.find((row) => row.season === "2026" && row.sportId === "football").statValues, 1);
const coverageMarkdown = formatStatsCoverageMarkdown(coverage);
assert.match(coverageMarkdown, /Coverage by school and sport/);
assert.match(coverageMarkdown, /Coverage by season and sport/);
assert.match(coverageMarkdown, /Coverage by school, sport and season/);
assert.match(coverageMarkdown, /Toledo \| Football \| 2 \| 1 \| 1 \| 2026, 2025/);
assert.match(coverageMarkdown, /Last successful statistical update: 2026-12-24T20:52:55\.507Z/);

// --- Automated validation guards on the committed files --------------------
const teamStats = parseTeamStatsFile(
  await readFile(path.join(ROOT, "client/src/data/macTeamStats.ts"), "utf8"),
);
const players = parsePlayersFile(
  await readFile(path.join(ROOT, "server/data/macPlayers.ts"), "utf8"),
);
const committed = validateGeneratedData({ teamStats, players });
assert.equal(
  committed.ok,
  true,
  `committed generated data must pass validation: ${committed.errors.slice(0, 5).join(" | ")}`,
);
const oldPerGameKeys = ["passingAveragePerGame", "rushingAveragePerGame", "receivingAveragePerGame"];
for (const player of players) {
  const statLines = [player.stats, ...(player.seasonStats ?? []).map((line) => line.stats)];
  for (const line of statLines) {
    for (const key of oldPerGameKeys) {
      assert.equal(key in (line ?? {}), false, `${player.id} must not keep the old duplicate key ${key}`);
    }
  }
}

const cloned = () => structuredClone({ teamStats, players });
const hasError = (result, fragment) =>
  result.errors.some((error) => error.toLowerCase().includes(fragment.toLowerCase()));

// Duplicate player identity.
{
  const { teamStats: ts, players: ps } = cloned();
  const source = ps.find((player) => player.sportId === "football");
  const duplicate = structuredClone(source);
  duplicate.id = `${source.id}-duplicate`;
  ps.push(duplicate);
  const result = validateGeneratedData({ teamStats: ts, players: ps });
  assert.ok(hasError(result, "duplicates"), "duplicate athlete rows must be rejected");
}

// Duplicate roster bio id within one school and sport.
{
  const { teamStats: ts, players: ps } = cloned();
  const source = ps.find((player) => player.sportId === "football" && player.rosterBioId);
  assert.ok(source, "committed football players include a roster bio id");
  const duplicate = structuredClone(source);
  duplicate.id = `${source.id}-other`;
  duplicate.name = `${source.name} Other`;
  ps.push(duplicate);
  const result = validateGeneratedData({ teamStats: ts, players: ps });
  assert.ok(hasError(result, "shares sidearm roster bio id"), "duplicate bio ids must be rejected");
}

// Duplicate season line and current-season mismatch.
{
  const { teamStats: ts, players: ps } = cloned();
  const source = ps.find((player) => player.seasonStats.some((line) => Object.keys(line.stats).length > 0));
  source.seasonStats.push(structuredClone(source.seasonStats[0]));
  const result = validateGeneratedData({ teamStats: ts, players: ps });
  assert.ok(hasError(result, "appears more than once"), "duplicate season labels must be rejected");
}
{
  const { teamStats: ts, players: ps } = cloned();
  const source = ps.find((player) => Object.keys(player.stats).length > 0);
  const key = Object.keys(source.stats)[0];
  source.stats[key] = source.stats[key] + 1;
  const result = validateGeneratedData({ teamStats: ts, players: ps });
  assert.ok(hasError(result, "does not match the first season line"), "current stats mismatch must be rejected");
}

// Wrong player association: copying one athlete's stat line to another.
{
  const { teamStats: ts, players: ps } = cloned();
  const byGroup = new Map();
  let target = null;
  for (const player of ps) {
    for (const line of player.seasonStats) {
      const numbers = Object.entries(line.stats).filter(([, value]) => typeof value === "number" && Number.isFinite(value));
      if (numbers.length < 4 || numbers.every(([, value]) => value === 0)) continue;
      const key = `${player.schoolId}|${player.sportId}|${line.season}`;
      const previous = byGroup.get(key);
      if (previous && previous.id !== player.id) {
        // Copy the first athlete's line onto the second athlete and keep the
        // second athlete's current stats consistent so only the duplicate-stat
        // association rule is under test.
        const first = previous;
        const firstLine = first.seasonStats.find((item) => item.season === line.season);
        line.stats = structuredClone(firstLine.stats);
        if (player.seasonStats[0].season === line.season) player.stats = structuredClone(firstLine.stats);
        target = { first, second: player, season: line.season };
        break;
      }
      byGroup.set(key, player);
    }
    if (target) break;
  }
  assert.ok(target, "fixture needs two athletes with stats in one school/sport/season");
  const result = validateGeneratedData({ teamStats: ts, players: ps });
  assert.ok(
    result.warnings.some((warning) => warning.toLowerCase().includes("wrong athlete association")),
    "identical stat lines for two athletes must be flagged for review",
  );
  assert.equal(
    hasError(result, "possible wrong player association"),
    false,
    "a real identical backup stat line must not block a valid import",
  );
}

// Coverage floor: leaderboard-only numbers (the old 325 players) fail.
{
  const { teamStats: ts, players: ps } = cloned();
  let kept = 0;
  for (const player of ps) {
    if (Object.keys(player.stats).length > 0 && kept < 325) {
      kept += 1;
      continue;
    }
    player.stats = {};
    player.seasonStats = player.seasonStats.slice(0, 1).map((line) => ({ season: line.season, stats: {} }));
  }
  const result = validateGeneratedData({ teamStats: ts, players: ps });
  assert.equal(result.ok, false);
  assert.ok(hasError(result, "only 325 players have statistics"), "coverage floor must stop a return to 325");
}

// Significant drop against previously verified data for one school/sport.
{
  const { teamStats: ts, players: ps } = cloned();
  const groupCounts = new Map();
  for (const player of ps) {
    if (buildStatsCoverage([player]).totals.playersWithAnyStats === 0) continue;
    const key = `${player.schoolId}|${player.sportId}`;
    groupCounts.set(key, (groupCounts.get(key) ?? 0) + 1);
  }
  const [largestGroup] = [...groupCounts.entries()].sort((a, b) => b[1] - a[1]);
  const [schoolId, sportId] = largestGroup[0].split("|");
  for (const player of ps) {
    if (player.schoolId !== schoolId || player.sportId !== sportId) continue;
    player.stats = {};
    player.seasonStats = player.seasonStats.slice(0, 1).map((line) => ({ season: line.season, stats: {} }));
  }
  const result = validateGeneratedData({ teamStats: ts, players: ps, previous: { teamStats, players } });
  assert.equal(result.ok, false);
  assert.ok(
    hasError(result, `school/sport "${schoolId}/${sportId}" dropped`),
    "a large drop for one school/sport must be rejected against previous data",
  );
}

// --- Supplemental sports: SwimCloud, Road to Nationals, golf -------------
// A missing swim time is absent; a real time is kept and improved on merge.
assert.equal(swimStatKeyForEvent(100, 1, "Y"), "swim100FreeSeconds");
assert.equal(swimStatKeyForEvent(100, 1, "M"), null, "meter times are not mixed into yard stats");
const swimEvent = SWIM_EVENTS.find((entry) => entry.key === "swim100FreeSeconds");
const swimFirst = parseSwimcloudTopTimes(
  [
    {
      swimmer_id: 7,
      swimmer: { display_name: "Jane Doe" },
      eventtime: "52.34",
      eventdistance: 100,
      eventstroke: 1,
      eventcourse: "Y",
    },
  ],
  swimEvent,
);
assert.equal(swimFirst.get("swimmer:7").stats.swim100FreeSeconds, 52.34);
const swimMerged = mergeSwimcloudEntries(
  swimFirst,
  parseSwimcloudTopTimes(
    [
      {
        swimmer_id: 7,
        swimmer: { display_name: "Jane Doe" },
        eventtime: "51.90",
        eventdistance: 100,
        eventstroke: 1,
        eventcourse: "Y",
      },
      {
        swimmer_id: 8,
        swimmer: { display_name: "No Time" },
        eventtime: "-",
        eventdistance: 100,
        eventstroke: 1,
        eventcourse: "Y",
      },
    ],
    swimEvent,
  ),
);
assert.equal(swimMerged.get("swimmer:7").stats.swim100FreeSeconds, 51.9);
assert.equal(swimMerged.has("swimmer:8"), false, "missing swim time is not a zero");

// Gymnastics: null routines are omitted, a reported 0 stays 0, and team score
// placeholders before the season do not become averages.
const gymStats = summarizeGymnastMeets([
  { vault: 9.8, bars: null, beam: 0, floor: 9.7, all_around: null },
]);
assert.equal(gymStats.gymVaultAverage, 9.8);
assert.equal(gymStats.gymBeamAverage, 0, "a real zero is preserved");
assert.equal("gymBarsAverage" in gymStats, false, "a null routine is missing, not zero");
assert.equal("gymAllAroundAverage" in gymStats, false);
assert.equal(gymStats.gymMeets, 1);
const gymTeam = summarizeTeamDashboard({
  meets: [{ team_score: "195.2250" }, { team_score: "0" }],
  ranks: { team: "12", vault: "0" },
});
assert.equal(gymTeam.gymTeamAverage, 195.225);
assert.equal(gymTeam.gymMeets, 1, "zero team-score placeholders do not count as meets");
assert.equal(gymTeam.gymTeamRank, 12);
assert.equal("gymVaultRank" in gymTeam, false, "rank 0 is a placeholder, not a real rank");

// Golf: scheduled events do not count; completed events with no team score
// keep their finish only when printed.
assert.deepEqual(
  summarizeGolfTeamSchedule([
    { date: "2026-09-14", eventName: "Fall Classic", status: "scheduled", teamPlace: null },
  ]),
  {},
  "unplayed tournaments are not counted",
);
const golfTeam = summarizeGolfTeamSchedule([
  { date: "2026-09-14", eventName: "Fall Classic", status: "completed", teamPlace: 2, teamScore: 850 },
  { date: "2026-09-15", eventName: "Fall Classic", status: "completed", teamPlace: 2, teamScore: 850 },
  { date: "2026-10-01", eventName: "No Score Event", status: "completed", teamPlace: null, teamScore: null },
]);
assert.equal(golfTeam.golfEvents, 2, "multi-day tournament rows merge into one event");
assert.equal(golfTeam.golfBestFinish, 2);
assert.equal(golfTeam.golfTopFiveFinishes, 1);
assert.equal(golfTeam.golfWins, 0, "no win is counted when the best finish is second");
assert.deepEqual(golfPlayerStatsToStatKeys({ roundsPlayed: 3, scoringAverage: 72, lowRound: 71 }), {
  golfRoundsPlayed: 3,
  golfScoringAverage: 72,
  golfLowRound: 71,
});

const summary = buildStatsCoverage(players);
console.log(
  `Statistics ingestion checks passed: parser/matching/preservation fixtures, real zero vs unavailable, ` +
    `coverage report, and validation guards. Committed data: ${summary.totals.players} players, ` +
    `${summary.totals.playersWithCurrentStats} with current-season stats, ` +
    `${summary.totals.playersWithAnyStats} with stats in any season, ` +
    `${summary.bySport.filter((sport) => sport.anyWithStats > 0).length} sports covered.`,
);
