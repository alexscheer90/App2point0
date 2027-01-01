/**
 * Shared runtime for independent provider modules: season lookup, HTTP policy,
 * and the central provider cache. Provider modules never import application
 * routes or make user-facing requests wait on external databases.
 */

import {
  currentSeasonLabel,
  currentSeasonLabels,
  resolveReferenceDate,
} from "../seasonCalendar.mjs";
import { createHttpPolicy, browserHeaders } from "../httpPolicy.mjs";
import { createRunMetrics } from "../dataMonitoring.mjs";
import { createProviderCache, DEFAULT_PROVIDER_CACHE_DIR } from "./providerCache.mjs";

export function providerReferenceDate(ctx = {}) {
  if (ctx.referenceDate instanceof Date) return ctx.referenceDate;
  if (ctx.referenceDate) return resolveReferenceDate(ctx.referenceDate);
  return resolveReferenceDate();
}

export function providerSeasons(ctx = {}) {
  if (!ctx.seasons) ctx.seasons = currentSeasonLabels(providerReferenceDate(ctx));
  return ctx.seasons;
}

export function providerCurrentSeason(ctx, sportId) {
  return providerSeasons(ctx)[sportId] || currentSeasonLabel(sportId, providerReferenceDate(ctx));
}

export function providerMembershipDate(ctx = {}) {
  return providerReferenceDate(ctx);
}

export function providerMetrics(ctx) {
  if (!ctx.metrics) ctx.metrics = createRunMetrics(new Date().toISOString());
  return ctx.metrics;
}

/** Shared per-run HTTP policy (rate-limit/backoff/circuit breaker). */
export function providerHttp(ctx) {
  if (!ctx._http) {
    ctx._http = createHttpPolicy({
      fetchImpl: ctx.fetchImpl,
      sleep: ctx.sleep,
      retryBaseMs: ctx.retryBaseMs ?? 300,
      retryMaxMs: ctx.retryMaxMs ?? 4000,
      maxAttempts: ctx.maxAttempts ?? 3,
      circuitThreshold: ctx.circuitThreshold ?? 5,
      providerGapsMs: {
        roadtonationals: 1100,
        swimcloud: 450,
        tfrrs: 180,
        ...(ctx.providerGapsMs || {}),
      },
    });
  }
  return ctx._http;
}

/** One central cache for every provider in this run. */
export function providerCacheStore(ctx) {
  if (!ctx._providerCache) {
    const metrics = providerMetrics(ctx);
    ctx._providerCache = createProviderCache({
      dir: ctx.cacheDir || process.env.PROVIDER_CACHE_DIR || DEFAULT_PROVIDER_CACHE_DIR,
      defaultTtlMs: ctx.cacheTtlMs ?? 6 * 60 * 60 * 1000,
      metrics,
    });
  }
  return ctx._providerCache;
}

function cacheOptions(ctx, opts) {
  const { provider, sportId = "", attempts = 3, headers = null, parse = "text", ttlMs, immutable } = opts;
  return {
    http: providerHttp(ctx),
    provider,
    url: opts.url,
    parse,
    sportId,
    attempts,
    ttlMs: ttlMs ?? ctx.providerCacheTtlMs ?? 6 * 60 * 60 * 1000,
    immutable: Boolean(immutable),
    metrics: providerMetrics(ctx),
    headers: headers || browserHeaders(parse === "json" ? "json" : "html"),
  };
}

/** Read text through the central cache and HTTP policy. Returns null on miss. */
export async function cachedText(ctx, url, opts = {}) {
  const response = await providerCacheStore(ctx).fetchResource(cacheOptions(ctx, { ...opts, url, parse: "text" }));
  if (!response.ok) return null;
  if (opts.meta) Object.assign(opts.meta, response);
  return response.data;
}

/** Read JSON through the central cache and HTTP policy. Returns null on miss. */
export async function cachedJson(ctx, url, opts = {}) {
  const response = await providerCacheStore(ctx).fetchResource(cacheOptions(ctx, { ...opts, url, parse: "json" }));
  if (!response.ok) return null;
  if (opts.meta) Object.assign(opts.meta, response);
  return response.data;
}

/** True when any stored player season line for this school/sport/season has stats. */
export function hasSeasonData(ctx, schoolId, sportId, season) {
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

/** True when any school has stored player/team statistics for a sport/season. */
export function hasAnySeasonData(ctx, sportId, season) {
  const hasPlayerLine = (ctx.players || []).some(
    (player) =>
      player.sportId === sportId &&
      (player.seasonStats || []).some(
        (line) =>
          line.season === season &&
          Object.values(line.stats || {}).some((value) => typeof value === "number" && Number.isFinite(value)),
      ),
  );
  const hasTeamBlock = (ctx.teamStats || []).some(
    (block) => block.sportId === sportId && block.season === season,
  );
  return hasPlayerLine || hasTeamBlock;
}

export function providerCacheStats(ctx) {
  return providerCacheStore(ctx).stats();
}
