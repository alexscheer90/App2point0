/**
 * Supplemental MAC sport importers used by scripts/fetch-mac-stats.mjs.
 *
 * Covers the sports without an NCAA stats feed:
 *   - women's swimming & diving (SwimCloud JSON API, individual events,
 *     diving and relays, current and previous season)
 *   - gymnastics (Road to Nationals API, current roster + 2026 scores and
 *     team totals; 2027 scores only exist after the first meet)
 *   - track & field and cross country (TFRRS team pages, top qualifiers and
 *     the MAC cross country championship results)
 *   - men's and women's golf (school schedule results + Golfstat player
 *     leaderboards)
 *   - women's rowing (rosters; meet results have no reliable published feed)
 *
 * Every importer matches rows to rosters by normalized name, keeps unmatched
 * real athletes, preserves existing/previous stats, and never turns a missing
 * value into zero.
 */

import { isMacMemberForSport } from "./macSportMembership.mjs";
import { parseTennisSeason } from "./tennisStatsParsing.mjs";
import { preserveSeasonStats } from "./sidearmStatsParsing.mjs";
import {
  currentSeasonLabel,
  currentSeasonLabels,
  recentSeasonLabels,
  resolveReferenceDate,
  seasonYearRange,
  getSportSeason,
} from "./seasonCalendar.mjs";
import {
  createRunMetrics,
  recordProviderOutcome,
} from "./dataMonitoring.mjs";
import { browserHeaders, createHttpPolicy } from "./httpPolicy.mjs";
import {
  createSwimcloudProvider,
  createTfrrsProvider,
  createFlowrestlingProvider,
} from "./providers/index.mjs";
import {
  SWIMCLOUD_TEAM_IDS,
  SWIM_EVENTS,
  SWIM_RELAY_EVENTS,
  parseSwimcloudTopTimes,
  parseSwimcloudRelayTopTimes,
  mergeSwimcloudEntries,
} from "./swimcloudParsing.mjs";
import {
  GYMNASTICS_TEAM_IDS,
  parseRtnRoster,
  summarizeGymnastMeets,
  summarizeTeamDashboard,
} from "./gymnasticsParsing.mjs";
import {
  parseTfrrsTeamPage,
  parseTfrrsTopQualifiers,
  parseTfrrsXcResults,
  parseTfrrsMeetPage,
  parseTfrrsEventResults,
  tfrrsTrackEventKey,
  tfrrsMarkValue,
  betterTfrrsValue,
  classifyTfrrsDiscipline,
} from "./tfrrsParsing.mjs";
import {
  parseSidearmGolfSchedule,
  parseGolfstatLeaderboard,
  summarizeGolfPlayers,
  golfPlayerStatsToStatKeys,
  summarizeGolfTeamSchedule,
  normalizeGolfName,
} from "./golfParsing.mjs";
import { parseRowingRegattaResults, parseRowingScheduleLinks, summarizeRowingRegattaResults } from "./rowingParsing.mjs";
import { parseWrestlingSchedulePage, summarizeWrestlingSchedule } from "./wrestlingDualParsing.mjs";

function referenceDate(ctx) {
  if (ctx.referenceDate instanceof Date) return ctx.referenceDate;
  return resolveReferenceDate(ctx.referenceDate);
}

function seasonsFor(ctx) {
  if (!ctx.seasons) ctx.seasons = currentSeasonLabels(referenceDate(ctx));
  return ctx.seasons;
}

function currentSeasonFor(ctx, sportId) {
  return seasonsFor(ctx)[sportId] || currentSeasonLabel(sportId, referenceDate(ctx));
}

function membershipDate(ctx) {
  return referenceDate(ctx);
}

function httpFor(ctx) {
  if (!ctx._http) {
    ctx._http = createHttpPolicy({
      fetchImpl: ctx.fetchImpl,
      sleep: ctx.sleep,
      retryBaseMs: ctx.retryBaseMs ?? 300,
      retryMaxMs: ctx.retryMaxMs ?? 4000,
      maxAttempts: ctx.maxAttempts ?? 3,
      circuitThreshold: ctx.circuitThreshold ?? 5,
      providerGapsMs: { roadtonationals: 1100, swimcloud: 450, tfrrs: 180, ...(ctx.providerGapsMs || {}) },
    });
  }
  return ctx._http;
}

async function fetchText(ctx, url, { provider = "sidearm", sportId = "", attempts = 3, headers = null } = {}) {
  return httpFor(ctx).getText(url, {
    provider,
    sportId,
    attempts,
    metrics: ctx.metrics,
    headers: headers || browserHeaders("html"),
  });
}

async function fetchJson(ctx, url, { provider = "sidearm", sportId = "", attempts = 3 } = {}) {
  return httpFor(ctx).getJson(url, {
    provider,
    sportId,
    attempts,
    metrics: ctx.metrics,
    headers: browserHeaders("json"),
  });
}

function ensureMetrics(ctx) {
  if (!ctx.metrics) ctx.metrics = createRunMetrics(new Date().toISOString());
  if (!ctx._counts) ctx._counts = {};
  return ctx.metrics;
}

function countEntry(ctx, sportId) {
  ensureMetrics(ctx);
  if (!ctx._counts[sportId]) ctx._counts[sportId] = { added: 0, updated: 0 };
  return ctx._counts[sportId];
}

function noteAdded(ctx, sportId) {
  countEntry(ctx, sportId).added += 1;
}

function noteUpdated(ctx, sportId) {
  countEntry(ctx, sportId).updated += 1;
}

function snapshotCounts(ctx, sportIds) {
  ensureMetrics(ctx);
  const snap = {};
  for (const sportId of sportIds) snap[sportId] = { ...(ctx._counts[sportId] || { added: 0, updated: 0 }) };
  return snap;
}

