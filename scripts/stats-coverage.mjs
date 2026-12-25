#!/usr/bin/env node
/**
 * Write docs/stats-coverage.md from the committed player data.
 *
 * Usage:
 *   node scripts/stats-coverage.mjs            write the Markdown report
 *   node scripts/stats-coverage.mjs --json     print the raw coverage JSON
 *   node scripts/stats-coverage.mjs --check    compare the committed report with
 *                                              fresh output (exit 1 when stale)
 */

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parsePlayersFile } from "./lib/generatedDataValidation.mjs";
import { buildStatsCoverage, formatStatsCoverageMarkdown } from "./lib/statsCoverage.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PLAYERS_FILE = path.join(ROOT, "server/data/macPlayers.ts");
const REPORT_FILE = path.join(ROOT, "docs/stats-coverage.md");

async function main() {
  const args = new Set(process.argv.slice(2));
  const source = await readFile(PLAYERS_FILE, "utf8");
  const players = parsePlayersFile(source);
  const updatedMatch = source.match(/export const macPlayersUpdatedAt = ("(?:[^"\\]|\\.)*")/);
  let updatedAt = null;
  if (updatedMatch) {
    try {
      updatedAt = JSON.parse(updatedMatch[1]);
    } catch {
      updatedAt = null;
    }
  }

  const coverage = buildStatsCoverage(players, { updatedAt });
  if (args.has("--json")) {
    console.log(JSON.stringify(coverage, null, 2));
    return;
  }

  // Keep the report timestamp from the last generation when the numbers match,
  // so a --check run does not flag a date-only difference.
  const existing = await readFile(REPORT_FILE, "utf8").catch(() => "");
  const existingGenerated = existing.match(/^Generated: (.+)$/m)?.[1];
  if (existingGenerated) coverage.generatedAt = existingGenerated;
  const markdown = formatStatsCoverageMarkdown(coverage);

  if (args.has("--check")) {
    if (existing !== markdown) {
      console.error("docs/stats-coverage.md is out of date. Run npm run stats:coverage.");
      process.exitCode = 1;
      return;
    }
    console.log("docs/stats-coverage.md matches the committed player statistics.");
    return;
  }

  await writeFile(REPORT_FILE, markdown);
  console.log(
    `Wrote docs/stats-coverage.md: ${coverage.totals.players} players, ` +
      `${coverage.totals.playersWithCurrentStats} with current-season stats, ` +
      `${coverage.totals.playersWithAnyStats} with stats in any season.`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
