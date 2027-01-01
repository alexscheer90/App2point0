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
  getPlayerStatGroups,
  getPlayerStatSortKeys,
  getTeamStatGroups,
  latestUpdateTime,
  sortPlayersByStat,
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

// Sport-specific player categories: every reported number lands once, real
// zeros stay visible, and unknown keys are kept under Other.
const footballGroups = getPlayerStatGroups("football", {
  passingYards: 250,
  passingTouchdowns: 0,
  rushingAttempts: 5,
  defensiveTotal: 3,
  gamesPlayed: 2,
});
assert.deepEqual(
  footballGroups.map((group) => group.label),
  ["Passing", "Rushing", "Defense", "Games"],
  "football player categories follow the school stat page sections",
);
assert.equal(
  footballGroups[0].entries.find((entry) => entry.key === "passingTouchdowns")?.formatted,
  "0",
  "a real zero is shown as 0, not omitted",
);
assert.equal(
  footballGroups[0].entries.some((entry) => entry.key === "passingInterceptions"),
  false,
  "an unavailable stat is not shown",
);

const baseballGroups = getPlayerStatGroups("baseball", {
  homeRuns: 0,
  hits: 3,
  pitchingStrikeouts: 10,
  fieldingPercentage: 98.5,
});
assert.deepEqual(
  baseballGroups.map((group) => group.label),
  ["Batting", "Pitching", "Fielding"],
);
assert.equal(baseballGroups[0].entries.find((entry) => entry.key === "homeRuns")?.formatted, "0");
assert.equal(statLabel("pitchingStrikeouts"), "Pitching Strikeouts");

const unknownPlayerGroup = getPlayerStatGroups("wsoc", { goals: 2, newThing: 4 });
assert.deepEqual(unknownPlayerGroup.map((group) => group.label), ["Attack", "Other"]);
assert.equal(unknownPlayerGroup[1].entries[0].key, "newThing");
assert.deepEqual(getPlayerStatGroups("gym", { wins: 3 }), [
  { id: "other", label: "Other", entries: [{ key: "wins", label: "Wins", value: 3, formatted: "3" }] },
], "unknown gymnastics keys stay under Other");

// New non-revenue sports: formatting, labels and groups.
assert.equal(formatStatValue("swim100FreeSeconds", 52.346), "52.35");
assert.equal(formatStatValue("swim400FreeRelaySeconds", 212.37), "3:32.37");
assert.equal(formatStatValue("swim1MeterDivingPoints", 245.305), "245.31");
assert.equal(formatStatValue("track60mSeconds", 6.85), "6.85");
assert.equal(formatStatValue("track800mSeconds", 125.678), "2:05.68");
assert.equal(formatStatValue("trackHighJumpMeters", 1.93), "1.93 m");
assert.equal(formatStatValue("trackHeptathlonPoints", 5123.4), "5123 pts");
assert.equal(formatStatValue("xc6kSeconds", 1230.5), "20:30.50");
assert.equal(formatStatValue("golfScoringAverage", 71.236), "71.24");
assert.equal(formatStatValue("golfLowRound", 68), "68");
assert.equal(formatStatValue("gymVaultAverage", 9.71234), "9.712");
assert.equal(formatStatValue("gymTeamHigh", 195.975), "195.975");
assert.equal(statLabel("swim100BackSeconds"), "100 Back");
assert.equal(statLabel("golfScoringAverage"), "Scoring Average");
assert.equal(statLabel("gymBarsHigh"), "Bars High");
assert.deepEqual(
  getPlayerStatGroups("wswim", {
    swim50FreeSeconds: 23.4,
    swim100BackSeconds: 55.1,
    swim100BreastSeconds: 62.3,
    swim100FlySeconds: 54.2,
    swim1MeterDivingPoints: 250.1,
  }).map((group) => group.label),
  ["Freestyle", "Backstroke", "Breaststroke", "Butterfly & IM", "Diving"],
);
assert.deepEqual(
  getPlayerStatGroups("track", {
    track60mSeconds: 6.8,
    trackHighJumpMeters: 2.1,
    trackHeptathlonPoints: 5000,
  }).map((group) => group.label),
  ["Track Events", "Field Events", "Combined Events"],
);
assert.deepEqual(
  getPlayerStatGroups("gym", { gymVaultAverage: 9.8, gymBarsHigh: 9.9, gymMeets: 5 }).map(
    (group) => group.label,
  ),
  ["Vault", "Uneven Bars", "Meets"],
);
assert.deepEqual(
  getPlayerStatGroups("mgolf", { golfScoringAverage: 72.1, golfLowRound: 68 }).map(
    (group) => group.label,
  ),
  ["Scoring"],
);
assert.deepEqual(
  getTeamStatGroups("wswim", {
    conferenceWins: 2,
    conferenceLosses: 1,
    swim200FreeRelaySeconds: 101.2,
  }).map((group) => group.label),
  ["Record", "Relays"],
);
assert.deepEqual(
  getTeamStatGroups("gym", { gymTeamAverage: 195.2, gymTeamRank: 12 }).map(
    (group) => group.label,
  ),
  ["Season Totals", "Rankings"],
);
assert.deepEqual(
  getTeamStatGroups("xc", { xcMen8kTeamPlace: 3, xcMen8kTeamScore: 88 }).map(
    (group) => group.label,
  ),
  ["Championship Results"],
);