function finishImport(ctx, provider, sportId, snapshot, { ok = true, error = null, rateLimited = false } = {}) {
  const now = { ...(ctx._counts?.[sportId] || { added: 0, updated: 0 }) };
  const before = snapshot?.[sportId] || { added: 0, updated: 0 };
  recordProviderOutcome(ctx.metrics, provider, sportId, {
    ok,
    error,
    rateLimited,
    recordsAdded: Math.max(0, now.added - before.added),
    recordsUpdated: Math.max(0, now.updated - before.updated),
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  async function run() {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

function nameKey(name) {
  return String(name ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter((part) => part && !["jr", "sr", "ii", "iii", "iv", "v"].includes(part))
    .join(" ");
}

function playerNameKey(name) {
  const key = nameKey(name);
  const parts = key.split(" ");
  if (parts.length === 2) {
    // Some feeds print "Last, First" as "First Last" and others keep the
    // natural order. Allow matching a reversed name as a fallback.
    return key;
  }
  return key;
}

function findPlayer(players, schoolId, sportId, name) {
  const target = playerNameKey(name);
  const reversed = target.split(" ").reverse().join(" ");
  return players.find((player) => {
    if (player.schoolId !== schoolId || player.sportId !== sportId) return false;
    const key = playerNameKey(player.name);
    return key === target || key === reversed;
  });
}

function slugName(name) {
  return nameKey(name).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "athlete";
}

function mergeSeasonStats(player, currentSeason, incoming, history) {
  const bySeason = new Map();
  for (const line of player.seasonStats || []) {
    if (!line || typeof line.season !== "string") continue;
    bySeason.set(line.season, { ...(line.stats || {}) });
  }
  if (incoming && Object.keys(incoming).length > 0) {
    const merged = { ...(bySeason.get(currentSeason) || {}) };
    for (const [key, value] of Object.entries(incoming)) {
      if (value === undefined || value === null || !Number.isFinite(value)) continue;
      const previous = merged[key];
      if (previous === undefined) merged[key] = value;
      else if (key.endsWith("Seconds")) merged[key] = Math.min(previous, value);
      else if (key.endsWith("Points") || key.endsWith("Meters") || key.includes("High")) merged[key] = Math.max(previous, value);
      else merged[key] = value;
    }
    bySeason.set(currentSeason, merged);
  }
  for (const [season, stats] of Object.entries(history || {})) {
    if (!stats || Object.keys(stats).length === 0) continue;
    bySeason.set(season, { ...(bySeason.get(season) || {}), ...stats });
  }
  const currentStats = bySeason.get(currentSeason) || {};
  const historyMap = {};
  for (const [season, stats] of bySeason.entries()) {
    if (season !== currentSeason) historyMap[season] = stats;
  }
  return { currentStats, historyMap };
}

function findPreviousFor(player, ctx) {
  const index = ctx.previousIndex;
  if (!index) return null;
  const candidates = [];
  const byId = index.byId?.get(player.id);
  if (byId) candidates.push(byId);
  if (player.rosterBioId) {
    const byBio = index.byBio?.get(`${player.schoolId}|${player.sportId}|${player.rosterBioId}`);
    if (byBio && !candidates.includes(byBio)) candidates.push(byBio);
  }
  for (const previous of candidates) {
    if (previous.schoolId !== player.schoolId || previous.sportId !== player.sportId) continue;
    if (
      previous.rosterBioId &&
      player.rosterBioId &&
      String(previous.rosterBioId) !== String(player.rosterBioId)
    ) {
      continue;
    }
    return previous;
  }
  return null;
}

export function upsertPlayer(ctx, input) {
  const { players, updated, previousPlayersUpdatedAt } = ctx;
  const currentSeason = currentSeasonFor(ctx, input.sportId);
  if (!currentSeason) return null;
  if (!isMacMemberForSport(input.schoolId, input.sportId, membershipDate(ctx))) return null;
  let player = input.bioId
    ? players.find(
        (row) =>
          row.schoolId === input.schoolId &&
          row.sportId === input.sportId &&
          row.rosterBioId === String(input.bioId),
      )
    : null;
  const incomingProviderIds = {};
  for (const [providerId, value] of Object.entries(input.providerIds || {})) {
    if (value !== undefined && value !== null && String(value).trim()) {
      incomingProviderIds[providerId] = String(value).trim();
    }
  }
  if (!player && Object.keys(incomingProviderIds).length > 0) {
    player = players.find(
      (row) =>
        row.schoolId === input.schoolId &&
        row.sportId === input.sportId &&
        row.providerIds &&
        Object.entries(incomingProviderIds).some(
          ([providerId, value]) => row.providerIds[providerId] && String(row.providerIds[providerId]) === value,
        ),
    );
  }
  if (!player && input.matchName) {
    player = findPlayer(players, input.schoolId, input.sportId, input.matchName);
  }
  if (!player && input.name) player = findPlayer(players, input.schoolId, input.sportId, input.name);
  if (!player) {
    const id = `${input.schoolId}-${input.sportId}-${slugName(input.name)}`;
    if (players.some((row) => row.id === id)) return null;
    player = {
      id,
      schoolId: input.schoolId,
      sportId: input.sportId,
      name: input.name,
      ...(input.position ? { position: input.position } : {}),
      ...(input.year ? { year: input.year } : {}),
      ...(input.height ? { height: input.height } : {}),
      ...(input.weight ? { weight: input.weight } : {}),
      ...(input.hometown ? { hometown: input.hometown } : {}),
      ...(input.previousSchool ? { previousSchool: input.previousSchool } : {}),
      ...(input.imageUrl ? { imageUrl: input.imageUrl } : {}),
      ...(input.number ? { number: input.number } : {}),
      ...(Object.keys(incomingProviderIds).length > 0 ? { providerIds: incomingProviderIds } : {}),
      stats: {},
      seasonStats: [{ season: currentSeason, stats: {} }],
    };
    players.push(player);
  } else {
    for (const field of ["position", "year", "height", "weight", "hometown", "previousSchool", "imageUrl", "number"]) {
      if (!player[field] && input[field]) player[field] = input[field];
      if (field === "year" && !["FR", "SO", "JR", "SR", "GR"].includes(String(player.year ?? ""))) {
        if (input.year) player.year = input.year;
        else delete player.year;
      }
    }
    for (const [providerId, value] of Object.entries(incomingProviderIds)) {
      if (!player.providerIds) player.providerIds = {};
      if (!player.providerIds[providerId]) player.providerIds[providerId] = value;
    }
  }
  const beforeSnapshot = JSON.stringify({ stats: player.stats || {}, seasonStats: player.seasonStats || [] });
  const hadAnyStats = Object.values(player.stats || {}).some((value) => typeof value === "number" && Number.isFinite(value));
  const season = input.season || currentSeason;
  const incoming = season === currentSeason ? input.stats || {} : {};
  const history = season === currentSeason ? input.history || {} : { ...(input.history || {}), [season]: input.stats || {} };
  const { currentStats, historyMap } = mergeSeasonStats(player, currentSeason, incoming, history);
  const preserved = preserveSeasonStats({
    currentSeason,
    currentStats,
    history: historyMap,
    previousPlayer: findPreviousFor(player, ctx),
    updatedAt: updated,
    previousUpdatedAt: previousPlayersUpdatedAt,
  });
  player.stats = preserved.stats;
  player.seasonStats = preserved.seasonStats;
  const hasAnyStats = Object.values(player.stats || {}).some((value) => typeof value === "number" && Number.isFinite(value));
  const afterSnapshot = JSON.stringify({ stats: player.stats || {}, seasonStats: player.seasonStats || [] });
  if (afterSnapshot !== beforeSnapshot) {
    if (hasAnyStats && !hadAnyStats) noteAdded(ctx, input.sportId);
    else if (hasAnyStats) noteUpdated(ctx, input.sportId);
  }
  return player;
}

export function addTeamBlock(ctx, { schoolId, sportId, season, stats }) {
  if (!isMacMemberForSport(schoolId, sportId, membershipDate(ctx))) return;
  const clean = {};
  for (const [key, value] of Object.entries(stats || {})) {
    if (typeof value === "number" && Number.isFinite(value)) clean[key] = value;
  }
  if (Object.keys(clean).length === 0) return;
  const id = `${schoolId}-${sportId}-${season}`;
  const existing = ctx.teamStats.find((block) => block.id === id);
  if (existing) {
    const before = JSON.stringify(existing.stats || {});
    existing.stats = { ...existing.stats, ...clean };
    existing.lastUpdated = ctx.updated;
    if (JSON.stringify(existing.stats) !== before) noteUpdated(ctx, sportId);
    return;
  }
  noteAdded(ctx, sportId);
  ctx.teamStats.push({
    id,
    schoolId,
    sportId,
    season,
    stats: clean,
    lastUpdated: ctx.updated,
  });
}

/* ----------------------------------------------------------- gymnastics */

export async function importGymnastics(ctx) {
  if (ctx.skipGymnastics) return;
  const date = referenceDate(ctx);
  const currentYear = Number(currentSeasonFor(ctx, "gym"));
  const years = [currentYear, currentYear - 1];
  const snapshot = snapshotCounts(ctx, ["gym"]);
  const rateLimitBefore = ctx.metrics?.providers?.roadtonationals?.rateLimitIncidents || 0;
  let currentWithScores = 0;
  let dashboardsRead = 0;
  let dashboardFailures = 0;

  for (const schoolId of Object.keys(GYMNASTICS_TEAM_IDS)) {
    if (!isMacMemberForSport(schoolId, "gym", membershipDate(ctx))) continue;
    const teamId = GYMNASTICS_TEAM_IDS[schoolId];
    const dashboards = {};
    const currentDashboard = await fetchJson(
      ctx,
      `https://www.roadtonationals.com/api/women/dashboard/${currentYear}/${teamId}`,
      { provider: "roadtonationals", sportId: "gym" },
    );
    if (currentDashboard) {
      dashboards[currentYear] = currentDashboard;
      dashboardsRead += 1;
    } else {
      // If the current-season dashboard is unavailable, do not touch this
      // school at all: skip historical fetches and keep the last verified data.
      dashboardFailures += 1;
      console.log(`   gym ${schoolId.padEnd(16)} current dashboard unavailable; keeping last verified data`);
      continue;
    }
    const previousDashboard = await fetchJson(
      ctx,
      `https://www.roadtonationals.com/api/women/dashboard/${currentYear - 1}/${teamId}`,
      { provider: "roadtonationals", sportId: "gym" },
    );
    if (previousDashboard) {
      dashboards[currentYear - 1] = previousDashboard;
      dashboardsRead += 1;
    } else {
      dashboardFailures += 1;
    }

    for (const year of years) {
      const dashboard = dashboards[year];
      if (!dashboard) continue;
      // A dashboard with no scored meet yet returns {} and is skipped, so a
      // previous verified block is never replaced with preseason emptiness.
      const teamStats = summarizeTeamDashboard(dashboard);
      addTeamBlock(ctx, { schoolId, sportId: "gym", season: String(year), stats: teamStats });
    }

    const currentRoster = parseRtnRoster(dashboards[currentYear]?.roster || []);
    const previousRoster = parseRtnRoster(dashboards[currentYear - 1]?.roster || []);

    const fetchScores = async (roster, year) => {
      const results = await mapLimit(roster, 2, async (entry) => {
        if (!entry.sourceId) return { entry, stats: {} };
        const json = await fetchJson(
          ctx,
          `https://www.roadtonationals.com/api/women/gymnast/${year}/${entry.sourceId}`,
          { provider: "roadtonationals", sportId: "gym" },
        );
        return { entry, stats: summarizeGymnastMeets(json?.meets || []) };
      });
      const byId = new Map();
      for (const { entry, stats } of results) {
        if (entry.sourceId) byId.set(entry.sourceId, stats);
      }
      return byId;
    };

    const currentStatsById = await fetchScores(currentRoster, currentYear);
    const previousStatsById = await fetchScores(previousRoster, currentYear - 1);

    const findPreviousEntry = (entry) =>
      previousRoster.find(
        (row) =>
          (entry.sourceId && row.sourceId === entry.sourceId) ||
          nameKey(row.name) === nameKey(entry.name),
      );

    // Current roster gets the current-season line with any scores available
    // now, and the previous season's line when the athlete also competed then.
    for (const entry of currentRoster) {
      const currentStats = currentStatsById.get(entry.sourceId) || {};
      const previousEntry = findPreviousEntry(entry);
      const previousStats = previousEntry?.sourceId
        ? previousStatsById.get(previousEntry.sourceId) || {}
        : {};
      const player = upsertPlayer(ctx, {
        schoolId,
        sportId: "gym",
        name: entry.name,
        season: String(currentYear),
        stats: currentStats,
        history: Object.keys(previousStats).length > 0 ? { [String(currentYear - 1)]: previousStats } : undefined,
        position: entry.events ? `Gymnastics (${entry.events.trim()})` : "Gymnastics",
        year: entry.year,
        hometown: entry.hometown,
      });
      if (player && Object.keys(currentStats).length > 0) currentWithScores += 1;
      if (player && Object.keys(previousStats).length > 0) {
        upsertPlayer(ctx, {
          schoolId,
          sportId: "gym",
          name: entry.name,
          matchName: entry.name,
          season: String(currentYear - 1),
          stats: previousStats,
          position: entry.events ? `Gymnastics (${entry.events.trim()})` : "Gymnastics",
          year: previousEntry?.year || entry.year,
          hometown: previousEntry?.hometown || entry.hometown,
        });
      }
    }

    // Previous-season athletes no longer on the current roster stay in the
    // archive with their historical scores (or their roster row if unscored).
    for (const entry of previousRoster) {
      const onCurrent = currentRoster.some(
        (row) =>
          (entry.sourceId && row.sourceId === entry.sourceId) ||
          nameKey(row.name) === nameKey(entry.name),
      );
      if (onCurrent) continue;
      const previousStats = entry.sourceId ? previousStatsById.get(entry.sourceId) || {} : {};
      upsertPlayer(ctx, {
        schoolId,
        sportId: "gym",
        name: entry.name,
        season: String(currentYear - 1),
        stats: previousStats,
        position: entry.events ? `Gymnastics (${entry.events.trim()})` : "Gymnastics",
        year: entry.year,
        hometown: entry.hometown,
      });
    }

    console.log(
      `   gym ${schoolId.padEnd(16)} season=${currentYear} roster=${String(currentRoster.length).padStart(2)} prevRoster=${String(previousRoster.length).padStart(2)} currentWithScores=${String([...currentStatsById.values()].filter((s) => Object.keys(s).length > 0).length).padStart(2)}`,
    );
  }

  const rateLimited =
    (ctx.metrics?.providers?.roadtonationals?.rateLimitIncidents || 0) > rateLimitBefore;
  finishImport(ctx, "roadtonationals", "gym", snapshot, {
    ok: dashboardsRead > 0 && dashboardFailures === 0,
    error: dashboardFailures > 0 ? `${dashboardFailures} dashboard request(s) failed` : null,
    rateLimited,
  });
  console.log(
    `   gym ${currentYear} current-season gymnasts with scores: ${currentWithScores}; historical ${currentYear - 1} preserved`,
  );
}

/* ------------------------------------------------------------- swimming */

async function fetchSwimcloudEvent(ctx, teamId, season, event, kind) {
  const maxPages = Math.max(1, Number(ctx.swimMaxPages ?? 4));
  const base =
    `https://www.swimcloud.com/api/splashes/top_times/?team_id=${teamId}` +
    `&gender=F&season_id=${season.seasonId}&event=${encodeURIComponent(event.event)}` +
    `&dont_group=false&page=`;
  const first = await httpFor(ctx).request(`${base}1`, {
    provider: "swimcloud",
    sportId: "wswim",
    parse: "json",
    metrics: ctx.metrics,
    headers: browserHeaders("json"),
  });
  if (!first.ok || !first.data) return { kind, event, json: null, failed: true };
  let json = first.data;
  let rows = Array.isArray(json?.results) ? [...json.results] : Array.isArray(json) ? [...json] : [];
  const pageCount = Math.min(maxPages, Math.max(1, Number(json?.page_count) || 1));
  let pagesFetched = 1;
  for (let page = 2; page <= pageCount; page += 1) {
    if (httpFor(ctx).isCircuitOpen("swimcloud")) break;
    const next = await httpFor(ctx).request(`${base}${page}`, {
      provider: "swimcloud",
      sportId: "wswim",
      parse: "json",
      metrics: ctx.metrics,
      headers: browserHeaders("json"),
    });
    if (!next.ok || !next.data) break;
    const nextRows = Array.isArray(next.data?.results)
      ? next.data.results
      : Array.isArray(next.data)
        ? next.data
        : [];
    rows = rows.concat(nextRows);
    pagesFetched += 1;
    if (nextRows.length === 0) break;
  }
  json = Array.isArray(json) ? rows : { ...json, results: rows };
  return { kind, event, json, failed: false, pagesFetched, pageCount };
}

function hasSeasonData(ctx, schoolId, sportId, season) {
  const hasPlayerLine = (ctx.players || []).some(
    (player) =>
      player.schoolId === schoolId &&
      player.sportId === sportId &&
      (player.seasonStats || []).some(
        (line) =>
          line.season === season &&
          Object.values(line.stats || {}).some((value) => typeof value === "number" && Number.isFinite(value)),
      ),
  );
  const hasTeamBlock = (ctx.teamStats || []).some(
    (block) => block.schoolId === schoolId && block.sportId === sportId && block.season === season,
  );
  return hasPlayerLine || hasTeamBlock;
}

export async function importSwimming(ctx) {
  if (ctx.skipSwimming) return;
  const snapshot = snapshotCounts(ctx, ["wswim"]);
  const rateLimitBefore = ctx.metrics?.providers?.swimcloud?.rateLimitIncidents || 0;
  const provider = createSwimcloudProvider(ctx, { upsertPlayer, addTeamBlock });
  const result = await provider.sync();
  const rateLimited = (ctx.metrics?.providers?.swimcloud?.rateLimitIncidents || 0) > rateLimitBefore;
  finishImport(ctx, "swimcloud", "wswim", snapshot, {
    ok: result.ok,
    error: result.error,
    rateLimited,
  });
  if (result.cache) {
    console.log(`   provider swimcloud cache: hits=${result.cache.hits} network=${result.cache.networkRequests} 304=${result.cache.notModified} stale=${result.cache.staleFallbacks}`);
  }
}

/* --------------------------------------------------- track & field / XC */

const TFRRS_SLUGS = {
  akron: "OH_college_{g}_Akron",
  ballstate: "IN_college_{g}_Ball_State",
  bowlinggreen: "OH_college_{g}_Bowling_Green",
  buffalo: "NY_college_{g}_Buffalo",
  centralmichigan: "MI_college_{g}_Central_Michigan",
  easternmichigan: "MI_college_{g}_Eastern_Michigan",
  kentstate: "OH_college_{g}_Kent_State",
  massachusetts: "MA_college_{g}_UMass_Amherst",
  miamioh: "OH_college_{g}_Miami_OH",
  ohio: "OH_college_{g}_Ohio_U",
  toledo: "OH_college_{g}_Toledo",
  westernmichigan: "MI_college_{g}_Western_Michigan",
};

const TFRRS_SCHOOL_NAMES = {
  akron: ["akron"],
  ballstate: ["ball state"],
  bowlinggreen: ["bowling green", "bowling green state"],
  buffalo: ["buffalo"],
  centralmichigan: ["central michigan"],
  easternmichigan: ["eastern michigan"],
  kentstate: ["kent state"],
  massachusetts: ["umass amherst", "umass", "massachusetts", "massachusetts amherst"],
  miamioh: ["miami oh", "miami (oh)", "miami (ohio)", "miami ohio", "miami"],
  ohio: ["ohio u", "ohio university", "ohio"],
  toledo: ["toledo"],
  westernmichigan: ["western michigan"],
};

function tfrrsSchoolId(teamName) {
  const key = nameKey(teamName);
  for (const [schoolId, names] of Object.entries(TFRRS_SCHOOL_NAMES)) {
    if (names.some((name) => key === nameKey(name))) return schoolId;
  }
  return null;
}

function meetYear(meet) {
  const match = `${meet?.date || ""} ${meet?.name || ""}`.match(/(20\d{2})/);
  return match ? Number(match[1]) : null;
}

function isChampionshipMeet(meet) {
  return /\bMAC\b/i.test(meet?.name || "") && /championship/i.test(meet?.name || "");
}

function normalizeTfrrsYear(value) {
  const m = String(value ?? "").toUpperCase().trim().match(/^(FR|SO|JR|SR|GR)\b/);
  return m ? m[1] : undefined;
}

function displayTrackName(name) {
  const text = String(name ?? "").trim();
  if (text.includes(",")) {
    const [last, ...first] = text.split(",");
    return `${first.join(",").trim()} ${last.trim()}`.trim();
  }
  return text;
}

export async function importCrossCountry(ctx) {
  if (ctx.skipCrossCountry) return;
  const snapshot = snapshotCounts(ctx, ["xc"]);
  const rateLimitBefore = ctx.metrics?.providers?.tfrrs?.rateLimitIncidents || 0;
  const provider = createTfrrsProvider(ctx, { upsertPlayer, addTeamBlock });
  const result = await provider.syncCrossCountry();
  const rateLimited = (ctx.metrics?.providers?.tfrrs?.rateLimitIncidents || 0) > rateLimitBefore;
  finishImport(ctx, "tfrrs", "xc", snapshot, {
    ok: result.ok,
    error: result.error,
    rateLimited,
  });
  if (result.cache) {
    console.log(`   provider tfrrs cache: hits=${result.cache.hits} network=${result.cache.networkRequests} 304=${result.cache.notModified} stale=${result.cache.staleFallbacks}`);
  }
}

export async function importTrack(ctx) {
  if (ctx.skipTrack) return;
  const snapshot = snapshotCounts(ctx, ["track"]);
  const rateLimitBefore = ctx.metrics?.providers?.tfrrs?.rateLimitIncidents || 0;
  const provider = createTfrrsProvider(ctx, { upsertPlayer, addTeamBlock });
  const result = await provider.syncTrack();
  const rateLimited = (ctx.metrics?.providers?.tfrrs?.rateLimitIncidents || 0) > rateLimitBefore;
  finishImport(ctx, "tfrrs", "track", snapshot, {
    ok: result.ok,
    error: result.error,
    rateLimited,
  });
  if (result.cache) {
    console.log(`   provider tfrrs cache: hits=${result.cache.hits} network=${result.cache.networkRequests} 304=${result.cache.notModified} stale=${result.cache.staleFallbacks}`);
  }
}

/* ----------------------------------------------------------------- golf */

const GOLF_SCHOOL_TEAM_NAMES = {
  akron: ["akron"],
  ballstate: ["ball state"],
  bowlinggreen: ["bowling green", "bowling green state"],
  buffalo: ["buffalo"],
  centralmichigan: ["central michigan"],
  easternmichigan: ["eastern michigan"],
  kentstate: ["kent state"],
  massachusetts: ["umass", "massachusetts", "umass amherst"],
  miamioh: ["miami oh", "miami (oh)", "miami (ohio)", "miami ohio", "miami university"],
  ohio: ["ohio", "ohio university"],
  toledo: ["toledo"],
  westernmichigan: ["western michigan"],
};

function golfTeamMatchesSchool(teamName, schoolId) {
  const key = normalizeGolfName(teamName);
  const names = GOLF_SCHOOL_TEAM_NAMES[schoolId] || [];
  return names.some((name) => key === normalizeGolfName(name) || key === normalizeGolfName(name).replace(/ university$/, ""));
}

export async function importGolf(ctx) {
  if (ctx.skipGolf) return;
  for (const sportId of ["mgolf", "wgolf"]) {
    const path = sportId === "mgolf" ? "mens-golf" : "womens-golf";
    const pathFor = (host) =>
      host === "ohiobobcats.com"
        ? sportId === "mgolf"
          ? "mgolf"
          : "wgolf"
        : path;
    const season = currentSeasonFor(ctx, sportId);
    const range = seasonYearRange(sportId, season) || { startYear: new Date().getFullYear(), endYear: new Date().getFullYear() + 1 };
    const snapshot = snapshotCounts(ctx, [sportId]);
    const rateLimitBefore = ctx.metrics?.providers?.sidearm?.rateLimitIncidents || 0;
    let scheduleFailures = 0;
    let schedulesRead = 0;
    for (const school of ctx.schools) {
      if (!isMacMemberForSport(school.id, sportId, membershipDate(ctx))) continue;
      let roster = new Map();
      try {
        roster = await ctx.fetchRosterFor(school.roster, sportId, season);
      } catch {
        roster = new Map();
      }
      // Add every roster athlete, even when the schedule has no results yet.
      for (const entry of roster.values()) {
        upsertPlayer(ctx, {
          schoolId: school.id,
          sportId,
          name: entry.name,
          position: entry.position || (sportId === "mgolf" ? "Men's Golf" : "Women's Golf"),
          year: entry.year,
          hometown: entry.hometown,
        });
      }
      const schedulePath = pathFor(school.roster);
      const scheduleUrls = [
        `https://${school.roster}/sports/${schedulePath}/schedule`,
        `https://${school.roster}/sports/${schedulePath}/schedule/${range.startYear}`,
        `https://${school.roster}/sports/${schedulePath}/schedule/${season}`,
      ];
      let scheduleHtml = null;
      for (const url of [...new Set(scheduleUrls)]) {
        const html = await fetchText(ctx, url, { provider: "sidearm", sportId });
        if (!html) continue;
        if (!scheduleHtml || /Golfstat|golfstat|clippd|tournament|result/i.test(html)) {
          scheduleHtml = html;
          if (/Golfstat|golfstat/i.test(html)) break;
        }
      }
      if (!scheduleHtml) {
        scheduleFailures += 1;
        console.log(`   ${sportId} ${school.id.padEnd(16)} roster=${String(roster.size).padStart(2)} schedule unreadable`);
        continue;
      }
      schedulesRead += 1;
      const events = parseSidearmGolfSchedule(scheduleHtml);
      const clippdIds = [
        ...new Set(
          [...scheduleHtml.matchAll(/scoreboard\.clippd\.com\/(?:tournaments|tournament-leaderboard)\/(\d+)/gi)].map(
            (match) => match[1],
          ),
        ),
      ];
      const teamStats = summarizeGolfTeamSchedule(events);
      addTeamBlock(ctx, { schoolId: school.id, sportId, season, stats: teamStats });

      const tids = [];
      for (const event of events) {
        if (event.status !== "completed") continue;
        if (event.tid && !tids.includes(event.tid)) tids.push(event.tid);
      }
      const playerRows = [];
      for (const tid of tids.slice(0, 10)) {
        const leaderboardHtml = await fetchText(
          ctx,
          `https://results.golfstat.com/public/leaderboards/gsnav.cfm?pg=player&tid=${encodeURIComponent(tid)}`,
          { provider: "golfstat", sportId },
        );
        if (!leaderboardHtml) continue;
        const board = parseGolfstatLeaderboard(leaderboardHtml);
        for (const row of board.players) {
          if (row.total === null || !Number.isFinite(row.total)) continue;
          if (!golfTeamMatchesSchool(row.team, school.id)) continue;
          playerRows.push({
            ...row,
            eventId: tid,
            eventName: board.title || event.eventName || "",
          });
        }
      }
      let matchedPlayers = 0;
      if (playerRows.length > 0) {
        const summaries = summarizeGolfPlayers(playerRows);
        for (const [key, summary] of Object.entries(summaries)) {
          const stats = golfPlayerStatsToStatKeys(summary);
          if (Object.keys(stats).length === 0) continue;
          const rosterEntry = [...roster.values()].find(
            (entry) => normalizeGolfName(entry.name) === key,
          );
          const sourceRow = playerRows.find((row) => normalizeGolfName(row.name) === key);
          const displayName = rosterEntry?.name || sourceRow?.name;
          if (!displayName) continue;
          const player = upsertPlayer(ctx, {
            schoolId: school.id,
            sportId,
            name: displayName,
            matchName: displayName,
            stats,
            position: rosterEntry?.position || (sportId === "mgolf" ? "Men's Golf" : "Women's Golf"),
            year: rosterEntry?.year,
            hometown: rosterEntry?.hometown,
          });
          if (player) matchedPlayers += 1;
        }
      }
      console.log(
        `   ${sportId} ${school.id.padEnd(16)} roster=${String(roster.size).padStart(2)} events=${String(teamStats.golfEvents || 0).padStart(2)} tids=${tids.length} clippd=${clippdIds.length} golfersWithStats=${matchedPlayers}`,
      );
    }
    const rateLimited = (ctx.metrics?.providers?.sidearm?.rateLimitIncidents || 0) > rateLimitBefore;
    finishImport(ctx, "sidearm", sportId, snapshot, {
      ok: schedulesRead > 0 && scheduleFailures < schedulesRead,
      error: scheduleFailures > 0 ? `${scheduleFailures} golf schedule page(s) unreadable` : null,
      rateLimited,
    });
  }
}

function entryName(rosterEntry, fallback) {
  return rosterEntry?.name || fallback;
}

/* ---------------------------------------------------------------- rowing */

export async function importRowing(ctx) {
  if (ctx.skipRowing) return;
  const date = referenceDate(ctx);
  const season = currentSeasonFor(ctx, "rowing");
  const range = seasonYearRange("rowing", season) || { startYear: new Date().getFullYear() };
  const snapshot = snapshotCounts(ctx, ["rowing"]);
  const rateLimitBefore = ctx.metrics?.providers?.sidearm?.rateLimitIncidents || 0;
  let schedulesRead = 0;
  let scheduleFailures = 0;
  let regattasWithResults = 0;
  for (const school of ctx.schools) {
    if (!isMacMemberForSport(school.id, "rowing", membershipDate(ctx))) continue;
    let roster = new Map();
    try {
      roster = await ctx.fetchRosterFor(school.roster, "rowing", season);
    } catch {
      roster = new Map();
    }
    for (const entry of roster.values()) {
      upsertPlayer(ctx, {
        schoolId: school.id,
        sportId: "rowing",
        name: entry.name,
        position: entry.position || "Rowing",
        year: entry.year,
        height: entry.height,
        hometown: entry.hometown,
      });
    }
    // Look for official published regatta results. Many rowing schedule pages
    // have no boat-by-boat table; in that case only the roster is stored.
    const scheduleHtml = await fetchText(ctx, `https://${school.roster}/sports/womens-rowing/schedule`, {
      provider: "sidearm",
      sportId: "rowing",
    }) || await fetchText(ctx, `https://${school.roster}/sports/womens-rowing/schedule/${range.startYear}`, {
      provider: "sidearm",
      sportId: "rowing",
    });
    if (!scheduleHtml) {
      scheduleFailures += 1;
      console.log(`   rowing ${school.id.padEnd(16)} roster=${roster.size} schedule unreadable`);
      continue;
    }
    schedulesRead += 1;
    const links = ctx.rowingResultUrls?.[school.id] || parseRowingScheduleLinks(scheduleHtml, `https://${school.roster}/`);
    const boatRows = [];
    for (const link of links.slice(0, Math.max(0, Number(ctx.maxRowingResultPages ?? 2)))) {
      const resultHtml = await fetchText(ctx, link.url, { provider: "sidearm", sportId: "rowing" });
      if (!resultHtml) continue;
      const parsed = parseRowingRegattaResults(resultHtml);
      boatRows.push(...parsed.rows);
    }
    const teamStats = summarizeRowingRegattaResults(boatRows);
    if (Object.keys(teamStats).length > 0) {
      regattasWithResults += 1;
      addTeamBlock(ctx, { schoolId: school.id, sportId: "rowing", season, stats: teamStats });
    }
    console.log(
      `   rowing ${school.id.padEnd(16)} roster=${roster.size} resultLinks=${links.length} boatRows=${boatRows.length}`,
    );
  }
  const rateLimited = (ctx.metrics?.providers?.sidearm?.rateLimitIncidents || 0) > rateLimitBefore;
  finishImport(ctx, "sidearm", "rowing", snapshot, {
    ok: schedulesRead > 0 && scheduleFailures < schedulesRead,
    error: scheduleFailures > 0 ? `${scheduleFailures} rowing schedule page(s) unreadable` : null,
    rateLimited,
  });
}

/* --------------------------------------------------------------- tennis */

export async function importTennis(ctx) {
  if (ctx.skipTennis) return;
  const date = referenceDate(ctx);
  const tasks = [];
  const snapshots = {};
  for (const sportId of ["mten", "wten"]) {
    snapshots[sportId] = snapshotCounts(ctx, [sportId]);
    const labels = recentSeasonLabels(sportId, date, 4);
    for (const school of ctx.schools) {
      if (!isMacMemberForSport(school.id, sportId, membershipDate(ctx))) continue;
      for (const season of labels) {
        const isCurrent = season === labels[0];
        // Past seasons are downloaded once; future refreshes only fetch the
        // current season unless a past season has no stored statistics yet.
        if (!isCurrent && !ctx.forceHistory && hasSeasonData(ctx, school.id, sportId, season)) continue;
        tasks.push({ sportId, school, season });
      }
    }
  }
  const results = await mapLimit(tasks, 3, async ({ sportId, school, season }) => {
    const path = sportId === "mten" ? "mens-tennis" : "womens-tennis";
    const html = await fetchText(ctx, `https://${school.roster}/sports/${path}/stats/${season}`, {
      provider: "sidearm",
      sportId,
    });
    if (!html) return { sportId, school, season, entries: null, notFound: true };
    const entries = parseTennisSeason(html);
    return { sportId, school, season, entries: entries.size > 0 ? entries : null, notFound: false };
  });
  let pages = 0;
  let matched = 0;
  for (const { sportId, school, season, entries } of results) {
    if (!entries) continue;
    pages += 1;
    for (const [key, entry] of entries.entries()) {
      if (!entry?.name || !entry.stats || Object.keys(entry.stats).length === 0) continue;
      const bioId = key.startsWith("bio:") ? key.slice(4) : undefined;
      const player = upsertPlayer(ctx, {
        schoolId: school.id,
        sportId,
        name: entry.name,
        bioId,
        season,
        stats: entry.stats,
        position: sportId === "mten" ? "Men's Tennis" : "Women's Tennis",
      });
      if (player) matched += 1;
    }
  }
  // Ensure every tennis affiliate/core school has its current roster even when
  // no cumulative stats page has been published yet.
  for (const sportId of ["mten", "wten"]) {
    const season = currentSeasonFor(ctx, sportId);
    for (const school of ctx.schools) {
      if (!isMacMemberForSport(school.id, sportId, membershipDate(ctx))) continue;
      let roster = new Map();
      try {
        roster = await ctx.fetchRosterFor(school.roster, sportId, season);
      } catch {
        roster = new Map();
      }
      for (const entry of roster.values()) {
        upsertPlayer(ctx, {
          schoolId: school.id,
          sportId,
          name: entry.name,
          position: entry.position || (sportId === "mten" ? "Men's Tennis" : "Women's Tennis"),
          year: entry.year,
          hometown: entry.hometown,
        });
      }
    }
    finishImport(ctx, "sidearm", sportId, snapshots[sportId], { ok: true });
  }
  console.log(`   tennis pages with stats=${pages} player-season matches=${matched}`);
}

/* ------------------------------------------------------------- wrestling */

export async function importWrestling(ctx) {
  if (ctx.skipWrestling) return;
  // FloWrestling is a candidate provider, but access is restricted and no
  // network requests are authorized. Record the skip without touching it.
  const flow = createFlowrestlingProvider(ctx);
  await flow.sync();
  const date = referenceDate(ctx);
  const season = currentSeasonFor(ctx, "wrestling");
  const range = seasonYearRange("wrestling", season) || { startYear: new Date().getFullYear() };
  const snapshot = snapshotCounts(ctx, ["wrestling"]);
  const rateLimitBefore = ctx.metrics?.providers?.sidearm?.rateLimitIncidents || 0;
  let schedulesRead = 0;
  let scheduleFailures = 0;
  let dualsFound = 0;

  for (const school of ctx.schools) {
    if (!isMacMemberForSport(school.id, "wrestling", membershipDate(ctx))) continue;
    let roster = new Map();
    try {
      roster = await ctx.fetchRosterFor(school.roster, "wrestling", season);
    } catch {
      roster = new Map();
    }
    for (const entry of roster.values()) {
      upsertPlayer(ctx, {
        schoolId: school.id,
        sportId: "wrestling",
        name: entry.name,
        position: entry.position || "Wrestling",
        year: entry.year,
        height: entry.height,
        weight: entry.weight,
        hometown: entry.hometown,
        previousSchool: entry.previousSchool,
        imageUrl: entry.imageUrl,
        number: entry.number,
      });
    }
    // Official school schedule pages fallback for dual-meet outcomes and
    // tournament appearances (FloWrestling/Trackwrestling have no authorized
    // public API access here; no restricted provider is scraped).
    const scheduleHtml =
      (await fetchText(ctx, `https://${school.roster}/sports/wrestling/schedule`, {
        provider: "sidearm",
        sportId: "wrestling",
      })) ||
      (await fetchText(ctx, `https://${school.roster}/sports/wrestling/schedule/${range.startYear}`, {
        provider: "sidearm",
        sportId: "wrestling",
      }));
    if (!scheduleHtml) {
      scheduleFailures += 1;
      console.log(`   wrestling ${school.id.padEnd(16)} roster=${roster.size} schedule unreadable`);
      continue;
    }
    schedulesRead += 1;
    const events = parseWrestlingSchedulePage(scheduleHtml);
    const stats = summarizeWrestlingSchedule(events);
    if (stats.wrestlingDualMeets) dualsFound += stats.wrestlingDualMeets;
    addTeamBlock(ctx, { schoolId: school.id, sportId: "wrestling", season, stats });
    console.log(
      `   wrestling ${school.id.padEnd(16)} roster=${roster.size} duals=${stats.wrestlingDualMeets || 0} tournaments=${stats.wrestlingTournaments || 0}`,
    );
  }
  const rateLimited = (ctx.metrics?.providers?.sidearm?.rateLimitIncidents || 0) > rateLimitBefore;
  finishImport(ctx, "sidearm", "wrestling", snapshot, {
    ok: schedulesRead > 0 && scheduleFailures < schedulesRead,
    error: scheduleFailures > 0 ? `${scheduleFailures} wrestling schedule page(s) unreadable` : null,
    rateLimited,
  });
}

/* ------------------------------------------------------ affiliate rosters */

/** Add affiliate-member rosters for their MAC sports (no invented stats). */
export async function importAffiliateRosters(ctx) {
  if (ctx.skipAffiliateRosters) return;
  let added = 0;
  for (const school of ctx.schools) {
    const sports = Array.isArray(school.sports) ? school.sports : [];
    for (const sportId of sports) {
      if (!isMacMemberForSport(school.id, sportId, membershipDate(ctx))) continue;
      let roster = new Map();
      try {
        roster = await ctx.fetchRosterFor(school.roster, sportId, currentSeasonFor(ctx, sportId));
      } catch {
        roster = new Map();
      }
      if (roster.size === 0) continue;
      for (const entry of roster.values()) {
        upsertPlayer(ctx, {
          schoolId: school.id,
          sportId,
          name: entry.name,
          position: entry.position || sportId,
          year: entry.year,
          height: entry.height,
          weight: entry.weight,
          hometown: entry.hometown,
          previousSchool: entry.previousSchool,
          imageUrl: entry.imageUrl,
          number: entry.number,
        });
        added += 1;
      }
      console.log(`   affiliate ${sportId.padEnd(8)} ${school.id.padEnd(16)} roster=${roster.size}`);
    }
  }
  console.log(`   affiliate roster rows processed: ${added}`);
}

/** Run every supplemental importer and return a short summary. */
export async function importSupplementalSports(ctx) {
  ensureMetrics(ctx);
  const due = ctx.dueSports
    ? new Set(ctx.dueSports)
    : process.env.REFRESH_DUE && !ctx.ignoreDueFilter
      ? new Set(process.env.REFRESH_DUE.split(",").map((s) => s.trim()).filter(Boolean))
      : null;
  const shouldRun = (sportId) => !due || due.has(sportId);
  console.log("\n== Supplemental MAC sports (SwimCloud, Road to Nationals, TFRRS, Golfstat, Clippd, Sidearm)");
  const started = Date.now();
  if (!ctx.skipGymnastics && shouldRun("gym")) await importGymnastics(ctx);
  if (!ctx.skipSwimming && shouldRun("wswim")) await importSwimming(ctx);
  if (!ctx.skipTrack && shouldRun("track")) await importTrack(ctx);
  if (!ctx.skipCrossCountry && shouldRun("xc")) await importCrossCountry(ctx);
  if (!ctx.skipTennis) {
    if (shouldRun("mten") || shouldRun("wten")) await importTennis(ctx);
  }
  if (!ctx.skipGolf) {
    if (shouldRun("mgolf") || shouldRun("wgolf")) await importGolf(ctx);
  }
  if (!ctx.skipRowing && shouldRun("rowing")) await importRowing(ctx);
  if (!ctx.skipWrestling && shouldRun("wrestling")) await importWrestling(ctx);
  if (!ctx.skipAffiliateRosters) await importAffiliateRosters(ctx);
  console.log(`   supplemental imports finished in ${Math.round((Date.now() - started) / 1000)}s`);
  return { metrics: ctx.metrics, counts: ctx._counts || {} };
}

/** Expose season helpers for tests and refresh scripts. */
export { referenceDate, seasonsFor, currentSeasonFor };
