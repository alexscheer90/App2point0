#!/usr/bin/env node
/**
 * Roster ingestion regression checks.
 *
 * Guards against coaches and support staff being stored as athletes:
 * - next-gen Sidearm cards with coach/staff bio links are skipped;
 * - legacy Sidearm roster markup skips coach/staff links;
 * - the generated-data validator rejects staff rows and known staff names;
 * - the committed player file contains no staff rows.
 *
 * Run with: node scripts/verify-roster-ingestion.mjs
 */

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  isTeamImpactMember,
  parseLegacyRoster,
  parseNextGenRoster,
  playersFromSidearmRoster,
  toClass,
} from "./lib/rosterParsing.mjs";
import {
  isKnownStaffPlayer,
  isTeamImpactRow,
  looksLikeStaffRow,
  parsePlayersFile,
  validateGeneratedData,
} from "./lib/generatedDataValidation.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");

function nextGenCard({ name, ariaSuffix = "", bioPath, rows = [], image = "https://example.invalid/head.jpg" }) {
  const fields = rows
    .map(([label, value]) => `<div class="sidearm-roster-player-${label}">${label}</div><div>${value}</div>`)
    .join("");
  return `
    <section data-test-id="s-person-card-list__root">
      <a href="/sports/mens-basketball/${bioPath}" aria-label="${name}${ariaSuffix} full bio">
        <img src="${image}" alt="${name}">
      </a>
      <div class="sidearm-roster-player-name">${name}</div>
      ${fields}
    </section>`;
}

const athlete1 = nextGenCard({
  name: "Jane O&#39;Doe",
  ariaSuffix: " jersey number 12",
  bioPath: "roster/jane-odoe/1001",
  rows: [
    ["Jersey Number", "12"],
    ["Position", "G"],
    ["Academic Year", "Sophomore"],
    ["Height", "5' 8''"],
    ["Hometown", "Toledo, Ohio"],
    ["Last School", "Toledo Central Catholic"],
  ],
});
const athlete2 = nextGenCard({
  name: "Alex  Smith",
  ariaSuffix: " jersey number 3",
  bioPath: "roster/alex-smith/1002",
  rows: [
    ["Jersey Number", "3"],
    ["Position", "F"],
    ["Academic Year", "Redshirt Senior"],
  ],
});
const coachCard = nextGenCard({
  name: "Pat Coach",
  bioPath: "roster/coaches/pat-coach/2001",
  rows: [["Position", "Head Coach"]],
});
const staffCard = nextGenCard({
  name: "Brandon Hannum",
  bioPath: "roster/staff/brandon-hannum/485",
  rows: [["Position", "Director of Basketball Operations"]],
});
const honorCard = nextGenCard({
  name: "Alex (Team IMPACT)",
  bioPath: "roster/alex-team-impact/485",
  rows: [],
});
const honorPositionCard = nextGenCard({
  name: "Madison Honor",
  bioPath: "roster/madison-honor/486",
  rows: [["Position", "Team IMPACT Player"], ["Academic Year", "Freshman"]],
});

const nextGenHtml = `<html><body>${athlete1}${coachCard}${athlete2}${staffCard}${honorCard}${honorPositionCard}</body></html>`;

const nextGen = parseNextGenRoster(nextGenHtml);
assert.equal(nextGen.length, 2, "next-gen roster must keep only the two athletes");
assert.deepEqual(
  nextGen.map((player) => player.name),
  ["Jane O'Doe", "Alex Smith"],
  "names must be decoded and whitespace collapsed",
);
assert.equal(nextGen[0].number, "12");
assert.equal(nextGen[0].bioId, "1001", "next-gen roster cards keep the Sidearm bio id from the bio link");
assert.equal(nextGen[1].bioId, "1002");
assert.equal(nextGen[0].position, "G");
assert.equal(nextGen[0].year, "SO");
assert.equal(nextGen[0].height, "5-8");
assert.equal(nextGen[0].hometown, "Toledo, Ohio");
assert.equal(nextGen[1].year, "SR");
assert.equal(toClass("Graduate Student"), "GR");
assert.equal(toClass("R-Jr."), "JR");
assert.equal(
  nextGen.some((player) => /hannum|coach/i.test(player.name)),
  false,
  "staff and coach cards must not pass the parser",
);