// Wrestling PDF stats and tennis cumulative stats have their own groups and labels.
const wrestlingGroups = getPlayerStatGroups("wrestling", {
  wrestlingOverallWins: 8,
  wrestlingOverallLosses: 6,
  wrestlingWinPercentage: 57.1,
  wrestlingFalls: 3,
  wrestlingTechnicalFalls: 1,
  wrestlingMajorDecisions: 3,
  wrestlingTakedowns: 10,
  wrestlingEscapes: 15,
});
assert.deepEqual(wrestlingGroups.map((group) => group.label), ["Record", "Wins by Type", "Match Stats"]);
assert.equal(
  wrestlingGroups[0].entries.find((entry) => entry.key === "wrestlingWinPercentage")?.formatted,
  "57.1%",
);
assert.equal(statLabel("wrestlingTechnicalFalls"), "Technical Falls");

const tennisGroups = getPlayerStatGroups("wten", {
  singlesOverallWins: 10,
  singlesOverallLosses: 2,
  singlesWinPercentage: 83.3,
  doublesOverallWins: 8,
  doublesOverallLosses: 4,
  doublesWinPercentage: 66.7,
});
assert.deepEqual(tennisGroups.map((group) => group.label), ["Singles", "Doubles"]);
assert.equal(
  tennisGroups[0].entries.find((entry) => entry.key === "singlesOverallWins")?.label,
  "Singles Overall Wins",
);
assert.equal(
  tennisGroups[1].entries.find((entry) => entry.key === "doublesWinPercentage")?.formatted,
  "66.7%",
);
assert.deepEqual(getPlayerStatGroups("football", {}), []);

// Sport-specific sorting: reported values sort first, missing values stay last
// and are never treated as zero; real zeros sort as numbers.
const sortable = [
  { id: "a", stats: { passingYards: 0 } },
  { id: "b", stats: {} },
  { id: "c", stats: { passingYards: 50 } },
  { id: "d", stats: { passingYards: 0 } },
];
assert.deepEqual(sortPlayersByStat(sortable, "passingYards", "desc").map((player) => player.id), [
  "c",
  "a",
  "d",
  "b",
]);
assert.deepEqual(sortPlayersByStat(sortable, "passingYards", "asc").map((player) => player.id), [
  "a",
  "d",
  "c",
  "b",
]);
assert.deepEqual(
  getPlayerStatSortKeys("football", [
    { stats: { gamesPlayed: 2, passingYards: 250, rushingAttempts: 5, unknownStat: 1 } },
  ]).map((option) => option.key),
  ["passingYards", "rushingAttempts", "gamesPlayed", "unknownStat"],
);

