import { dedupeGames, mergeVerifiedFinals } from "@shared/gameMatching";
import { createSingleFlight } from "../lib/singleFlight";
import { recordFeedResult } from "./feedHealth";
import { recordError } from "./errorMonitor";
import { espnSportPath, fetchEspnSportScores } from "./espnScoreboardService";
import type { ScoreGame } from "./espnScoreboardService";
import { fetchNcaaSportScores, hasNcaaScores } from "./ncaaScoreboardService";
import { loadScoreboardSnapshots, saveScoreboardSnapshot } from "./scoreboardStore";

/**
 * One place for scoreboard fetches.
 *
 * Each sport/source pair has its own last good snapshot. A failed request
 * returns that snapshot with a stale marker instead of an empty list, and
 * completed games stay in the snapshot when a live feed drops them. Only a
 * successful empty answer means there are no games.
 */

export type ScoreSource = "espn" | "ncaa";

export interface ScoreFeedState {
  sportId: string;
  source: ScoreSource;
  status: "ok" | "failed";
  lastSuccessAt: string | null;
  error?: string;
}

export interface ScoreboardResult {
  games: ScoreGame[];
  updatedAt: string | null;
  lastSuccessAt: string | null;
  stale: boolean;
  unavailable: boolean;
  feeds: ScoreFeedState[];
}

interface SourceSnapshot {
  games: ScoreGame[];
  fetchedAt: number;
  lastSuccessAt: number;
  /** Set when a later provider call failed, so the copy is not served as fresh. */
  failedAt?: number;
}

export type SourceScoresFetcher = (
  source: ScoreSource,
  sportId: string,
  date?: string,
) => Promise<ScoreGame[]>;

async function defaultFetchSourceScores(
  source: ScoreSource,
  sportId: string,
  date?: string,
): Promise<ScoreGame[]> {
  return source === "espn"
    ? fetchEspnSportScores(sportId, date)
    : fetchNcaaSportScores(sportId, date);
}

let fetchSourceScores: SourceScoresFetcher = defaultFetchSourceScores;

/** Replace the provider caller. Used by checks to simulate outages. */
export function setScoreFetcherForTests(fetcher: SourceScoresFetcher | null): void {
  fetchSourceScores = fetcher ?? defaultFetchSourceScores;
}

const CACHE_MS = 60 * 1000;
const SNAPSHOT_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const FETCH_CONCURRENCY = 4;

const snapshots = new Map<string, SourceSnapshot>();
let snapshotsHydrated = false;
let hydratePromise: Promise<void> | null = null;
// One provider request per sport/source/date even when many readers ask at
// the same time.
const scoreRequests = createSingleFlight<string, SourceResult>();

async function hydrateSnapshots(): Promise<void> {
  if (snapshotsHydrated) return;
  if (!hydratePromise) {
    hydratePromise = (async () => {
      const saved = await loadScoreboardSnapshots();
      for (const snapshot of saved) {
        if (snapshots.has(snapshot.key)) continue;
        snapshots.set(snapshot.key, {
          games: snapshot.games,
          fetchedAt: snapshot.fetchedAt,
          lastSuccessAt: snapshot.lastSuccessAt,
        });
      }
      snapshotsHydrated = true;
    })().finally(() => {
      hydratePromise = null;
    });
  }
  await hydratePromise;
}
// Keep a short failure memo so a broken provider is not asked again on every
// page load. Readers still get the last good snapshot during this window.
const failureCache = new Map<
  string,
  { at: number; games: ScoreGame[]; successAt: number | null; error: string }
>();
const FAILURE_CACHE_MS = 15 * 1000;

function iso(value: number | null): string | null {
  return value && Number.isFinite(value) ? new Date(value).toISOString() : null;
}

function sourceKey(source: ScoreSource, sportId: string, date?: string): string {
  return `${source}:${sportId}:${date || "auto"}`;
}

export function scoreSourcesForSport(sportId: string): ScoreSource[] {
  const sources: ScoreSource[] = [];
  if (espnSportPath(sportId)) sources.push("espn");
  if (hasNcaaScores(sportId)) sources.push("ncaa");
  return sources;
}

function pruneSnapshots(now = Date.now()): void {
  for (const [key, snapshot] of Array.from(snapshots.entries())) {
    if (now - snapshot.lastSuccessAt > SNAPSHOT_RETENTION_MS) snapshots.delete(key);
  }
}

