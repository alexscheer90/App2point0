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
  parseSidearmSeason,
  preserveSeasonStats,
  sortSeasonLabels,
} from "./lib/sidearmStatsParsing.mjs";
import {
  buildStatsCoverage,
  formatStatsCoverageMarkdown,
} from "./lib/statsCoverage.mjs";
import {
  parsePlayersFile,
  parseTeamStatsFile,
  validateGeneratedData,
} from "./lib/generatedDataValidation.mjs";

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
    { playerName: "Doe, Jane", playerUniform: "12", playerRosterBioId: "1001", attempts: 4, yards: 22 },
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

const summary = buildStatsCoverage(players);
console.log(
  `Statistics ingestion checks passed: parser/matching/preservation fixtures, real zero vs unavailable, ` +
    `coverage report, and validation guards. Committed data: ${summary.totals.players} players, ` +
    `${summary.totals.playersWithCurrentStats} with current-season stats, ` +
    `${summary.totals.playersWithAnyStats} with stats in any season, ` +
    `${summary.bySport.filter((sport) => sport.anyWithStats > 0).length} sports covered.`,
);
