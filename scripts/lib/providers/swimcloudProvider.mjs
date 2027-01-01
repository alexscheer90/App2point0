/**
 * Independent SwimCloud provider integration.
 *
 * Uses the public JSON endpoints behind SwimCloud's top-times pages. Responses
 * pass through the central cache and HTTP policy (spacing, Retry-After,
 * backoff, circuit breaker). Current-season pages use a short cache TTL;
 * historical seasons are immutable and skipped once verified data is stored.
 * No account, subscription or Cloudflare bypass is used.
 */

import { isMacMemberForSport } from "../macSportMembership.mjs";
import { recentSeasonLabels, seasonYearRange } from "../seasonCalendar.mjs";
import {
  SWIM_EVENTS,
  SWIM_RELAY_EVENTS,
  parseSwimcloudTopTimes,
  parseSwimcloudRelayTopTimes,
  mergeSwimcloudEntries,
} from "../swimcloudParsing.mjs";
import { providerInstitutions } from "./institutionRegistry.mjs";
import {
  cachedJson,
  hasSeasonData,
  providerCacheStats,
  providerHttp,
  providerMembershipDate,
  providerReferenceDate,
} from "./runtime.mjs";

export const SWIMCLOUD_DESCRIPTOR = Object.freeze({
  id: "swimcloud",
  name: "SwimCloud",
  owner: "SwimCloud (swimcloud.com)",
  sports: ["wswim"],
  authorization: "public_api",
  access: "Public JSON endpoints used by SwimCloud top-times pages (team id, season id, event, page).",
  ownership: "SwimCloud compiles published meet times; meet hosts and schools publish the underlying results.",
  redistribution: "Public top times may be cited with attribution to SwimCloud. Do not bulk redistribute or resell the data.",
  restrictions: "Respect rate limits (HTTP 429), use Retry-After and exponential backoff, do not bypass Cloudflare or access controls, do not use authenticated pages without credentials.",
  fallbackSources: ["sidearm"],
  capabilities: Object.freeze({
    autoDiscovery: true,
    historicalBackfill: "configurable season window with incremental skip of verified past seasons",
    incremental: "central cache with immutable past pages and stored-season skip",
    liveResults: false,
    liveNotes: "No authorized live meet feed. Current-season top times refresh on the active-sport cadence (12 hours) with a short cache TTL.",
  }),
  license: "No paid subscription is used. Source terms and attribution apply.",
});

const BASE_SEASON_ID = 30;
const BASE_START_YEAR = 2026;
const CURRENT_TTL_MS = 15 * 60 * 1000;
const HISTORY_IMMUTABLE_MS = 365 * 24 * 60 * 60 * 1000;

function clampHistory(value) {
  const count = Number(value ?? 2);
  return Math.min(6, Math.max(1, Number.isFinite(count) ? Math.trunc(count) : 2));
}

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

