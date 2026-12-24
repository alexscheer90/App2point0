/**
 * Checks for MAC standings:
 * - a failed standings fetch answers with an error, never an empty success;
 * - the last verified table is served (and marked stale) during an outage;
 * - the MAC HTML parser reads records and keeps only schools that are members
 *   in that sport;
 * - school standings list every sport the school actually competes in, with
 *   affiliates limited to their own sports.
 *
 * Run with `npx tsx scripts/verify-standings.ts`. No external network is used.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import express from "express";
import type { StandingsEntry } from "@shared/schema";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "maction-standings-"));
process.env.DATA_DB_PATH = path.join(tempDir, "standings.sqlite");

const { googleSheetsService } = await import("../server/services/googleSheetsService");
const routesModule = await import("../server/routes/googleSheets");
const { default: googleSheetsRoutes, getStandingsCache, resetStandingsCacheForTests, warmStandingsCache } =
  routesModule;
const { buildSchoolStandings } = await import("../client/src/lib/standings");

const originalFetchStandings = googleSheetsService.fetchStandings.bind(googleSheetsService);
let stub: (sportId: string) => Promise<StandingsEntry[]> = async () => {
  throw new Error("no stub");
};
(googleSheetsService as unknown as { fetchStandings: typeof stub }).fetchStandings = (sportId: string) =>
  stub(sportId);

const app = express();
app.use(express.json());
app.use("/api/sheets", googleSheetsRoutes);
const server = await new Promise<Server>((resolve) => {
  const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
});
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

async function getJson(urlPath: string): Promise<{ status: number; body: any }> {
  const response = await fetch(`${base}${urlPath}`);
  return { status: response.status, body: await response.json() };
}

const entry = (schoolId: string, sportId: string): StandingsEntry => ({
  id: `${sportId}-${schoolId}`,
  schoolId,
  sportId,
  conference: { wins: 7, losses: 1, winningPercentage: 0.875 },
  overall: { wins: 10, losses: 2, winningPercentage: 0.833 },
});

const htmlTable = (rows: string): string => `<!doctype html><html><body>
  <table class="sidearm-standings-table">
    <thead><tr><th>Team</th><th>Conf</th><th>Overall</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
</body></html>`;

const htmlRow = (name: string, conf: string, overall: string): string =>
  `<tr><td><span class="sidearm-table-team-name">${name}</span></td><td>${conf}</td><td>${overall}</td></tr>`;

try {
  // -------------------------------------------------------------------------
  // 1. A failed request is an error, not an empty success.
  // -------------------------------------------------------------------------
  resetStandingsCacheForTests();
  stub = async () => {
    throw new Error("MAC page is down");
  };
  let result = await getJson("/api/sheets/standings");
  assert.equal(result.status, 503, "all-sports standings answer 503 when every table fails");
  assert.equal(result.body.success, false);
  assert.deepEqual(result.body.data, {});
  assert.ok(result.body.unavailableSports.length > 0, "unavailable sports are named");

  result = await getJson("/api/sheets/standings/football");
  assert.equal(result.status, 503, "one sport answers 503 when its table fails");
  assert.equal(result.body.success, false);
  assert.equal(result.body.data.length, 0);

  result = await getJson("/api/sheets/standings/not-a-sport");
  assert.equal(result.status, 404, "an unknown sport is rejected");
  assert.equal(result.body.success, false);
  console.log("ok - failed standings requests return errors, not empty successes");

  // -------------------------------------------------------------------------
  // 2. One sport keeps its last verified table and marks it stale on outage.
  // -------------------------------------------------------------------------
  resetStandingsCacheForTests();
  const sampleFootball = [entry("toledo", "football"), entry("ballstate", "football")];
  stub = async (sportId) => {
    if (sportId === "football") return sampleFootball;
    throw new Error("feed down");
  };
  result = await getJson("/api/sheets/standings/football");
  assert.equal(result.status, 200);
  assert.equal(result.body.success, true);
  assert.equal(result.body.stale, false);
  assert.equal(result.body.count, 2);
  assert.equal(typeof result.body.updatedAt, "string");
  const firstVerifiedAt = result.body.updatedAt;

  stub = async () => {
    throw new Error("feed down");
  };
  result = await getJson("/api/sheets/standings/football");
  assert.equal(result.status, 200, "the last verified table is still served");
  assert.equal(result.body.success, true);
  assert.equal(result.body.stale, true, "saved rows are marked stale");
  assert.deepEqual(result.body.data, sampleFootball, "saved rows are unchanged");
  assert.equal(result.body.updatedAt, firstVerifiedAt, "the verified time is kept");

  result = await getJson("/api/sheets/standings/softball");
  assert.equal(result.status, 503, "a sport with no saved rows still errors");
  console.log("ok - a sport outage serves the last verified table marked stale");

  // -------------------------------------------------------------------------
  // 3. The all-sports route keeps every verified table through an outage.
  // -------------------------------------------------------------------------
  resetStandingsCacheForTests();
  stub = async (sportId) => [entry("toledo", sportId), entry("ohio", sportId)];
  result = await getJson("/api/sheets/standings");
  assert.equal(result.status, 200);
  assert.equal(result.body.success, true);
  assert.equal(result.body.stale, false);
  const fetchedSports = Object.keys(result.body.data);
  assert.ok(fetchedSports.length >= 10, "all standings sports are fetched");
  assert.equal(fetchedSports.length, result.body.unavailableSports.length + fetchedSports.length);
  assert.equal(result.body.unavailableSports.length, 0);
  assert.equal(typeof result.body.sportUpdatedAt.football, "string");
  assert.ok(getStandingsCache()?.data?.football?.length, "the shared cache exposes football for #MSCnarios");

  stub = async () => {
    throw new Error("MAC page is down");
  };
  await warmStandingsCache();
  result = await getJson("/api/sheets/standings");
  assert.equal(result.status, 200, "saved tables are served during the outage");
  assert.equal(result.body.success, true);
  assert.equal(result.body.stale, true);
  assert.equal(result.body.staleSports.length, fetchedSports.length, "every sport is marked stale");
  assert.deepEqual(
    result.body.data.football,
    [entry("toledo", "football"), entry("ohio", "football")],
    "verified football rows are preserved",
  );
  assert.equal(result.body.updatedAt, new Date(getStandingsCache()!.at).toISOString());

  // A later successful refresh clears the stale marks.
  stub = async (sportId) => [entry("toledo", sportId)];
  await warmStandingsCache();
  result = await getJson("/api/sheets/standings");
  assert.equal(result.body.stale, false, "a working refresh clears stale marks");
  assert.equal(result.body.staleSports.length, 0);
  console.log("ok - the all-sports route preserves verified tables and flags stale ones");

  // -------------------------------------------------------------------------
  // 4. The HTML parser reads records and keeps only members of that sport.
  // -------------------------------------------------------------------------
  const footballHtml = htmlTable(
    [
      htmlRow("Toledo", "7-1", "10-2"),
      htmlRow("Sacramento State", "5-3", "8-4"),
      htmlRow("Ball State", "4-4", "6-6"),
      htmlRow("James Madison", "3-5", "5-7"),
      htmlRow("Northern Illinois", "0-8", "1-11"),
    ].join(""),
  );
  const parsedFootball = googleSheetsService.parseStandingsHtml(
    footballHtml,
    "football",
    new Date("2026-12-24T12:00:00Z"),
  );
  assert.deepEqual(
    parsedFootball.map((row) => row.schoolId),
    ["toledo", "sacramentostate", "ballstate"],
    "only MAC football members are kept, sorted by conference winning percentage",
  );
  assert.equal(parsedFootball[0].conference.wins, 7);
  assert.equal(parsedFootball[0].conference.losses, 1);
  assert.equal(parsedFootball[0].overall.wins, 10);
  assert.ok(parsedFootball[0].conference.winningPercentage > parsedFootball[1].conference.winningPercentage);

  const fieldHockeyHtml = htmlTable(
    [
      htmlRow("James Madison", "5-1", "9-3"),
      htmlRow("Delaware", "4-2", "8-4"),
      htmlRow("Miami (OH)", "3-3", "6-6"),
    ].join(""),
  );
  const fhBeforeDelaware = googleSheetsService.parseStandingsHtml(
    fieldHockeyHtml,
    "fhockey",
    new Date("2026-12-24T12:00:00Z"),
  );
  assert.deepEqual(
    fhBeforeDelaware.map((row) => row.schoolId),
    ["jmu", "miamioh"],
    "Delaware field hockey is not active before July 2027",
  );
  const fhAfterDelaware = googleSheetsService.parseStandingsHtml(
    fieldHockeyHtml,
    "fhockey",
    new Date("2027-08-01T12:00:00Z"),
  );
  assert.deepEqual(
    fhAfterDelaware.map((row) => row.schoolId),
    ["jmu", "delaware", "miamioh"],
    "an affiliate appears in the sport it competes in",
  );
  assert.throws(
    () => googleSheetsService.parseStandingsHtml("<html><body>Changed page</body></html>", "football"),
    /No standings table/,
    "a page without a standings table is an error",
  );
  console.log("ok - the MAC parser keeps members only and applies affiliate dates");

  // -------------------------------------------------------------------------
  // 5. School standings cover every sponsored sport with a table, and leave
  //    affiliates out of sports they do not play.
  // -------------------------------------------------------------------------
  const tables: Record<string, StandingsEntry[]> = {
    football: [
      entry("toledo", "football"),
      entry("ballstate", "football"),
      entry("sacramentostate", "football"),
    ],
    mbball: [entry("toledo", "mbball"), entry("akron", "mbball"), entry("sacramentostate", "mbball")],
    baseball: [entry("toledo", "baseball"), entry("ballstate", "baseball")],
    mten: [entry("toledo", "mten"), entry("northernillinois", "mten")],
    wbball: [entry("toledo", "wbball")],
    fhockey: [entry("miamioh", "fhockey"), entry("jmu", "fhockey"), entry("delaware", "fhockey")],
  };

  const toledoGroups = buildSchoolStandings("toledo", tables, new Date("2026-12-24T12:00:00Z"));
  assert.deepEqual(
    toledoGroups.map((group) => group.sportId),
    ["baseball", "mbball", "wbball", "football", "mten"],
    "a full member shows every sport it plays that has a standings table, in app order",
  );
  assert.ok(
    toledoGroups.every((group) => group.entries.some((row) => row.schoolId === "toledo")),
    "each group holds the school's standings table",
  );

  assert.deepEqual(
    buildSchoolStandings("sacramentostate", tables, new Date("2026-12-24T12:00:00Z")).map(
      (group) => group.sportId,
    ),
    ["football"],
    "Sacramento State shows only football, not a sport it does not play",
  );
  assert.deepEqual(
    buildSchoolStandings("jmu", tables, new Date("2026-12-24T12:00:00Z")).map((group) => group.sportId),
    ["fhockey"],
    "James Madison shows only field hockey",
  );
  assert.deepEqual(
    buildSchoolStandings("northernillinois", tables, new Date("2026-12-24T12:00:00Z")),
    [],
    "a school that is not a MAC member is left out",
  );
  assert.deepEqual(
    buildSchoolStandings("delaware", tables, new Date("2026-12-24T12:00:00Z")),
    [],
    "Delaware has no standings before its field hockey membership starts",
  );
  assert.deepEqual(
    buildSchoolStandings("delaware", tables, new Date("2027-08-01T12:00:00Z")).map(
      (group) => group.sportId,
    ),
    ["fhockey"],
    "Delaware shows field hockey once its membership is active",
  );
  assert.deepEqual(buildSchoolStandings("", tables), []);
  console.log("ok - school standings follow real sport participation and affiliate rules");

  console.log("All standings checks passed.");
} finally {
  (googleSheetsService as unknown as { fetchStandings: typeof originalFetchStandings }).fetchStandings =
    originalFetchStandings;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  fs.rmSync(tempDir, { recursive: true, force: true });
}