const legacyHtml = `
  <html><body>
    <div class="sidearm-roster-player-jersey-number">21</div>
    <div class="sidearm-roster-player-height">6' 0''</div>
    <div class="sidearm-roster-player-position-long-short">RB</div>
    <a href="/sports/football/roster/john-smith/301" aria-label="John Smith - View Full Bio">John Smith</a>
    <div class="sidearm-roster-player-academic-year">Freshman</div>
    <div class="sidearm-roster-player-hometown">Akron, Ohio</div>
    <div class="sidearm-roster-player-jersey-number">0</div>
    <div class="sidearm-roster-player-position-long-short">Head Coach</div>
    <a href="/sports/football/roster/coaches/tom-coach/302" aria-label="Tom Coach - View Full Bio">Tom Coach</a>
    <a href="/sports/football/roster/staff/amy-staff/303" aria-label="Amy Staff - View Full Bio">Amy Staff</a>
    <div class="sidearm-roster-player-position-long-short">Team IMPACT Player</div>
    <a href="/sports/football/roster/impact-honor/304" aria-label="Impact Honor - View Full Bio">Impact Honor</a>
  </body></html>`;

const legacy = parseLegacyRoster(legacyHtml);
assert.equal(legacy.length, 1, "legacy roster must keep only the athlete");
assert.equal(legacy[0].name, "John Smith");
assert.equal(legacy[0].number, "21");
assert.equal(legacy[0].year, "FR");
assert.equal(legacy[0].bioId, "301", "legacy roster cards keep the Sidearm bio id from the bio link");

assert.equal(playersFromSidearmRoster(nextGenHtml).length, 2);
assert.equal(playersFromSidearmRoster(legacyHtml).length, 1);
assert.equal(isTeamImpactMember("Alex (Team IMPACT)", undefined), true);
assert.equal(isTeamImpactMember("Madison Honor", "Team IMPACT Player"), true);
assert.equal(isTeamImpactMember("Jane O'Doe", "G"), false);
assert.equal(isTeamImpactRow({ name: "Alex (Team IMPACT)" }), true);
assert.equal(isTeamImpactRow({ name: "Madison Honor", position: "Team IMPACT Player" }), true);
assert.equal(isTeamImpactRow({ name: "Jane O'Doe", position: "G" }), false);

const staffLike = {
  id: "toledo-mbball-brandon-hannum",
  schoolId: "toledo",
  sportId: "mbball",
  name: "Brandon Hannum",
  imageUrl: "https://example.invalid/hannum.jpg",
  stats: {},
  seasonStats: [{ season: "2026-27", stats: {} }],
};
const athleteRow = {
  id: "toledo-mbball-jane-odoe",
  schoolId: "toledo",
  sportId: "mbball",
  name: "Jane O'Doe",
  position: "G",
  year: "SO",
  number: "12",
  stats: {},
  seasonStats: [{ season: "2026-27", stats: {} }],
};
assert.equal(looksLikeStaffRow(staffLike), true);
assert.equal(looksLikeStaffRow(athleteRow), false);
assert.equal(isKnownStaffPlayer(staffLike), true);
assert.equal(isKnownStaffPlayer({ ...athleteRow, name: "Carrie Schonter-Cherry" }), true);

const validation = validateGeneratedData({
  teamStats: [],
  players: [athleteRow, staffLike],
});
assert.ok(
  validation.errors.some((error) => error.includes("is roster staff, not an athlete")),
  "validator must reject known staff names",
);
const noFieldValidation = validateGeneratedData({
  teamStats: [],
  players: [{ ...athleteRow, id: "toledo-mbball-no-fields", name: "Unknown Person", position: undefined, year: undefined, number: undefined }],
});
assert.ok(
  noFieldValidation.errors.some((error) => error.includes("looks like a roster staff card")),
  "validator must reject staff-like rows with no athlete fields",
);