export function createSwimcloudProvider(ctx, deps = {}) {
  const upsertPlayer = deps.upsertPlayer;
  const addTeamBlock = deps.addTeamBlock;
  const date = providerReferenceDate(ctx);
  const currentTtlMs = Number(ctx.swimCacheTtlMs ?? ctx.providerResultTtlMs ?? CURRENT_TTL_MS);
  const historySeasons = clampHistory(
    ctx.swimBackfillSeasons ?? ctx.historySeasons ?? process.env.PROVIDER_HISTORY_SEASONS,
  );

  /** Permanent SwimCloud team ids for MAC women's swimming members. */
  function identifiers() {
    return providerInstitutions("swimcloud", "wswim", (schoolId, sport) =>
      isMacMemberForSport(schoolId, sport, providerMembershipDate(ctx)),
    );
  }

  function seasons() {
    const labels = recentSeasonLabels("wswim", date, historySeasons);
    return labels.map((label, index) => {
      const range = seasonYearRange("wswim", label) || { startYear: BASE_START_YEAR };
      return {
        label,
        seasonId: BASE_SEASON_ID + (range.startYear - BASE_START_YEAR),
        startYear: range.startYear,
        current: index === 0,
      };
    });
  }

  async function fetchSeason(schoolId, season) {
    const teamId = identifiers().find((entry) => entry.schoolId === schoolId)?.teamId;
    if (!teamId) return null;
    const maxPages = Math.max(1, Number(ctx.swimMaxPages ?? 4));
    const tasks = [
      ...SWIM_EVENTS.map((event) => ({ kind: "individual", event })),
      ...SWIM_RELAY_EVENTS.map((event) => ({ kind: "relay", event })),
    ];
    const results = await mapLimit(tasks, 2, async ({ kind, event }) => {
      const first = await cachedJson(
        ctx,
        `https://www.swimcloud.com/api/splashes/top_times/?team_id=${teamId}&gender=F&season_id=${season.seasonId}&event=${encodeURIComponent(event.event)}&dont_group=false&page=1`,
        {
          provider: "swimcloud",
          sportId: "wswim",
          attempts: 3,
          ttlMs: season.current ? currentTtlMs : HISTORY_IMMUTABLE_MS,
          immutable: !season.current && !ctx.forceHistory,
        },
      );
      if (first === null) return { kind, event, json: null, pagesFetched: 0 };
      const pageCount = Math.min(maxPages, Math.max(1, Number(first?.page_count) || 1));
      let rows = Array.isArray(first?.results) ? [...first.results] : Array.isArray(first) ? [...first] : [];
      let pagesFetched = 1;
      for (let page = 2; page <= pageCount; page += 1) {
        if (providerHttp(ctx).isCircuitOpen("swimcloud")) break;
        const next = await cachedJson(
          ctx,
          `https://www.swimcloud.com/api/splashes/top_times/?team_id=${teamId}&gender=F&season_id=${season.seasonId}&event=${encodeURIComponent(event.event)}&dont_group=false&page=${page}`,
          {
            provider: "swimcloud",
            sportId: "wswim",
            attempts: 3,
            ttlMs: season.current ? currentTtlMs : HISTORY_IMMUTABLE_MS,
            immutable: !season.current && !ctx.forceHistory,
          },
        );
        if (next === null) break;
        const nextRows = Array.isArray(next?.results) ? next.results : Array.isArray(next) ? next : [];
        rows = rows.concat(nextRows);
        pagesFetched += 1;
        if (nextRows.length === 0) break;
      }
      const json = Array.isArray(first) ? rows : { ...first, results: rows };
      return { kind, event, json, pagesFetched, pageCount };
    });

    const missingResults = results.filter((row) => !row.json).length;
    if (missingResults === results.length) return { entries: new Map(), relayStats: {}, failed: true, results };
    let entries = new Map();
    const relayStats = {};
    for (const { kind, event, json } of results) {
      if (!json) continue;
      if (kind === "individual") {
        entries = mergeSwimcloudEntries(entries, parseSwimcloudTopTimes(json, event));
      } else {
        const parsed = parseSwimcloudRelayTopTimes(json, event);
        if (parsed?.stats) Object.assign(relayStats, parsed.stats);
      }
    }
    return {
      entries,
      relayStats,
      failed: missingResults === results.length,
      pagesFetched: Math.max(1, ...results.map((row) => row.pagesFetched || 0)),
    };
  }

  async function sync() {
    const seasonList = seasons();
    let totalSwimmers = 0;
    let failedSchools = 0;
    let attemptedSchools = 0;
    for (const identity of identifiers()) {
      const schoolId = identity.schoolId;
      for (const season of seasonList) {
        if (!season.current && !ctx.forceHistory && hasSeasonData(ctx, schoolId, "wswim", season.label)) {
          console.log(`   swim ${schoolId.padEnd(16)} ${season.label} historical (already stored)`);
          continue;
        }
        if (providerHttp(ctx).isCircuitOpen("swimcloud")) {
          console.warn("   ! swim: SwimCloud circuit open; keeping previously imported swimming stats");
          break;
        }
        attemptedSchools += 1;
        const result = await fetchSeason(schoolId, season);
        if (!result || result.failed) {
          failedSchools += 1;
          console.warn(`   ! swim ${schoolId.padEnd(16)} ${season.label}: SwimCloud API returned no data`);
          continue;
        }
        for (const entry of result.entries.values()) {
          if (!entry.name || Object.keys(entry.stats).length === 0) continue;
          totalSwimmers += 1;
          upsertPlayer(ctx, {
            schoolId,
            sportId: "wswim",
            name: entry.name,
            season: season.label,
            stats: entry.stats,
            position: "Swimming & Diving",
            providerIds: entry.swimmerId ? { swimcloud: String(entry.swimmerId) } : undefined,
          });
        }
        if (Object.keys(result.relayStats).length > 0) {
          addTeamBlock(ctx, {
            schoolId,
            sportId: "wswim",
            season: season.label,
            stats: result.relayStats,
          });
        }
        console.log(
          `   swim ${schoolId.padEnd(16)} ${season.label} swimmers=${String(result.entries.size).padStart(2)} relays=${Object.keys(result.relayStats).length} pages=${result.pagesFetched}`,
        );
      }
    }
    const ok =
      attemptedSchools > 0 &&
      failedSchools < attemptedSchools &&
      !providerHttp(ctx).isCircuitOpen("swimcloud");
    console.log(`   swim individual entries processed: ${totalSwimmers}`);
    return {
      ok,
      attemptedSchools,
      failedSchools,
      totalSwimmers,
      error:
        failedSchools > 0
          ? `${failedSchools} school/season refresh(es) returned no data`
          : null,
      cache: providerCacheStats(ctx),
    };
  }

  return {
    descriptor: SWIMCLOUD_DESCRIPTOR,
    historySeasons,
    identifiers,
    seasons,
    fetchSeason,
    sync,
  };
}
