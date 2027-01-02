/**
 * Sports data integrity checks that run without network access.
 *
 * Covers sport sponsorship and conference membership, strict MAC standings
 * parsing (no zero fill for missing data), season membership, schedule/result
 * conflict diagnostics, and school/sport associations in generated statistics.
 *
 * Run with `npx tsx scripts/verify-sports-data.ts`.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { macSports } from "../client/src/data/macSports";
import {
  MAC_AFFILIATE_MEMBERSHIPS,
  MAC_FORMER_MEMBERSHIPS,
  MAC_FULL_MEMBER_IDS,
  MAC_SPONSORED_SPORT_IDS,
  MAC_SPORT_FULL_MEMBER_IDS,
  getFullSchoolIdsForSport,
  getMacSchoolIdsForSport,
  isConferenceMatchup,
  isMacMemberForSport,
  normalizeConferenceSportId,
  standingsMembershipDate,
} from "@shared/conferenceMembership";
import { dedupeGames, gamesDescribeSameEvent } from "@shared/gameMatching";
import {
  conferencePlayStarted,
  rankStandings,
  standingsLeaders,
} from "@shared/standingsDisplay";
import {
  compareStandingsWithResults,
  findGameDataIssues,
} from "@shared/sportsDataQuality";
import type { Game, StandingsEntry } from "@shared/schema";
import { googleSheetsService } from "../server/services/googleSheetsService";
import {
  parsePlayersFile,
  parseTeamStatsFile,
  validateGeneratedData,
} from "./lib/generatedDataValidation.mjs";
import { buildStatsCoverage } from "./lib/statsCoverage.mjs";
import * as jsMembership from "./lib/macSportMembership.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const CURRENT = new Date("2027-01-01T12:00:00.000Z");

function sorted(values: readonly string[]): string[] {
  return [...values].sort();
}

// ---------------------------------------------------------------------------
// 1. Sponsored sports and membership rules.
// ---------------------------------------------------------------------------
const sportIds = macSports.map((sport) => sport.id);
assert.equal(new Set(sportIds).size, sportIds.length, "sport ids must be unique");
assert.equal(
  sportIds.length,
  19,
  "the app must list the 19 MAC-sponsored sports (cross country and track combine men and women)",
);
assert.deepEqual(
  sorted(sportIds),
  sorted(MAC_SPONSORED_SPORT_IDS),
  "macSports must match the sponsored sport list exactly",
);
assert.ok(sportIds.includes("rowing"), "women's rowing must be listed as a MAC sport");
assert.equal(sportIds.includes("mswim"), false, "men's swimming & diving is not a current MAC sport");
assert.equal(sportIds.includes("msoc"), false, "men's soccer is not a current MAC sport");
for (const sport of macSports) {
  assert.ok(sport.officialUrl?.startsWith("https://getsomemaction.com/"), `${sport.id} has an official MAC URL`);
  assert.ok((sport.displayName || sport.name).length > 0, `${sport.id} has a display name`);
}
const officialPaths = new Set(macSports.map((sport) => sport.officialUrl));
assert.equal(officialPaths.size, macSports.length, "official MAC URLs must not be duplicated");

// The JavaScript data-script mirror must match the shared TypeScript rules.
const normalizeMap = (map: Record<string, readonly string[]>) =>
  Object.fromEntries(
    Object.keys(map)
      .sort()
      .map((key) => [key, sorted(map[key])]),
  );
assert.deepEqual(
  normalizeMap(jsMembership.MAC_SPORT_FULL_MEMBER_IDS as Record<string, readonly string[]>),
  normalizeMap(MAC_SPORT_FULL_MEMBER_IDS),
  "scripts/lib/macSportMembership.mjs must match shared/conferenceMembership.ts",
);
assert.equal(
  JSON.stringify(jsMembership.MAC_AFFILIATE_MEMBERSHIPS),
  JSON.stringify(MAC_AFFILIATE_MEMBERSHIPS),
  "affiliate memberships must match between TypeScript and the data scripts",
);
assert.equal(
  JSON.stringify(jsMembership.MAC_FULL_MEMBER_IDS),
  JSON.stringify(MAC_FULL_MEMBER_IDS),
  "full member ids must match between TypeScript and the data scripts",
);
assert.equal(
  JSON.stringify(jsMembership.MAC_FORMER_MEMBERSHIPS),
  JSON.stringify(MAC_FORMER_MEMBERSHIPS),
  "former memberships must match between TypeScript and the data scripts",
);

for (const sportId of MAC_SPONSORED_SPORT_IDS) {
  assert.ok(getFullSchoolIdsForSport(sportId).length > 0, `${sportId} has at least one full member`);
  for (const fullMember of MAC_SPORT_FULL_MEMBER_IDS[sportId]) {
    assert.ok(MAC_FULL_MEMBER_IDS.includes(fullMember), `${sportId} full member ${fullMember} is a MAC full member`);
  }
}
for (const membership of MAC_AFFILIATE_MEMBERSHIPS) {
  assert.ok(
    MAC_SPONSORED_SPORT_IDS.includes(membership.sportId),
    `affiliate ${membership.schoolId} must belong to a sponsored sport`,
  );
  assert.equal(
    MAC_FULL_MEMBER_IDS.includes(membership.schoolId as (typeof MAC_FULL_MEMBER_IDS)[number]),
    false,
    `affiliate ${membership.schoolId} must not be listed as a full member`,
  );
  const activeDate = new Date(`${membership.from ?? "2026-08-01"}T12:00:00.000Z`);
  assert.equal(
    getMacSchoolIdsForSport(membership.sportId, activeDate).includes(membership.schoolId),
    true,
    `active affiliate ${membership.schoolId} must belong to ${membership.sportId}`,
  );
}

// Spot checks against the official 2026-27 sponsorship list and standings.
const currentMember: Array<[string, string, boolean]> = [
  ["akron", "fhockey", false],
  ["akron", "wten", false],
  ["akron", "rowing", false],
  ["ballstate", "baseball", true],
  ["bowlinggreen", "wrestling", false],
  ["buffalo", "baseball", false],
  ["buffalo", "wrestling", true],
  ["centralmichigan", "wswim", false],
  ["easternmichigan", "softball", false],
  ["easternmichigan", "wrestling", false],
  ["easternmichigan", "rowing", true],
  ["kentstate", "baseball", true],
  ["kentstate", "wswim", false],
  ["massachusetts", "rowing", true],
  ["massachusetts", "wvball", false],
  ["miamioh", "wswim", true],
  ["ohio", "wrestling", true],
  ["toledo", "rowing", true],
  ["westernmichigan", "wswim", false],
  ["westernmichigan", "wten", true],
  ["uic", "mten", true],
  ["drake", "mten", true],
  ["omaha", "mten", true],
  ["jmu", "fhockey", true],
  ["jmu", "football", false],
  ["appstate", "fhockey", true],
  ["bellarmine", "fhockey", true],
  ["longwood", "fhockey", true],
  ["temple", "rowing", true],
  ["highpoint", "rowing", true],
  ["detroitmercy", "wlax", true],
  ["robertmorris", "wlax", true],
  ["youngstownstate", "wlax", true],
  ["siuedwardsville", "wrestling", true],
  ["sacramentostate", "football", true],
  ["sacramentostate", "mbball", false],
];
for (const [schoolId, sportId, expected] of currentMember) {
  assert.equal(
    isMacMemberForSport(schoolId, sportId, CURRENT),
    expected,
    `${schoolId} ${sportId} membership must be ${expected}`,
  );
}
assert.equal(isMacMemberForSport("northernillinois", "baseball", CURRENT), false, "NIU is not a current member");
assert.equal(
  isMacMemberForSport("northernillinois", "baseball", new Date("2026-06-01T12:00:00Z")),
  true,
  "NIU was a member during the 2025-26 baseball season",
);
assert.equal(isMacMemberForSport("delaware", "fhockey", new Date("2027-06-30T12:00:00Z")), false);
assert.equal(isMacMemberForSport("delaware", "fhockey", new Date("2027-08-01T12:00:00Z")), true);
assert.equal(isMacMemberForSport("sacramentostate", "rowing", CURRENT), false);
assert.equal(isMacMemberForSport("sacramentostate", "rowing", new Date("2027-08-01T12:00:00Z")), true);
assert.equal(isMacMemberForSport("akron", "mswim", CURRENT), false, "men's swimming has no MAC members");
assert.equal(isMacMemberForSport("akron", "msoc", CURRENT), false, "men's soccer has no MAC members");

assert.equal(normalizeConferenceSportId("Women's Rowing"), "rowing");
assert.equal(normalizeConferenceSportId("wrow"), "rowing");
assert.equal(normalizeConferenceSportId("field hockey"), "fhockey");
assert.equal(normalizeConferenceSportId("cross country"), "xc");
assert.equal(normalizeConferenceSportId("swimming"), "wswim");
assert.equal(normalizeConferenceSportId("men's swimming"), "mswim");
assert.deepEqual(sorted(getMacSchoolIdsForSport("rowing", CURRENT)), [
  "delaware",
  "easternmichigan",
  "highpoint",
  "massachusetts",
  "temple",
  "toledo",
]);
assert.equal(isConferenceMatchup({ homeTeamId: "easternmichigan", awayTeamId: "toledo", sportId: "rowing" }), true);
assert.equal(isConferenceMatchup({ homeTeamId: "akron", awayTeamId: "toledo", sportId: "rowing" }), false);
assert.equal(isConferenceMatchup({ homeTeamId: "jmu", awayTeamId: "appstate", sportId: "fhockey" }), true);
assert.equal(isConferenceMatchup({ homeTeamId: "toledo", awayTeamId: "buffalo", sportId: "baseball" }), false);
assert.equal(
  standingsMembershipDate("baseball", "2026", CURRENT).toISOString().slice(0, 10),
  "2026-06-01",
  "spring single-year standings use that season's membership date",
);

// ---------------------------------------------------------------------------
// 2. Standings parser: strict records, no zero substitution, season and sport
//    membership.
// ---------------------------------------------------------------------------
function standingsHtml(
  rows: string[],
  options: { title?: string; headers?: string[]; hidden?: boolean } = {},
): string {
  const headers = options.headers ?? ["School", "Conf", "Overall"];
  const head = headers.map((header) => `<th>${header}</th>`).join("");
  const body = rows.join("");
  return `<!doctype html><html><head><title>${options.title ?? ""}</title></head><body>
    <table class="sidearm-standings-table">
      <thead><tr>${head}${options.hidden ? "<th aria-hidden=\"true\">Hidden</th>" : ""}</tr></thead>
      <tbody>${body}</tbody>
    </table>
  </body></html>`;
}
function row(name: string, conf: string, overall: string, hidden = false): string {
  return `<tr><td><span class="sidearm-table-team-name">${name}</span></td><td>${conf}</td><td>${overall}</td>${
    hidden ? '<td aria-hidden="true">ignored</td>' : ""
  }</tr>`;
}

assert.throws(
  () => googleSheetsService.parseStandingsHtml("<html><body>Changed page</body></html>", "football"),
  /No standings table/,
);
assert.throws(
  () => googleSheetsService.parseStandingsHtml(standingsHtml([], { headers: ["School", "Conf"] }), "football"),
  /missing a conference or overall column/,
  "a table with no overall column is unavailable, not all zeroes",
);
assert.throws(
  () => googleSheetsService.parseStandingsHtml(standingsHtml([row("Toledo", "7-1", "")]), "football"),
  /unreadable overall record/,
  "a blank overall cell must not become 0-0",
);
assert.throws(
  () => googleSheetsService.parseStandingsHtml(standingsHtml([row("Toledo", "-", "10-2")]), "football"),
  /unreadable conference record/,
  "a dash placeholder must not become 0-0",
);
assert.throws(
  () => googleSheetsService.parseStandingsHtml(standingsHtml([row("Toledo", "7-1", "10-2")], { headers: ["School", "Overall", "Overall"] }), "football"),
  /missing a conference or overall column/,
  "a header mismatch must not fill zeroes",
);

const zeros = googleSheetsService.parseStandingsHtml(
  standingsHtml([row("Miami (OH)", "0-0", "9-3")], { title: "2026-27 Women's Basketball Standings - Mid-American Conference" }),
  "wbball",
  CURRENT,
);
assert.equal(zeros.length, 1);
assert.equal(zeros[0].conference.wins, 0);
assert.equal(zeros[0].conference.losses, 0);
assert.equal(zeros[0].overall.wins, 9);
assert.equal(zeros[0].season, "2026-27", "the official season label is read from the page");
assert.equal(zeros[0].conference.winningPercentage, 0, "a published 0-0 record has .000 percentage");

const soccer = googleSheetsService.parseStandingsHtml(
  standingsHtml([row("Western Michigan", "8-2-1", "12-4-4")], { title: "2026 Women's Soccer Standings" }),
  "wsoc",
  CURRENT,
);
assert.equal(soccer[0].conference.ties, 1);
assert.equal(soccer[0].overall.ties, 4);
assert.ok(Math.abs(soccer[0].conference.winningPercentage - (8 + 0.5) / 11) < 1e-9);
assert.equal(soccer[0].season, "2026");

const historicBaseball = googleSheetsService.parseStandingsHtml(
  standingsHtml(
    [
      row("Miami (OH)", "25-8", "38-17"),
      row("Northern Illinois", "21-13", "36-20"),
      row("Buffalo", "20-13", "27-25"),
      row("Akron", "11-22", "20-34"),
    ],
    { title: "2026 Baseball Standings - Mid-American Conference" },
  ),
  "baseball",
  CURRENT,
);
assert.deepEqual(
  historicBaseball.map((entry) => entry.schoolId),
  ["miamioh", "northernillinois", "akron"],
  "the 2026 standings keep Northern Illinois but exclude Buffalo, which does not sponsor baseball",
);
assert.equal(historicBaseball[0].season, "2026");

const fieldHockey = googleSheetsService.parseStandingsHtml(
  standingsHtml(
    [
      row("Massachusetts", "9-0", "19-3"),
      row("James Madison", "7-2", "9-9"),
      row("Delaware", "4-2", "8-4"),
      row("Akron", "3-3", "6-6"),
    ],
    { title: "2026 Field Hockey Standings" },
  ),
  "fhockey",
  CURRENT,
);
assert.deepEqual(
  fieldHockey.map((entry) => entry.schoolId),
  ["massachusetts", "jmu"],
  "field hockey keeps only active members and affiliates, not every full member",
);

const hiddenCells = googleSheetsService.parseStandingsHtml(
  standingsHtml([row("Toledo", "7-1", "10-2", true)], { hidden: true }),
  "football",
  CURRENT,
);
assert.equal(hiddenCells.length, 1);
assert.equal(hiddenCells[0].conference.wins, 7);
assert.equal(hiddenCells[0].overall.losses, 2);
const stableSort = googleSheetsService.parseStandingsHtml(
  standingsHtml([row("Toledo", "7-1", "10-2"), row("Buffalo", "7-1", "9-5"), row("Ohio", "6-2", "8-4")]),
  "football",
  CURRENT,
);
assert.deepEqual(stableSort.map((entry) => entry.schoolId), ["toledo", "buffalo", "ohio"], "ties keep the official order");
assert.equal(
  googleSheetsService.parseStandingsHtml(
    standingsHtml([row("Akron", "3-3", "6-6")], { title: "2026-27 Men's Basketball Standings" }),
    "msoc",
    CURRENT,
  ).length,
  0,
  "a sport the MAC does not sponsor has no member rows",
);

// ---------------------------------------------------------------------------
// 3. Committed statistics: school/sport associations, missing vs zero values,
//    historical season lines and coverage metrics.
// ---------------------------------------------------------------------------
const players = parsePlayersFile(fs.readFileSync(path.join(ROOT, "server/data/macPlayers.ts"), "utf8"));
const teamStats = parseTeamStatsFile(fs.readFileSync(path.join(ROOT, "client/src/data/macTeamStats.ts"), "utf8"));
const generated = validateGeneratedData({ teamStats, players });
assert.equal(generated.ok, true, `generated data must validate: ${generated.errors.slice(0, 3).join("; ")}`);

const badAssociations: string[] = [];
for (const player of players) {
  if (!isMacMemberForSport(player.schoolId, player.sportId, CURRENT)) {
    badAssociations.push(`${player.schoolId}/${player.sportId} (${player.id})`);
  }
}
for (const block of teamStats) {
  if (!isMacMemberForSport(block.schoolId, block.sportId, CURRENT)) {
    badAssociations.push(`${block.schoolId}/${block.sportId} (${block.id})`);
  }
}
assert.deepEqual(badAssociations, [], "no generated row may pair a school with a MAC sport it does not sponsor");

let historicalLines = 0;
let realZeroValues = 0;
let missingValues = 0;
for (const player of players) {
  assert.ok(Array.isArray(player.seasonStats) && player.seasonStats.length > 0, `${player.id} has season history`);
  for (const line of player.seasonStats) {
    const values = Object.values(line.stats ?? {});
    if (values.length === 0) missingValues += 1;
    for (const value of values) {
      assert.notEqual(value, null, `${player.id} must not store a missing stat as null`);
      if (typeof value === "number") {
        assert.ok(Number.isFinite(value), `${player.id} has a non-finite stat`);
        if (value === 0) realZeroValues += 1;
      }
    }
  }
  if ((player.seasonStats ?? []).slice(1).some((line) => Object.keys(line.stats ?? {}).length > 0)) {
    historicalLines += 1;
  }
}
assert.ok(missingValues > 0, "empty stat lines remain present for unpublished statistics");
assert.ok(realZeroValues > 0, "reported zeroes stay as numbers, separate from missing stats");
assert.ok(historicalLines > 0, "historical season statistics are preserved");
assert.ok(players.length >= 4800, "player snapshot stays above its coverage floor");
assert.ok(teamStats.length >= 160, "team stat snapshot stays above its coverage floor");
const coverage = buildStatsCoverage(players);
assert.equal(coverage.totals.players, players.length);
assert.ok(
  coverage.totals.playersWithCurrentStats >= 3000,
  "current-season individual statistics stay above 3,000 players",
);
assert.ok(
  coverage.totals.playersWithAnyStats >= 3500,
  "any-season individual statistics stay above 3,500 players",
);
assert.ok(
  coverage.totals.playersWithCurrentStats / coverage.totals.players >= 0.55,
  "current-season individual coverage stays at or above 55% with full non-revenue and affiliate rosters",
);
assert.ok(
  coverage.totals.playersWithAnyStats / coverage.totals.players >= 0.64,
  "any-season individual coverage stays at or above 64% with full non-revenue and affiliate rosters",
);
const bySport = new Map(coverage.bySport.map((sport) => [sport.sportId, sport]));
// Non-revenue sports are no longer allowed to sit at zero coverage. These
// guards replace the old test that required gymnastics, men's tennis and
// women's swimming to have no statistics.
for (const sportId of ["wswim", "mten", "track", "xc", "mgolf", "wgolf"]) {
  const sport = bySport.get(sportId);
  assert.ok(sport && sport.players > 0, `${sportId} has rosters`);
  assert.ok(sport.anyWithStats > 0, `${sportId} has individual statistics`);
}
assert.ok(bySport.get("wswim").currentWithStats > 0, "women's swimming has current-season statistics");
assert.ok(bySport.get("wten").currentWithStats > 0, "women's tennis has current-season statistics");
// Men's tennis spring 2027 dual matches have not started; fall/archive seasons
// are imported and no current-season numbers are invented.
assert.ok(bySport.get("mten")?.anyWithStats > 0, "men's tennis archive statistics are present");
// Gymnastics 2027 competition starts in January; its current roster is present
// and the 2026 season is preserved as history.
assert.ok(bySport.get("gym")?.players > 0, "gymnastics roster is present");
assert.ok(bySport.get("gym")?.anyWithStats > 0, "gymnastics historical statistics are preserved");
const gymHistorical = players.filter(
  (player) =>
    player.sportId === "gym" &&
    player.seasonStats.some(
      (line) => line.season === "2026" && Object.keys(line.stats ?? {}).length > 0,
    ),
);
assert.ok(gymHistorical.length > 0, "2026 gymnastics scores remain in season history");
const swimHistorical = players.filter(
  (player) =>
    player.sportId === "wswim" &&
    player.seasonStats.some(
      (line) => line.season === "2025-26" && Object.keys(line.stats ?? {}).length > 0,
    ),
);
assert.ok(swimHistorical.length > 0, "2025-26 swimming stats remain in season history");
const xcHistorical = players.filter(
  (player) =>
    player.sportId === "xc" &&
    player.seasonStats.some(
      (line) => line.season === "2025" && Object.keys(line.stats ?? {}).length > 0,
    ),
);
assert.ok(xcHistorical.length > 0, "2025 cross country results remain in season history");
// Rowing has rosters even though no reliable race-result feed exists yet.
assert.ok(bySport.get("rowing")?.players > 0, "rowing rosters are imported");
assert.ok(bySport.get("rowing").currentWithStats === 0, "rowing never receives fabricated statistics");

// Standings display: teams still appear before conference play, shared ranks for ties.
const standingsEntry = (
  schoolId: string,
  confWins: number,
  confLosses: number,
  confPct: number,
): StandingsEntry => ({
  id: `${schoolId}-test`,
  schoolId,
  sportId: "gym",
  season: "2027",
  conference: { wins: confWins, losses: confLosses, winningPercentage: confPct },
  overall: { wins: confWins, losses: confLosses, winningPercentage: confPct },
});
const prePlay = [standingsEntry("akron", 0, 0, 0), standingsEntry("toledo", 0, 0, 0)];
assert.equal(conferencePlayStarted(prePlay), false, "0-0 rows mean conference play has not started");
assert.deepEqual(
  standingsLeaders(prePlay).map((row) => row.schoolId),
  ["akron"],
  "the first listed team is shown before conference play",
);
assert.equal(rankStandings(prePlay).length, 2, "all teams stay in the table before conference play");
assert.equal(rankStandings(prePlay)[0].rankLabel, "—", "pre-play rows carry no rank");
const tiedTable = [
  standingsEntry("toledo", 3, 1, 0.75),
  standingsEntry("kentstate", 3, 1, 0.75),
  standingsEntry("akron", 2, 2, 0.5),
];
const rankedTies = rankStandings(tiedTable);
assert.deepEqual(rankedTies.map((row) => row.rankLabel), ["T1", "T1", "3"], "tied teams share a rank");
assert.equal(standingsLeaders(tiedTable).length, 2, "both tied leaders are returned");
assert.equal(rankedTies[0].schoolId, "toledo", "official table order is kept for ties");

// ---------------------------------------------------------------------------
// 4. Game data diagnostics: missing/impossible scores, duplicates, provider
//    conflicts and standings-versus-results checks.
// ---------------------------------------------------------------------------
const baseGame = {
  id: "mac-test-1",
  sportId: "football",
  homeTeamId: "toledo",
  awayTeamId: "ohio",
  homeTeamName: "Toledo",
  awayTeamName: "Ohio",
  startTime: "2026-10-10T19:00:00.000Z",
  scheduledTime: "2026-10-10T19:00:00.000Z",
  status: "final" as const,
  homeTeamScore: 31,
  awayTeamScore: 14,
  dataSource: "mac" as const,
};
assert.deepEqual(findGameDataIssues([baseGame]), []);
const badGames = [
  { ...baseGame, id: "missing-score", homeTeamScore: undefined, awayTeamScore: undefined },
  { ...baseGame, id: "impossible", homeTeamScore: -3, awayTeamScore: 14 },
  { ...baseGame, id: "tied", homeTeamScore: 21, awayTeamScore: 21 },
  { ...baseGame, id: "same-team", homeTeamId: "toledo", awayTeamId: "toledo" },
  { ...baseGame, id: "bad-date", startTime: "not-a-date" },
];
const issues = findGameDataIssues(badGames).map((issue) => `${issue.gameId}:${issue.code}`);
for (const expected of [
  "missing-score:missing-final-score",
  "impossible:invalid-score",
  "tied:tied-final",
  "same-team:same-team",
  "bad-date:invalid-date",
]) {
  assert.ok(issues.includes(expected), `game diagnostic must report ${expected}`);
}

const espnFinal = {
  ...baseGame,
  id: "espn-900",
  dataSource: "espn" as const,
  homeTeamScore: 31,
  awayTeamScore: 14,
};
const ncaaConflictingFinal = {
  ...baseGame,
  id: "ncaa-901",
  dataSource: "ncaa" as const,
  homeTeamScore: 28,
  awayTeamScore: 14,
};
const mergedConflict = dedupeGames([espnFinal, ncaaConflictingFinal]);
assert.equal(mergedConflict.length, 1, "the same final from two providers is one game");
assert.equal(mergedConflict[0].homeTeamScore, 31, "the stronger provider's final is shown");
assert.equal(mergedConflict[0].scoreConflicts?.length, 1, "the other final score is recorded, not discarded");
assert.ok(
  findGameDataIssues(mergedConflict).some((issue) => issue.code === "conflicting-result"),
  "the monitor reports a conflicting provider result",
);
const duplicateIssues = findGameDataIssues([
  espnFinal,
  { ...espnFinal, id: "ncaa-902", dataSource: "ncaa" as const },
]);
assert.ok(duplicateIssues.some((issue) => issue.code === "duplicate-game"), "duplicate games are flagged");
const doubleheaderA = { ...baseGame, id: "espn-1", sportId: "baseball", startTime: "2026-04-10T15:00:00.000Z", scheduledTime: "2026-04-10T15:00:00.000Z" };
const doubleheaderB = { ...doubleheaderA, id: "espn-2", startTime: "2026-04-10T17:30:00.000Z", scheduledTime: "2026-04-10T17:30:00.000Z" };
assert.equal(gamesDescribeSameEvent(doubleheaderA, doubleheaderB), false, "doubleheader games stay separate");
assert.equal(findGameDataIssues([doubleheaderA, doubleheaderB]).some((issue) => issue.code === "duplicate-game"), false);

const standingsFixture: StandingsEntry[] = [
  {
    id: "football-toledo",
    schoolId: "toledo",
    sportId: "football",
    season: "2026",
    conference: { wins: 1, losses: 0, winningPercentage: 1 },
    overall: { wins: 1, losses: 0, winningPercentage: 1 },
  },
  {
    id: "football-ohio",
    schoolId: "ohio",
    sportId: "football",
    season: "2026",
    conference: { wins: 0, losses: 1, winningPercentage: 0 },
    overall: { wins: 0, losses: 1, winningPercentage: 0 },
  },
];
assert.deepEqual(
  compareStandingsWithResults(standingsFixture, [baseGame], "football", { membershipDate: CURRENT }),
  [],
  "matching game results agree with standings",
);
const mismatch = compareStandingsWithResults(
  standingsFixture,
  [{ ...baseGame, homeTeamScore: 14, awayTeamScore: 31 }],
  "football",
  { membershipDate: CURRENT },
);
assert.equal(mismatch.length, 2, "a flipped result is reported for both schools");
assert.ok(mismatch.some((item) => item.schoolId === "toledo" && item.standings.wins === 1 && item.results.wins === 0));
assert.deepEqual(
  compareStandingsWithResults(
    standingsFixture.map((entry) => ({
      ...entry,
      conference: { wins: 0, losses: 0, winningPercentage: 0 },
    })),
    [{ ...baseGame, awayTeamId: "michigan", awayTeamName: "Michigan" }],
    "football",
    { membershipDate: CURRENT },
  ),
  [],
  "non-conference games do not count toward conference standings",
);
const filtered = compareStandingsWithResults(standingsFixture, [baseGame], "football", {
  membershipDate: CURRENT,
  includeGame: () => false,
});
assert.equal(filtered.length, 2, "the optional regular-season filter excludes postseason games");
assert.ok(filtered.every((item) => item.results.wins === 0 && item.results.losses === 0));

console.log(
  `Sports data integrity checks passed: ${macSports.length} sponsored sports, ` +
    `${MAC_AFFILIATE_MEMBERSHIPS.length} affiliate rules, strict standings parser, ` +
    `${players.length} players and ${teamStats.length} team blocks with valid school/sport associations, ` +
    `${coverage.totals.playersWithCurrentStats} with current-season stats, ` +
    `${historicalLines} with historical lines, ${realZeroValues} real zeros and ${missingValues} missing lines kept distinct.`,
);
