/**
 * Statistics presentation checks.
 *
 * - Categories are sport-specific; baseball never gets a Yardage category.
 * - Empty categories and missing values are omitted, never shown as zero.
 * - Season and last successful data update are present for every team block.
 */

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  buildStatEntries,
  formatDataUpdateTime,
  formatSeason,
  formatStatValue,
  getTeamStatGroups,
  latestUpdateTime,
  statLabel,
} from "../shared/statPresentation";
import { parseTeamStatsFile, parsePlayersFile } from "./lib/generatedDataValidation.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");

// Missing values are null, not zero.
assert.equal(formatStatValue("battingAverage", undefined), null);
assert.equal(formatStatValue("homeRuns", Number.NaN), null);
assert.equal(formatStatValue("homeRuns", null), null);
assert.deepEqual(buildStatEntries({ homeRuns: undefined, hits: null }), []);
assert.deepEqual(getTeamStatGroups("baseball", { battingAverage: undefined, hits: null }), []);

// A real zero still shows as zero.
assert.equal(formatStatValue("homeRuns", 0), "0");
assert.equal(formatStatValue("battingAverage", 0.28), ".280");
assert.equal(formatStatValue("onBasePercentage", 40.4), "40.4%");
assert.equal(formatStatValue("earnedRunAverage", 3.456), "3.46");
assert.equal(formatStatValue("pointsPerGame", 12), "12.0");
assert.equal(formatStatValue("wins", 20), "20");
assert.equal(statLabel("runsBattedIn"), "Runs Batted In");

// Sport-specific grouping.
const baseball = getTeamStatGroups("baseball", {
  wins: 20,
  losses: 34,
  conferenceWins: 11,
  conferenceLosses: 22,
  winPercentage: 37,
  battingAverage: 0.28,
  homeRuns: 55,
  earnedRunAverage: 7.99,
  whip: 1.91,
  fieldingPercentage: 96.3,
});
assert.deepEqual(
  baseball.map((group) => group.label),
  ["Record", "Batting", "Pitching", "Fielding"],
);
assert.equal(
  baseball.some((group) => /yardage|offense/i.test(group.label)),
  false,
  "baseball must not show a Yardage or football category",
);

const baseballWithPitchingOnly = getTeamStatGroups("baseball", { earnedRunAverage: 3.2 });
assert.deepEqual(
  baseballWithPitchingOnly.map((group) => group.label),
  ["Pitching"],
  "empty categories must be hidden",
);

const football = getTeamStatGroups("football", {
  wins: 8,
  losses: 4,
  scoringOffense: 31.2,
  totalOffense: 412.5,
  scoringDefense: 21.4,
  netPunting: 39.2,
});
assert.deepEqual(
  football.map((group) => group.label),
  ["Record", "Offense", "Defense", "Special Teams"],
);

const unknown = getTeamStatGroups("mten", { wins: 10, conferenceWins: 4, newStat: 12 });
assert.deepEqual(
  unknown.map((group) => group.label),
  ["Record", "Other"],
  "unexpected keys are kept under Other, not dropped",
);
assert.equal(statLabel("newStat"), "New Stat");

assert.equal(formatSeason("2026-27"), "2026-27 season");
assert.equal(formatSeason(undefined), "");
assert.ok(formatDataUpdateTime("2026-12-24T02:25:27.537Z").length > 0);
assert.equal(formatDataUpdateTime("not-a-date"), "");
assert.equal(
  latestUpdateTime(["2026-12-24T01:00:00.000Z", null, "2026-12-24T03:00:00.000Z"]),
  "2026-12-24T03:00:00.000Z",
);
assert.equal(latestUpdateTime([null, undefined, ""]), null);

// Committed team stats: every block has a season and update time, every finite
// number lands in a category, and no block shows an irrelevant category.
const teamStats = parseTeamStatsFile(
  await readFile(path.join(ROOT, "client/src/data/macTeamStats.ts"), "utf8"),
);
assert.ok(teamStats.length >= 90, "team stat blocks are present");
for (const block of teamStats) {
  assert.ok(block.season, `${block.id} must identify its season`);
  assert.ok(
    formatDataUpdateTime(block.lastUpdated).length > 0,
    `${block.id} must identify its last successful data update`,
  );
  const groups = getTeamStatGroups(block.sportId, block.stats);
  assert.ok(groups.length > 0, `${block.id} must show at least one category`);
  const labels = groups.map((group) => group.label);
  assert.equal(
    labels.some((label) => /yardage/i.test(label)),
    false,
    `${block.id} must not show a Yardage category`,
  );
  const shownKeys = groups.flatMap((group) => group.entries.map((entry) => entry.key));
  const numericKeys = Object.keys(block.stats).filter((key) => Number.isFinite(block.stats[key]));
  assert.deepEqual(
    [...shownKeys].sort(),
    [...numericKeys].sort(),
    `${block.id} must show every reported number exactly once`,
  );
  for (const group of groups) {
    for (const entry of group.entries) {
      assert.ok(entry.formatted.length > 0, `${block.id}.${entry.key} needs a display value`);
    }
  }
  if (block.sportId === "baseball" || block.sportId === "softball") {
    assert.equal(
      labels.some((label) => /offense|defense|yardage/i.test(label) && !/defense & goalkeeping/i.test(label)),
      false,
      `${block.id} must use baseball categories`,
    );
  }
}

// Player stat keys are formatted and missing entries are skipped.
const players = parsePlayersFile(await readFile(path.join(ROOT, "server/data/macPlayers.ts"), "utf8"));
let checkedPlayers = 0;
for (const player of players) {
  for (const line of player.seasonStats ?? []) {
    const entries = buildStatEntries(line.stats);
    assert.equal(
      entries.length,
      Object.values(line.stats ?? {}).filter((value) => typeof value === "number" && Number.isFinite(value)).length,
      `${player.id} season ${line.season} must not add or drop values`,
    );
    for (const entry of entries) {
      assert.ok(entry.label.length > 0);
      assert.ok(entry.formatted.length > 0);
    }
  }
  checkedPlayers += 1;
  if (checkedPlayers >= 60) break;
}

console.log(
  `Statistics presentation checks passed: ${teamStats.length} team blocks use sport-specific categories, ` +
    `season and update time; missing values are omitted; ${checkedPlayers} player stat lines checked.`,
);
