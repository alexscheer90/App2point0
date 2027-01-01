#!/usr/bin/env node
/**
 * Verification for automated sports data maintenance.
 *
 * Covers: season rollover (2027-28, 2028-29), date-aware membership,
 * gymnastics current-season + historical ingestion, provider outages/rate
 * limits/circuit breakers, preservation of the last verified dataset, duplicate
 * prevention, internal monitoring and the scheduled workflow invocation chain.
 * All provider traffic is mocked; this script never touches the network.
 */
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  buildRefreshPlan,
  currentSeasonLabels,
  getDueSports,
  getSportSeason,
  recentSeasonLabels,
  resolveReferenceDate,
} from "./lib/seasonCalendar.mjs";
import {
  MAC_AFFILIATE_MEMBERSHIPS,
  isMacMemberForSport,
} from "./lib/macSportMembership.mjs";
import {
  applyRunToState,
  collectStatKeysBySport,
  createRunMetrics,
  emptyMonitoringState,
  findMissingCategories,
  findMissingInstitutions,
  formatDataHealthMarkdown,
  loadMonitoringState,
  recordProviderOutcome,
  saveMonitoringState,
  PROVIDER_AUTHORIZATION,
} from "./lib/dataMonitoring.mjs";
import { createHttpPolicy } from "./lib/httpPolicy.mjs";
import { acquireRefreshLock } from "./lib/refreshLock.mjs";
import { importGymnastics, importRowing, importWrestling } from "./lib/supplementalStats.mjs";
import { buildStatsCoverage } from "./lib/statsCoverage.mjs";
import {
  parseTfrrsTeamPage,
  classifyTfrrsDiscipline,
  parseTfrrsEventResults,
} from "./lib/tfrrsParsing.mjs";
import {
  parseRowingRegattaResults,
  parseRowingScheduleLinks,
  summarizeRowingRegattaResults,
} from "./lib/rowingParsing.mjs";
import {
  parseWrestlingSchedulePage,
  summarizeWrestlingSchedule,
} from "./lib/wrestlingDualParsing.mjs";

