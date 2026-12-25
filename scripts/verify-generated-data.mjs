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