let checkedPlayers = 0;
let checkedSeasonLines = 0;
let checkedStatValues = 0;
for (const player of players) {
  const numericKeys = Object.keys(player.stats ?? {}).filter((key) =>
    Number.isFinite(player.stats[key]),
  );
  const groups = getPlayerStatGroups(player.sportId, player.stats);
  const shownKeys = groups.flatMap((group) => group.entries.map((entry) => entry.key));
  assert.deepEqual(
    [...shownKeys].sort(),
    [...numericKeys].sort(),
    `${player.id} must group every reported current stat exactly once`,
  );
  for (const season of player.seasonStats ?? []) {
    const entries = buildStatEntries(season.stats);
    const seasonNumericCount = Object.values(season.stats ?? {}).filter(
      (value) => typeof value === "number" && Number.isFinite(value),
    ).length;
    assert.equal(
      entries.length,
      seasonNumericCount,
      `${player.id} season ${season.season} must not add or drop values`,
    );
    for (const entry of entries) {
      assert.ok(entry.label.length > 0);
      assert.ok(entry.formatted.length > 0);
    }
    if (entries.length > 0) {
      assert.ok(
        formatDataUpdateTime(season.updatedAt).length > 0,
        `${player.id} season ${season.season} must record when its source last updated it`,
      );
    }
    if (checkedPlayers < 120) {
      const seasonGroups = getPlayerStatGroups(player.sportId, season.stats);
      const seasonShown = seasonGroups.flatMap((group) => group.entries.map((entry) => entry.key));
      const seasonKeys = Object.keys(season.stats ?? {}).filter((key) => Number.isFinite(season.stats[key]));
      assert.deepEqual(
        [...seasonShown].sort(),
        [...seasonKeys].sort(),
        `${player.id} season ${season.season} must group every reported value exactly once`,
      );
      checkedSeasonLines += 1;
      checkedStatValues += entries.length;
    }
  }
  checkedPlayers += 1;
}

// The committed data includes the specialized wrestling and tennis imports.
const wrestlingWithStats = players.filter(
  (player) => player.sportId === "wrestling" && getPlayerStatGroups(player.sportId, player.stats).length > 0,
);
const tennisWithStats = players.filter(
  (player) =>
    (player.sportId === "mten" || player.sportId === "wten") &&
    (player.seasonStats ?? []).some((line) => Object.keys(line.stats ?? {}).length > 0),
);
assert.ok(wrestlingWithStats.length > 0, "committed wrestling data includes imported school PDF statistics");
assert.ok(tennisWithStats.length > 0, "committed tennis data includes cumulative school statistics");
assert.ok(
  players.some((player) => player.sportId === "wrestling" && player.schoolId === "ohio" && (player.seasonStats ?? []).some((line) => line.season === "2025-26" && Object.keys(line.stats ?? {}).length > 0)),
  "Ohio's 2025-26 wrestling PDF is stored under its own season",
);

// Committed football players sort by a real stat with missing values last.
const footballPlayers = players.filter((player) => player.sportId === "football");
const footballSortKeys = getPlayerStatSortKeys("football", footballPlayers);
assert.ok(footballSortKeys.some((option) => option.key === "passingYards"));
const sortedPassing = sortPlayersByStat(footballPlayers, "passingYards", "desc");
let seenMissing = false;
let previousValue = Number.POSITIVE_INFINITY;
for (const player of sortedPassing) {
  const raw = player.stats?.passingYards;
  const value = typeof raw === "number" && Number.isFinite(raw) ? raw : null;
  if (value === null) {
    seenMissing = true;
    continue;
  }
  assert.equal(seenMissing, false, "players without passing yards must sort after reported values");
  assert.ok(value <= previousValue, "passing yards must sort high to low");
  previousValue = value;
}
assert.ok(seenMissing, "some football players have no passing yards and sort last");

console.log(
  `Statistics presentation checks passed: ${teamStats.length} team blocks use sport-specific categories, ` +
    `season and update time; missing values are omitted; player sport groups and stat sorting checked; ` +
    `${checkedPlayers} players, ${checkedSeasonLines} detailed season lines, ${checkedStatValues} stat values checked.`,
);