let passed = 0;
function ok(name, condition, detail = "") {
  if (!condition) {
    console.error(`FAIL ${name}${detail ? `: ${detail}` : ""}`);
    process.exitCode = 1;
    throw new Error(`Assertion failed: ${name}`);
  }
  passed += 1;
  console.log(`PASS ${name}`);
}
const eq = (name, actual, expected) =>
  ok(name, JSON.stringify(actual) === JSON.stringify(expected), `got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);

const ROOT = path.resolve(import.meta.dirname, "..");

/* ------------------------------------------------------- season rollover */
{
  const d27 = resolveReferenceDate("2027-09-15");
  const d28 = resolveReferenceDate("2028-09-15");
  const dJan27 = resolveReferenceDate("2027-01-15");
  eq("2027-28 academic seasons", {
    wswim: currentSeasonLabels(d27).wswim,
    mten: currentSeasonLabels(d27).mten,
    rowing: currentSeasonLabels(d27).rowing,
    wrestling: currentSeasonLabels(d27).wrestling,
  }, { wswim: "2027-28", mten: "2027-28", rowing: "2027-28", wrestling: "2027-28" });
  eq("2027-28 fall/calendar/ending-year seasons", {
    football: currentSeasonLabels(d27).football,
    xc: currentSeasonLabels(d27).xc,
    fhockey: currentSeasonLabels(d27).fhockey,
    wlax: currentSeasonLabels(d27).wlax,
    gym: currentSeasonLabels(d27).gym,
  }, { football: "2027", xc: "2027", fhockey: "2027", wlax: "2027", gym: "2028" });
  eq("2028-29 academic seasons", {
    wswim: currentSeasonLabels(d28).wswim,
    mten: currentSeasonLabels(d28).mten,
    rowing: currentSeasonLabels(d28).rowing,
    xc: currentSeasonLabels(d28).xc,
    football: currentSeasonLabels(d28).football,
    wlax: currentSeasonLabels(d28).wlax,
    gym: currentSeasonLabels(d28).gym,
  }, {
    wswim: "2028-29", mten: "2028-29", rowing: "2028-29",
    xc: "2028", football: "2028", wlax: "2028", gym: "2029",
  });
  ok("January 2027 gymnastics is 2027", currentSeasonLabels(dJan27).gym === "2027");
  ok("January 2027 swimming is 2026-27", currentSeasonLabels(dJan27).wswim === "2026-27");
  eq("previous seasons preserved", recentSeasonLabels("gym", d28, 3), ["2029", "2028", "2027"]);
  eq("previous seasons preserved swim", recentSeasonLabels("wswim", d28, 3), ["2028-29", "2027-28", "2026-27"]);
  ok("season end year for academic", getSportSeason("wswim", d28).endYear === 2029);
  ok("season end year for calendar", getSportSeason("wlax", d28).endYear === 2028);
}

/* ------------------------------------------- date-aware membership rules */
{
  ok("Delaware field hockey not MAC before effective date", !isMacMemberForSport("delaware", "fhockey", resolveReferenceDate("2027-01-01")));
  ok("Delaware field hockey MAC from 2027-07-01", isMacMemberForSport("delaware", "fhockey", resolveReferenceDate("2027-09-15")));
  ok("Sacramento State rowing not MAC before 2027-07-01", !isMacMemberForSport("sacramentostate", "rowing", resolveReferenceDate("2027-01-01")));
  ok("Sacramento State rowing MAC in 2027-28", isMacMemberForSport("sacramentostate", "rowing", resolveReferenceDate("2027-09-15")));
  ok("NIU baseball affiliate is not a full member", !isMacMemberForSport("niu", "baseball", resolveReferenceDate("2027-09-15")));
  ok("UMass full member from 2025-07-01", isMacMemberForSport("massachusetts", "mbball", resolveReferenceDate("2025-09-01")));
  ok("membership registry has effective dates", MAC_AFFILIATE_MEMBERSHIPS.length > 0);
}

/* --------------------------------------------- refresh schedule planning */
{
  const day = resolveReferenceDate("2027-01-15");
  const plan = buildRefreshPlan(day, {});
  ok("never-refreshed sports are due", plan.dueSports.includes("gym") && plan.dueSports.includes("wswim"));
  ok("plan lists providers", plan.providers.includes("roadtonationals") && plan.providers.includes("swimcloud"));
  // Active gym (January): refreshed 6h ago -> not due; 13h ago -> due.
  const sixHoursAgo = new Date(day.getTime() - 6 * 3600 * 1000).toISOString();
  const thirteenHoursAgo = new Date(day.getTime() - 13 * 3600 * 1000).toISOString();
  const gymRecent = getDueSports(day, { sports: { gym: { lastSuccessAt: sixHoursAgo } } }).find((s) => s.sportId === "gym");
  const gymStale = getDueSports(day, { sports: { gym: { lastSuccessAt: thirteenHoursAgo } } }).find((s) => s.sportId === "gym");
  ok("active sport not due within 12h", gymRecent.due === false && gymRecent.phase === "active");
  ok("active sport due after 12h", gymStale.due === true);
  // Out-of-season football in May: refreshed 3 days ago -> not due, 8 days -> due.
  const may = resolveReferenceDate("2027-05-15");
  const threeDays = new Date(may.getTime() - 3 * 24 * 3600 * 1000).toISOString();
  const eightDays = new Date(may.getTime() - 8 * 24 * 3600 * 1000).toISOString();
  const fbRecent = getDueSports(may, { sports: { football: { lastSuccessAt: threeDays } } }).find((s) => s.sportId === "football");
  const fbStale = getDueSports(may, { sports: { football: { lastSuccessAt: eightDays } } }).find((s) => s.sportId === "football");
  ok("out-of-season sport uses weekly cadence", fbRecent.phase === "out_of_season" && fbRecent.cadenceHours === 168);
  ok("out-of-season sport not due after 3 days", fbRecent.due === false);
  ok("out-of-season sport due after 8 days", fbStale.due === true);
  ok("future plan works for 2028-29", buildRefreshPlan(resolveReferenceDate("2028-09-15"), {}).dueSports.length > 0);
}

/* --------------------------------------------------- gymnastics ingestion */
function mockResponse(json, status = 200, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (key) => headers[String(key).toLowerCase()] ?? null },
    json: async () => json,
    text: async () => JSON.stringify(json),
  };
}
const gymBase = (fetchImpl, players = [], extra = {}) => ({
  schools: [{ id: "ballstate", roster: "ballstatesports.com" }],
  updated: "2027-01-15T12:00:00.000Z",
  previousPlayersUpdatedAt: null,
  previousIndex: null,
  metrics: createRunMetrics("2027-01-15T12:00:00.000Z"),
  referenceDate: resolveReferenceDate("2027-01-15"),
  fetchRosterFor: async () => new Map(),
  fetchImpl,
  sleep: async () => {},
  retryBaseMs: 1,
  maxAttempts: 1,
  providerGapsMs: { roadtonationals: 0 },
  players,
  teamStats: [],
  ...extra,
});
function gymFetch({ currentMeets, previousMeets, currentRoster, previousRoster, dashboardFailure = false }) {
  return async (url) => {
    if (url.includes("/api/women/dashboard/2027/9")) {
      if (dashboardFailure) return mockResponse({ error: "down" }, 503);
      return mockResponse({
        roster: currentRoster,
        meets: currentMeets.length ? [{ team_score: "196.0" }] : [],
        ranks: { team: "10" },
      });
    }
    if (url.includes("/api/women/dashboard/2026/9")) {
      return mockResponse({
        roster: previousRoster,
        meets: [{ team_score: "195.0" }],
        ranks: { team: "12" },
      });
    }
    if (url.includes("/api/women/gymnast/2027/1")) return mockResponse({ meets: currentMeets });
    if (url.includes("/api/women/gymnast/2026/1")) return mockResponse({ meets: previousMeets });
    return mockResponse({ roster: [], meets: [] });
  };
}
const roster2027 = [{ id: 1, fname: "Abby", lname: "Brushwood", school_year: 2, hometown: "Muncie", events: "AA" }];
const roster2026 = [{ id: 1, fname: "Abby", lname: "Brushwood", school_year: 1, hometown: "Muncie", events: "AA" }];
const meets2027 = [
  { vault: 9.8, bars: 9.7, beam: 9.6, floor: 9.9, all_around: 39.0 },
  { vault: 9.9, bars: 9.8, beam: 9.7, floor: 9.8, all_around: 39.2 },
];
const meets2026 = [{ vault: 9.7, bars: 9.6, beam: 9.5, floor: 9.6, all_around: 38.4 }];
{
  const ctx = gymBase(gymFetch({
    currentMeets: meets2027,
    previousMeets: meets2026,
    currentRoster: roster2027,
    previousRoster: roster2026,
  }));
  await importGymnastics(ctx);
  const player = ctx.players.find((p) => p.name === "Abby Brushwood");
  ok("gym 2027 player exists", Boolean(player));
  const line2027 = player.seasonStats.find((l) => l.season === "2027");
  const line2026 = player.seasonStats.find((l) => l.season === "2026");
  ok("gym 2027 scores requested and populated", line2027?.stats.gymMeets === 2);
  ok("gym 2027 apparatus averages update", line2027?.stats.gymVaultAverage === 9.85 && line2027?.stats.gymAllAroundAverage === 39.1);
  ok("gym 2027 apparatus highs update", line2027?.stats.gymVaultHigh === 9.9 && line2027?.stats.gymAllAroundHigh === 39.2);
  ok("gym 2026 historical performance preserved", line2026?.stats.gymVaultAverage === 9.7 && line2026?.stats.gymMeets === 1);
  ok("gym current plan includes 2027", getSportSeason("gym", resolveReferenceDate("2027-01-15")).label === "2027");

  // Repeated import must not duplicate players or season lines.
  const snapshot = JSON.stringify(ctx.players.sort((a, b) => a.id.localeCompare(b.id)));
  await importGymnastics({ ...ctx, metrics: createRunMetrics(), updated: "2027-01-16T12:00:00.000Z" });
  eq("repeated gym import creates no duplicate players", ctx.players.length, 1);
  eq("repeated gym import keeps one line per season", ctx.players[0].seasonStats.length, 2);
  const normalized = (list) => JSON.stringify(list.map((p) => ({ ...p, seasonStats: (p.seasonStats || []).map((l) => l.season) })));
  eq("repeated gym import adds no duplicate season lines", normalized([ctx.players[0]]), normalized([JSON.parse(snapshot)[0]]));

  // Preseason empty current season must not erase valid 2027 scores.
  const existing = structuredClone(ctx.players);
  const preseason = gymBase(
    gymFetch({ currentMeets: [], previousMeets: [], currentRoster: roster2027, previousRoster: roster2026 }),
    existing,
    { updated: "2027-01-20T12:00:00.000Z" },
  );
  await importGymnastics(preseason);
  const afterPreseason = preseason.players[0].seasonStats.find((l) => l.season === "2027");
  ok("empty preseason data preserves current-season stats", afterPreseason?.stats.gymMeets === 2 && afterPreseason?.stats.gymVaultAverage === 9.85);

  // Provider outage: no overwrite of generated data, metrics record failure.
  const beforeOutage = JSON.stringify(preseason.players);
  const outage = gymBase(
    gymFetch({ currentMeets: [], previousMeets: [], currentRoster: roster2027, previousRoster: roster2026, dashboardFailure: true }),
    structuredClone(preseason.players),
  );
  await importGymnastics(outage);
  const gymMetric = outage.metrics.providers.roadtonationals;
  ok("gym outage counted", gymMetric.failures > 0 && gymMetric.ok === false);
  ok("gym outage preserves last verified players", JSON.stringify(outage.players) === beforeOutage);
}

/* ------------------------------------- HTTP backoff, 429, circuit breaker */
{
  const sleeps = [];
  let calls = 0;
  const policy = createHttpPolicy({
    fetchImpl: async () => {
      calls += 1;
      if (calls === 1) return mockResponse({}, 429, { "retry-after": "2" });
      return mockResponse({ ok: true });
    },
    sleep: async (ms) => { sleeps.push(ms); },
    retryBaseMs: 50,
    retryMaxMs: 5000,
    providerGapsMs: { swimcloud: 0 },
    random: () => 0.5,
  });
  const metrics = createRunMetrics();
  const result = await policy.request("https://example.test/a", {
    provider: "swimcloud", sportId: "wswim", parse: "json", metrics,
  });
  ok("retry after 429 succeeds", result.ok === true && calls === 2);
  ok("Retry-After header respected", sleeps.includes(2000));
  ok("rate limit incident recorded", metrics.providers.swimcloud.rateLimitIncidents === 1);

  // Persistent outage opens the circuit breaker and skips later requests.
  let outageCalls = 0;
  const outagePolicy = createHttpPolicy({
    fetchImpl: async () => { outageCalls += 1; return mockResponse({}, 503); },
    sleep: async () => {},
    retryBaseMs: 1,
    maxAttempts: 2,
    circuitThreshold: 3,
    providerGapsMs: { tfrrs: 0 },
    random: () => 0.5,
  });
  const outageMetrics = createRunMetrics();
  const first = await outagePolicy.request("https://example.test/1", { provider: "tfrrs", sportId: "track", metrics: outageMetrics });
  const second = await outagePolicy.request("https://example.test/2", { provider: "tfrrs", sportId: "track", metrics: outageMetrics });
  const callsAfterOpen = outageCalls;
  const third = await outagePolicy.request("https://example.test/3", { provider: "tfrrs", sportId: "track", metrics: outageMetrics });
  ok("outage requests fail without throwing", first.ok === false && second.ok === false);
  ok("circuit breaker opens after repeated failures", outagePolicy.isCircuitOpen("tfrrs") === true);
  ok("open circuit skips provider requests", third.skipped === true && outageCalls === callsAfterOpen);
  ok("failed provider stops attempts once circuit opens", callsAfterOpen <= 4);
  ok("failure metric recorded", outageMetrics.providers.tfrrs.failures >= 1 && outageMetrics.providers.tfrrs.ok === false);
}

/* ------------------------------------ monitoring + preservation of history */
{
  const player = {
    id: "ballstate-gym-abby-brushwood",
    schoolId: "ballstate",
    sportId: "gym",
    name: "Abby Brushwood",
    stats: { gymVaultAverage: 9.85, gymAllAroundAverage: 39.1 },
    seasonStats: [
      { season: "2027", stats: { gymVaultAverage: 9.85, gymVaultHigh: 9.9 } },
      { season: "2026", stats: { gymVaultAverage: 9.7, gymVaultHigh: 9.7 } },
    ],
  };
  const coverage = buildStatsCoverage([player]);
  const metrics = createRunMetrics();
  recordProviderOutcome(metrics, "roadtonationals", "gym", { ok: true, recordsAdded: 2, recordsUpdated: 1 });
  recordProviderOutcome(metrics, "swimcloud", "wswim", { ok: false, rateLimited: true, error: "rate_limited" });
  let state = applyRunToState(emptyMonitoringState(), {
    runAt: "2027-01-15T12:00:00.000Z",
    referenceDate: "2027-01-15",
    metrics,
    coverage,
    statKeysBySport: collectStatKeysBySport([player]),
    dueSports: ["gym", "wswim"],
    ok: true,
  });
  ok("monitoring records last success by provider", Boolean(state.providers.roadtonationals.lastSuccessAt));
  ok("monitoring records added/updated records", state.providers.roadtonationals.recordsAdded === 2 && state.providers.roadtonationals.recordsUpdated === 1);
  ok("monitoring records rate-limit incident", state.providers.swimcloud.rateLimitIncidents === 1 && state.providers.swimcloud.lastStatus === "failed");
  ok("authorization status is internal metadata", PROVIDER_AUTHORIZATION.flowrestling.authorization === "restricted_not_authorized" && PROVIDER_AUTHORIZATION.trackwrestling.authorization === "restricted_not_authorized");
  ok("monitoring coverage snapshot stored", state.coverage.totals.playersWithAnyStats === 1);

  // Unexpected coverage decrease: previous had 10 current, now 1.
  const bigPlayer = (id) => ({ ...player, id, name: `Player ${id}` });
  const manyCoverage = buildStatsCoverage(Array.from({ length: 10 }, (_, i) => bigPlayer(i)));
  let baseline = applyRunToState(emptyMonitoringState(), {
    runAt: "2027-01-15T12:00:00.000Z", referenceDate: "2027-01-15", coverage: manyCoverage, ok: true,
  });
  const dropped = applyRunToState(baseline, {
    runAt: "2027-01-16T12:00:00.000Z", referenceDate: "2027-01-16", coverage, ok: true,
  });
  ok("coverage drop alert raised", dropped.alerts.coverageDrops.length > 0);

  // Failed run preserves last verified coverage and last successful timestamps.
  const failed = applyRunToState(state, {
    runAt: "2027-01-17T12:00:00.000Z",
    referenceDate: "2027-01-17",
    metrics: createRunMetrics(),
    coverage: null,
    ok: false,
    error: "provider timeout",
  });
  eq("failed run preserves last verified coverage", failed.coverage.totals.playersWithAnyStats, state.coverage.totals.playersWithAnyStats);
  ok("failed run preserves provider last success", failed.providers.roadtonationals.lastSuccessAt === state.providers.roadtonationals.lastSuccessAt);
  ok("failed run recorded in lastRun", failed.lastRun.ok === false && failed.lastRun.error === "provider timeout");

  // Missing institutions/categories.
  const missingInst = findMissingInstitutions(state.coverage, resolveReferenceDate("2027-09-15"));
  ok("missing institutions detected after membership change", missingInst.some((m) => m.schoolId === "delaware" && m.sportId === "fhockey"));
  const missingCats = findMissingCategories({ wswim: ["gymVaultAverage"], football: [] });
  ok("missing stat categories detected", missingCats.some((m) => m.sportId === "wswim" && m.category === "swim") && missingCats.some((m) => m.sportId === "football" && m.category === "*"));
  const markdown = formatDataHealthMarkdown(state);
  ok("monitoring markdown includes authorization and alerts", /Authorization/i.test(markdown) && /Coverage/i.test(markdown));

  // Save/load round trip and admin-only presentation.
  const dir = await mkdtemp(path.join(os.tmpdir(), "mac-monitoring-"));
  try {
    const statusPath = path.join(dir, "status.json");
    await saveMonitoringState(state, statusPath);
    const loaded = await loadMonitoringState(statusPath);
    eq("monitoring state round-trips", loaded.providers.roadtonationals.recordsAdded, 2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/* --------------------------------------------------------- refresh lock */
{
  const dir = await mkdtemp(path.join(os.tmpdir(), "mac-lock-"));
  try {
    const lockPath = path.join(dir, "refresh.lock");
    const now = Date.now();
    const first = await acquireRefreshLock(lockPath, { now });
    ok("first refresh lock acquired", first.acquired === true);
    const second = await acquireRefreshLock(lockPath, { now });
    ok("overlapping refresh lock refused", second.acquired === false && second.reason === "locked");
    await first.release();
    const third = await acquireRefreshLock(lockPath, { now });
    ok("lock reacquired after release", third.acquired === true);
    await third.release();
    const staleFirst = await acquireRefreshLock(lockPath, { now });
    const stale = await acquireRefreshLock(lockPath, { now: now + 7 * 3600 * 1000 });
    ok("stale lock can be recovered", stale.acquired === true);
    await stale.release();
    await staleFirst.release();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/* -------------------------------------------- parsers for new integrations */
{
  const teamHtml = `<html><body><table><thead><tr><th>DATE</th><th>MEET</th></tr></thead><tbody>
  <tr><td>Feb 28</td><td><a href="/results/12345/2026-indoor">2026 MAC Indoor Championships</a></td></tr>
  <tr><td>May 14</td><td><a href="/results/12346/2026-outdoor">2026 MAC Outdoor Championships</a></td></tr>
  </tbody></table></body></html>`;
  const team = parseTfrrsTeamPage(teamHtml);
  ok("TFRRS team page exposes meet links", Array.isArray(team.meets) && team.meets.length >= 2);
  ok("TFRRS indoor/outdoor distinction", classifyTfrrsDiscipline("MAC Indoor Championships") === "indoor" && classifyTfrrsDiscipline("MAC Outdoor Championships") === "outdoor" && classifyTfrrsDiscipline("NCAA Cross Country Championships") === "cross_country");
  const eventHtml = `<html><body><table><thead><tr><th>PL</th><th>NAME</th><th>YEAR</th><th>TEAM</th><th>TIME</th></tr></thead>
  <tbody><tr><td>1</td><td>Jane Doe</td><td>JR</td><td>Ball State</td><td>7.25</td></tr></tbody></table></body></html>`;
  const event = parseTfrrsEventResults(eventHtml);
  ok("TFRRS event results parsed", Array.isArray(event.rows) && event.rows.length === 1 && event.rows[0].marks[0] === "7.25");

  const regattaHtml = `<html><head><title>MAC Rowing Championship</title></head><body>
  <a href="/news/2027/5/1/rowing-championship-recap.aspx">Championship Recap</a>
  <table><thead><tr><th>Boat</th><th>Place</th><th>Time</th></tr></thead>
  <tbody><tr><td>Varsity 8</td><td>1st</td><td>6:32.1</td></tr><tr><td>Varsity 4</td><td>3rd</td><td>7:10.5</td></tr></tbody></table></body></html>`;
  const links = parseRowingScheduleLinks(regattaHtml, "https://ballstatesports.com");
  ok("rowing recap links discovered", links.length >= 1);
  const regatta = parseRowingRegattaResults(regattaHtml);
  ok("rowing boat rows parsed", regatta.rows.length === 2);
  eq("rowing team summary", summarizeRowingRegattaResults(regatta.rows), {
    rowingBoatResults: 2, rowingBoatWins: 1, rowingPodiumFinishes: 2, rowingBestFinish: 1,
  });

  const wrestlingHtml = `<html><body>
  <div>Wrestling Fri, Dec 11 , Final 24 Win 13 Recap</div>
  <div>Wrestling Fri, Dec 18 , Final 6 Loss 31 Recap</div>
  <div>Wrestling Fri, Jan 8 , All Day vs David H. Lehman F&M Open Recap</div>
  <div>Wrestling Sat, Mar 6 , All Day at MAC Championships Recap 2nd place</div>
  </body></html>`;
  const events = parseWrestlingSchedulePage(wrestlingHtml);
  const duals = events.filter((e) => e.type === "dual");
  ok("wrestling dual results parsed", duals.length === 2 && duals[0].outcome === "win" && duals[0].teamScore === 24);
  const summary = summarizeWrestlingSchedule(events);
  ok("wrestling dual/tournament summary", summary.wrestlingDualWins === 1 && summary.wrestlingDualLosses === 1 && summary.wrestlingTournaments >= 1);
}


/* ------------------------------------------- rowing / wrestling wiring */
{
  const baseCtx = (school, scheduleHtml, resultHtml) => ({
    schools: [school],
    players: [],
    teamStats: [],
    previousIndex: null,
    previousPlayersUpdatedAt: null,
    updated: "2027-01-15T12:00:00.000Z",
    referenceDate: resolveReferenceDate("2027-01-15"),
    metrics: createRunMetrics("2027-01-15T12:00:00.000Z"),
    fetchRosterFor: async () => new Map([["1", { name: "Test Athlete", year: "SO", position: "Rowing" }]]),
    fetchImpl: async (url) => {
      if (String(url).includes("/news/")) return mockResponse({ html: resultHtml }, 200);
      const html = String(url).includes("/schedule") ? scheduleHtml : "";
      return { ok: Boolean(html), status: html ? 200 : 404, headers: { get: () => null }, text: async () => html, json: async () => ({}) };
    },
    sleep: async () => {},
    retryBaseMs: 1,
    maxAttempts: 1,
    providerGapsMs: { sidearm: 0 },
  });
  const regattaHtml = `<html><body><table><thead><tr><th>Boat</th><th>Place</th><th>Time</th></tr></thead>
  <tbody><tr><td>Varsity 8</td><td>1st</td><td>6:32.1</td></tr></tbody></table></body></html>`;
  const rowingCtx = baseCtx(
    { id: "easternmichigan", roster: "emueagles.com" },
    `<a href="/news/2027/5/1/rowing-recap.aspx">Regatta Recap</a>`,
    regattaHtml,
  );
  await importRowing(rowingCtx);
  const rowingBlock = rowingCtx.teamStats.find((b) => b.sportId === "rowing");
  ok("rowing importer stores published boat results", rowingBlock?.stats.rowingBoatWins === 1);
  ok("rowing importer keeps roster players", rowingCtx.players.length === 1);

  const wrestlingCtx = baseCtx(
    { id: "centralmichigan", roster: "cmuchippewas.com" },
    `<div>Wrestling Fri, Dec 11 , Final 24 Win 13 Recap</div><div>Wrestling Fri, Dec 18 , Final 6 Loss 31 Recap</div>`,
    "",
  );
  await importWrestling(wrestlingCtx);
  const wrestlingBlock = wrestlingCtx.teamStats.find((b) => b.sportId === "wrestling");
  ok("wrestling importer stores official dual results", wrestlingBlock?.stats.wrestlingDualWins === 1 && wrestlingBlock?.stats.wrestlingDualLosses === 1);
}

/* ------------------------------------------ scheduled workflow invocation */
{
  const workflow = await readFile(path.join(ROOT, ".github/workflows/refresh-data.yml"), "utf8");
  ok("workflow invokes new refresh entrypoint", workflow.includes("npm run refresh:sports"));
  ok("workflow prevents overlapping jobs", /concurrency:/.test(workflow) && /cancel-in-progress:\s*false/.test(workflow));
  ok("workflow commits monitoring files", workflow.includes("server/data/dataRefreshStatus.json") && workflow.includes("docs/data-refresh-status.md"));
  ok("workflow allows monitoring files in change check", /data-refresh-status/.test(workflow));

  const pkg = JSON.parse(await readFile(path.join(ROOT, "package.json"), "utf8"));
  ok("package refresh script points at orchestrator", pkg.scripts["refresh:sports"] === "node scripts/refresh-sports.mjs");
  const orchestrator = await readFile(path.join(ROOT, "scripts/refresh-sports.mjs"), "utf8");
  ok("orchestrator spawns fetch-mac-stats with due sports", orchestrator.includes("fetch-mac-stats.mjs") && orchestrator.includes("REFRESH_DUE") && orchestrator.includes("SCHEDULED_REFRESH"));
  const fetchStats = await readFile(path.join(ROOT, "scripts/fetch-mac-stats.mjs"), "utf8");
  ok("main pipeline imports supplemental importers", fetchStats.includes("importSupplementalSports") && fetchStats.includes("dueSports"));
  const supplemental = await readFile(path.join(ROOT, "scripts/lib/supplementalStats.mjs"), "utf8");
  for (const importer of ["importGymnastics", "importSwimming", "importTrack", "importCrossCountry", "importGolf", "importTennis", "importRowing", "importWrestling", "importAffiliateRosters"]) {
    ok(`supplemental pipeline defines ${importer}`, new RegExp(`(?:async )?function ${importer}\\(`).test(supplemental));
  }
  ok("main pipeline invokes supplemental pipeline", /await importSupplementalSports\(/.test(fetchStats));
  const operations = await readFile(path.join(ROOT, "server/routes/operations.ts"), "utf8");
  ok("admin-only data-health endpoint exists", operations.includes('router.get("/data-health", requireOperationsAdmin'));
}

console.log(`\nData maintenance verification passed (${passed} checks).`);
