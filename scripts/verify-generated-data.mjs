#!/usr/bin/env node
/**
 * Static check of the committed generated MAC statistics files.
 *
 *   node scripts/verify-generated-data.mjs
 *
 * Reads client/src/data/macTeamStats.ts and server/data/macPlayers.ts and
 * checks structure, coverage and minimum counts. Run in CI and by the data
 * refresh workflow before it commits. The fetch script runs the same checks,
 * plus a comparison against the existing files, before it writes anything.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  parsePlayersFile,
  parseTeamStatsFile,
  validateGeneratedData,
} from "./lib/generatedDataValidation.mjs";
import {
  carryForwardVerifiedPlayers,
  hasRecordedPlayerStats,
} from "./lib/playerHistory.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const TEAM_STATS_FILE = path.join(ROOT, "client/src/data/macTeamStats.ts");
const PLAYERS_FILE = path.join(ROOT, "server/data/macPlayers.ts");

async function main() {
  const errors = [];
  let teamStats = null;
  let players = null;

  for (const [file, parser, assign] of [
    [TEAM_STATS_FILE, parseTeamStatsFile, (value) => (teamStats = value)],
    [PLAYERS_FILE, parsePlayersFile, (value) => (players = value)],
  ]) {
    try {
      const text = await readFile(file, "utf8");
      assign(parser(text));
    } catch (error) {
      errors.push(`${path.relative(ROOT, file)} could not be read: ${error.message}`);
    }
  }

  if (errors.length > 0) {
    for (const error of errors) console.error(`ERROR: ${error}`);
    process.exit(1);
  }

  const result = validateGeneratedData({ teamStats, players });
  for (const warning of result.warnings) console.warn(`WARN: ${warning}`);
  if (!result.ok) {
    console.error(`Generated data check failed with ${result.errors.length} error(s):`);
    for (const error of result.errors) console.error(`ERROR: ${error}`);
    process.exit(1);
  }

  console.log(
    `Generated data check passed: ${result.counts.teamStats} team stat blocks across ` +
      `${Object.keys(result.counts.teamStatsBySport).length} sports and ` +
      `${result.counts.players} players across ` +
      `${Object.keys(result.counts.playersBySport).length} sports; ` +
      `${result.counts.playersWithCurrentStats} players have current-season individual stats, ` +
      `${result.counts.playersWithAnyStats} have stats in any season.`,
  );

  // Regression checks for the overwrite guard. These use the committed rows as
  // both sides, then remove one group, and must fail the comparison.
  const guardFailures = [];
  const previous = { teamStats, players };
  const same = validateGeneratedData({ teamStats, players, previous });
  if (!same.ok) guardFailures.push("unchanged data should pass against itself");

  const noAkronFootball = players.filter(
    (player) => !(player.schoolId === "akron" && player.sportId === "football"),
  );
  const droppedPlayers = validateGeneratedData({ teamStats, players: noAkronFootball, previous });
  if (!droppedPlayers.errors.some((error) => error.includes('school/sport "akron/football"'))) {
    guardFailures.push("dropping one school/sport player group should fail validation");
  }

  const droppedBlock = validateGeneratedData({ teamStats: teamStats.slice(1), players, previous });
  if (!droppedBlock.errors.some((error) => error.includes("macTeamStats school/sport"))) {
    guardFailures.push("dropping one team stat block should fail validation");
  }

  const noVolleyball = players.filter((player) => player.sportId !== "wvball");
  const droppedSport = validateGeneratedData({ teamStats, players: noVolleyball, previous });
  if (droppedSport.ok) guardFailures.push("dropping one sport's players should fail validation");

  // Historical statistics guard: dropping a player with recorded stats must
  // fail, even when their current roster row disappeared. A roster-only row
  // with no statistics may leave when the current roster changes.
  const statPlayer = players.find((player) => hasRecordedPlayerStats(player));
  const noStatsPlayer = players.find((player) => !hasRecordedPlayerStats(player));
  if (!statPlayer) {
    guardFailures.push("expected at least one player with recorded statistics");
  } else {
    const droppedStats = validateGeneratedData({
      teamStats,
      players: players.filter((player) => player.id !== statPlayer.id),
      previous,
    });
    if (
      !droppedStats.errors.some(
        (error) => error.includes(statPlayer.id) && error.includes("recorded statistics"),
      )
    ) {
      guardFailures.push("dropping a player with recorded statistics should fail validation");
    }
  }
  if (noStatsPlayer) {
    const droppedRosterOnly = validateGeneratedData({
      teamStats,
      players: players.filter((player) => player.id !== noStatsPlayer.id),
      previous,
    });
    if (!droppedRosterOnly.ok) {
      guardFailures.push("a roster-only player with no statistics should be allowed to leave");
    }
  }

  // Roster-change simulation for the carry-forward helper: a stat-bearing
  // athlete missing from the current roster is carried with verified season
  // lines, a never-statted row is dropped, and an athlete still on the roster
  // is not duplicated.
  const currentMap = new Map([
    ["toledo-football-current", { id: "toledo-football-current", schoolId: "toledo", sportId: "football", name: "Current Player", stats: {}, seasonStats: [{ season: "2026", stats: {} }] }],
    ["toledo-football-stats", { id: "toledo-football-stats", schoolId: "toledo", sportId: "football", name: "Stats Player", stats: { gamesPlayed: 1 }, seasonStats: [{ season: "2026", stats: { gamesPlayed: 1 } }] }],
  ]);
  const carried = carryForwardVerifiedPlayers(currentMap, [
    { id: "toledo-football-current", schoolId: "toledo", sportId: "football", name: "Current Player", stats: { gamesPlayed: 2 }, seasonStats: [{ season: "2026", stats: { gamesPlayed: 2 } }] },
    { id: "toledo-football-stats", schoolId: "toledo", sportId: "football", name: "Stats Player", stats: { gamesPlayed: 1 }, seasonStats: [{ season: "2026", stats: { gamesPlayed: 1 } }] },
    { id: "toledo-football-departed", schoolId: "toledo", sportId: "football", name: "Departed Veteran", stats: { gamesPlayed: 12 }, seasonStats: [{ season: "2026", stats: { gamesPlayed: 12 } }, { season: "2025", stats: { gamesPlayed: 10 }, updatedAt: "2026-12-29T00:00:00.000Z" }] },
    { id: "toledo-football-rosteronly", schoolId: "toledo", sportId: "football", name: "Roster Only", stats: {}, seasonStats: [{ season: "2026", stats: {} }] },
  ], { schoolId: "toledo", sportId: "football", fallbackSeason: "2026", keyFor: (player) => `${player.schoolId}:${player.name}` });
  if (carried.length !== 1 || carried[0].id !== "toledo-football-departed" || carried[0].seasonStats.length !== 2) {
    guardFailures.push("carry-forward should keep only the departed stat-bearing player with all season lines");
  }
  if (currentMap.size !== 3) {
    guardFailures.push("carry-forward should add one row and not duplicate athletes still on the roster");
  }

  if (guardFailures.length > 0) {
    console.error("Overwrite guard check failed:");
    for (const failure of guardFailures) console.error(`ERROR: ${failure}`);
    process.exit(1);
  }
  console.log("Overwrite guard checks passed: school/sport drops are rejected.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