async function persistSnapshot(
  key: string,
  source: ScoreSource,
  sportId: string,
  date: string | undefined,
  snapshot: SourceSnapshot,
): Promise<void> {
  await saveScoreboardSnapshot({
    key,
    source,
    sportId,
    ...(date ? { date } : {}),
    games: snapshot.games,
    fetchedAt: snapshot.fetchedAt,
    lastSuccessAt: snapshot.lastSuccessAt,
  });
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

interface SourceResult {
  sportId: string;
  source: ScoreSource;
  games: ScoreGame[];
  state: ScoreFeedState;
  successAt: number | null;
}

async function getSourceScores(
  sportId: string,
  source: ScoreSource,
  date: string | undefined,
  options: { fresh?: boolean },
): Promise<SourceResult> {
  await hydrateSnapshots();
  const key = sourceKey(source, sportId, date);
  const now = Date.now();
  const snapshot = snapshots.get(key);
  const recentFailure = failureCache.get(key);

  // A recent failure comes first. Reading the older snapshot as healthy here
  // would hide an outage from readers until the snapshot cache expired.
  if (!options.fresh && recentFailure && now - recentFailure.at < FAILURE_CACHE_MS) {
    return {
      sportId,
      source,
      games: recentFailure.games,
      successAt: recentFailure.successAt,
      state: {
        sportId,
        source,
        status: "failed",
        lastSuccessAt: iso(recentFailure.successAt),
        error: recentFailure.error,
      },
    };
  }

  if (!options.fresh && snapshot && !snapshot.failedAt && now - snapshot.fetchedAt < CACHE_MS) {
    return {
      sportId,
      source,
      games: snapshot.games,
      successAt: snapshot.lastSuccessAt,
      state: {
        sportId,
        source,
        status: "ok",
        lastSuccessAt: iso(snapshot.lastSuccessAt),
      },
    };
  }

  return scoreRequests.run(key, async () => {
    const startedAt = Date.now();
    const label = source === "espn" ? "Scores (ESPN)" : "Scores (NCAA)";
    const feedId = `scores-${source}`;
    try {
      const freshGames = await fetchSourceScores(source, sportId, date);
      const successAt = Date.now();
      const merged = mergeVerifiedFinals(freshGames, snapshot?.games ?? []);
      const nextSnapshot = { games: merged, fetchedAt: successAt, lastSuccessAt: successAt };
      snapshots.set(key, nextSnapshot);
      failureCache.delete(key);
      pruneSnapshots(successAt);
      await persistSnapshot(key, source, sportId, date, nextSnapshot);
      recordFeedResult(feedId, label, true, { startedAt });
      return {
        sportId,
        source,
        games: merged,
        successAt,
        state: { sportId, source, status: "ok", lastSuccessAt: iso(successAt) },
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Score feed request failed";
      recordFeedResult(feedId, label, false, { startedAt, error: message });
      void recordError(`score-feed:${source}`, error, { sportId, date: date ?? "auto" });
      if (!snapshot) {
        failureCache.set(key, { at: Date.now(), games: [], successAt: null, error: message });
        return {
          sportId,
          source,
          games: [],
          successAt: null,
          state: { sportId, source, status: "failed", lastSuccessAt: null, error: message },
        };
      }
      // Keep the last verified copy and mark unfinished games as stale.
      const fallback = snapshot.games.map((game) =>
        game.status === "final" ? game : { ...game, stale: true },
      );
      // The saved snapshot stays clean for recovery, but readers must not get it
      // as fresh until a provider call succeeds again.
      snapshot.failedAt = Date.now();
      failureCache.set(key, { at: Date.now(), games: fallback, successAt: snapshot.lastSuccessAt, error: message });
      return {
        sportId,
        source,
        games: fallback,
        successAt: snapshot.lastSuccessAt,
        state: {
          sportId,
          source,
          status: "failed",
          lastSuccessAt: iso(snapshot.lastSuccessAt),
          error: message,
        },
      };
    }
  });
}

/**
 * Fetch real scores for the requested sports. Failed feeds fall back to their
 * own last good copy. The response tells the caller whether a feed failed
 * (unavailable/stale) or simply had no games.
 */
export async function getScoreboard(
  sports: string[],
  date?: string,
  options: { fresh?: boolean } = {},
): Promise<ScoreboardResult> {
  const uniqueSports = Array.from(new Set(sports.filter(Boolean)));
  const jobs: Array<{ sportId: string; source: ScoreSource }> = [];
  for (const sportId of uniqueSports) {
    for (const source of scoreSourcesForSport(sportId)) jobs.push({ sportId, source });
  }

  const results = await mapLimit(jobs, FETCH_CONCURRENCY, (job) =>
    getSourceScores(job.sportId, job.source, date, options),
  );

  const feeds = results.map((result) => result.state);
  const games = dedupeGames(results.flatMap((result) => result.games));
  const successTimes = results
    .map((result) => result.successAt)
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  const latestSuccess = successTimes.length > 0 ? Math.max(...successTimes) : null;
  const failed = feeds.filter((feed) => feed.status === "failed");
  const stale = failed.length > 0;
  const unavailable = feeds.length > 0 && failed.length === feeds.length;

  return {
    games,
    updatedAt: iso(latestSuccess),
    lastSuccessAt: iso(latestSuccess),
    stale,
    unavailable,
    feeds,
  };
}

export function resetScoreboardSnapshotsForTests(): void {
  snapshots.clear();
  failureCache.clear();
  scoreRequests.clear();
  snapshotsHydrated = false;
  hydratePromise = null;
}

/** Load the saved scoreboard snapshots after a simulated restart. */
export async function hydrateScoreboardSnapshotsForTests(): Promise<void> {
  await hydrateSnapshots();
}

/** Small read-only view of a cached snapshot after snapshot hydration. */
export function getCachedScoreboardSnapshot(
  source: ScoreSource,
  sportId: string,
  date?: string,
): { gameIds: string[]; fetchedAt: number; lastSuccessAt: number } | null {
  const snapshot = snapshots.get(sourceKey(source, sportId, date));
  if (!snapshot) return null;
  return {
    gameIds: snapshot.games.map((game) => game.id),
    fetchedAt: snapshot.fetchedAt,
    lastSuccessAt: snapshot.lastSuccessAt,
  };
}