const playersText = await readFile(path.join(ROOT, "server/data/macPlayers.ts"), "utf8");
const players = parsePlayersFile(playersText);
const updatedMatch = playersText.match(/export const macPlayersUpdatedAt = "([^"]+)";/);
assert.ok(updatedMatch, "generated player data must export its last update time");
assert.equal(
  Number.isNaN(Date.parse(updatedMatch[1])),
  false,
  "the player data update time must be a valid date",
);
const refreshedMatch = playersText.match(/export const macPlayersRefreshedAt = "([^"]+)";/);
assert.ok(refreshedMatch, "generated player data must export its last refresh attempt time");
assert.equal(
  Number.isNaN(Date.parse(refreshedMatch[1])),
  false,
  "the player data refresh time must be a valid date",
);
assert.ok(
  Date.parse(refreshedMatch[1]) >= Date.parse(updatedMatch[1]),
  "the refresh attempt cannot be earlier than the last successful update",
);
const leakedStaff = players.filter((player) => /^(brandon hannum|carrie schonter-cherry)$/i.test(player.name.trim()));
assert.equal(leakedStaff.length, 0, "committed player data must not include known staff");
const staffRows = players.filter((player) => looksLikeStaffRow(player));
assert.equal(
  staffRows.length,
  0,
  `committed player data has ${staffRows.length} staff-like row(s): ${staffRows
    .slice(0, 5)
    .map((row) => `${row.id} (${row.name})`)
    .join(", ")}`,
);
const knownStaff = players.filter((player) => isKnownStaffPlayer(player));
assert.equal(knownStaff.length, 0, "committed player data must not include known staff");
const impactRows = players.filter((player) => isTeamImpactRow(player));
assert.equal(impactRows.length, 0, "committed player data must not include Team IMPACT honorary members");

// Every athlete has at least one labeled season line, valid eligibility years,
// non-empty positions/numbers where the school lists them, and finite stats.
const validYears = new Set(["FR", "SO", "JR", "SR", "GR"]);
let withSeason = 0;
let withPosition = 0;
let withYear = 0;
let withNumber = 0;
let withImage = 0;
let withStats = 0;
let invalidYears = 0;
let nonFiniteStats = 0;
for (const player of players) {
  const seasons = Array.isArray(player.seasonStats) ? player.seasonStats : [];
  assert.ok(seasons.length > 0, `${player.id} must have at least one season line`);
  withSeason += 1;
  if (player.position && String(player.position).trim()) withPosition += 1;
  if (player.year) {
    if (validYears.has(player.year)) withYear += 1;
    else invalidYears += 1;
  }
  if (player.number !== undefined && player.number !== null && String(player.number).trim()) withNumber += 1;
  if (player.imageUrl) withImage += 1;
  let playerHasStat = false;
  const checkStats = (stats) => {
    for (const value of Object.values(stats ?? {})) {
      if (typeof value !== "number" || !Number.isFinite(value)) nonFiniteStats += 1;
      else playerHasStat = true;
    }
  };
  checkStats(player.stats);
  for (const season of seasons) {
    assert.ok(String(season.season ?? "").trim(), `${player.id} has a season line with no season label`);
    checkStats(season.stats);
  }
  if (playerHasStat) withStats += 1;
}
assert.equal(invalidYears, 0, "eligibility years must be FR, SO, JR, SR or GR");
assert.equal(nonFiniteStats, 0, "player statistics must be finite numbers");
const pct = (count, total = players.length) => Math.round((count / total) * 100);
assert.ok(pct(withPosition) >= 80, `position coverage is too low: ${pct(withPosition)}%`);
assert.ok(pct(withYear) >= 80, `eligibility year coverage is too low: ${pct(withYear)}%`);
// Sports such as track, cross country, swimming, golf and rowing do not use
// uniform numbers. Check number coverage on the jersey sports only.
const JERSEY_SPORTS = new Set([
  "baseball", "fhockey", "football", "mbball", "softball", "wbball", "wlax",
  "wrestling", "wsoc", "wvball",
]);
const jerseyPlayers = players.filter((player) => JERSEY_SPORTS.has(player.sportId));
const jerseyWithNumber = jerseyPlayers.filter(
  (player) => player.number !== undefined && player.number !== null && String(player.number).trim(),
).length;
assert.ok(
  pct(jerseyWithNumber, jerseyPlayers.length) >= 75,
  `uniform number coverage is too low: ${pct(jerseyWithNumber, jerseyPlayers.length)}%`,
);
assert.ok(withStats >= 1500, `only ${withStats} players have reported statistics`);

console.log(
  `Roster ingestion checks passed: parser fixtures kept 3 athletes and dropped 4 staff/coach cards; ` +
    `${players.length} committed players, 0 staff rows, 0 staff-like rows; ` +
    `seasons ${withSeason}/${players.length}, position ${pct(withPosition)}%, eligibility year ${pct(withYear)}%, ` +
    `number ${pct(withNumber)}%, image ${pct(withImage)}%, players with numeric stats ${withStats}; ` +
    `last data update ${updatedMatch[1]}.`,
);
