import { useEffect, useMemo, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { Game } from "@shared/schema";
import { dedupeGames } from "@shared/gameMatching";
import { apiUrl } from "../lib/apiBase";
import { fetchWithRetry } from "../lib/http";
import { latestScoreSuccessAt } from "../lib/scoreFeedTime";
import { readCachedData, writeCachedData } from "../lib/persistentCache";
import { useCachedQuery } from "./useCachedQuery";

export interface ScoreFeedState {
  sportId: string;
  source: "espn" | "ncaa";
  status: "ok" | "failed";
  lastSuccessAt: string | null;
  error?: string;
}

export interface ScoreFeedResponse {
  games: Game[];
  updatedAt: string | null;
  lastSuccessAt: string | null;
  stale: boolean;
  unavailable: boolean;
  refreshing?: boolean;
  feeds: ScoreFeedState[];
}

function parseScorePayload(payload: any): ScoreFeedResponse {
  return {
    games: Array.isArray(payload?.games) ? payload.games : [],
    updatedAt: typeof payload?.updatedAt === "string" ? payload.updatedAt : null,
    lastSuccessAt:
      typeof payload?.lastSuccessAt === "string"
        ? payload.lastSuccessAt
        : typeof payload?.updatedAt === "string"
          ? payload.updatedAt
          : null,
    stale: Boolean(payload?.stale),
    unavailable: Boolean(payload?.unavailable),
    refreshing: Boolean(payload?.refreshing),
    feeds: Array.isArray(payload?.feeds) ? payload.feeds : [],
  };
}

async function fetchEspnScores(
  sportId: string,
  date: string,
  signal?: AbortSignal,
): Promise<ScoreFeedResponse> {
  const params = new URLSearchParams({ sportId, date });
  const response = await fetchWithRetry(apiUrl(`/api/espn/scores?${params.toString()}`), { signal });
  if (!response.ok) {
    let detail = "";
    try {
      const payload = await response.json();
      detail = typeof payload?.error === "string" ? `: ${payload.error}` : "";
    } catch {
      // Keep the status code message.
    }
    throw new Error(`Scores request failed (${response.status})${detail}`);
  }
  const payload = await response.json();
  return parseScorePayload(payload);
}

/**
 * Scores for the user's own calendar day, not the server's.
 *
 * The MAC calendar feed only lists games from its own "today" forward, so a
 * device that is still on yesterday's date would otherwise see no games. The
 * server turns our local date into a scoreboard lookup, and tells us whether a
 * feed failed or simply had no games.
 */
export function useEspnDailyScores(sportId: string, date: string) {
  return useCachedQuery<ScoreFeedResponse>({
    queryKey: ["espn-daily-scores", sportId, date],
    cacheKey: `espn-scores:${sportId}:${date}`,
    queryFn: ({ signal }) => fetchEspnScores(sportId, date, signal),
    refetchInterval: (query) =>
      query.state.data?.refreshing ? 2500 : 60 * 1000,
    staleTime: 30 * 1000,
  });
}

/** The device's own calendar day as YYYYMMDD. */
export function localDateKey(date = new Date()): string {
  return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

/** The last `days` local calendar days, newest first. */
export function recentLocalDateKeys(days: number, end = new Date()): string[] {
  return Array.from({ length: days }, (_, offset) => {
    const day = new Date(end);
    day.setDate(end.getDate() - offset);
    return localDateKey(day);
  });
}

/**
 * Scores and results from the last few local days.
 *
 * Today's scoreboard loads first. Older days are added after the first paint
 * so results never delay the current games or the hero. An explicit date the
 * reader picked (for example in the Scores calendar) loads with today. The
 * extra future dates used only for opponent logos are no longer requested;
 * the app uses its local logo library instead.
 *
 * A failed feed keeps its last verified copy on the server, so the app can show
 * old scores with a stale marker. An empty list without that marker means the
 * feed answered and there are no games.
 */
export function useEspnRecentScores(
  sportId: string,
  days = 8,
  extraDates: string[] = [],
  options: { enabled?: boolean } = {},
) {
  const todayKey = localDateKey();
  const recentDates = useMemo(() => recentLocalDateKeys(days), [days, todayKey]);
  const extraKey = extraDates.join(",");
  const [historyReady, setHistoryReady] = useState(false);

  // Let the current-day request and the first screen paint before asking for
  // the older results. This is progressive loading, not a screen-wide block.
  useEffect(() => {
    setHistoryReady(false);
    const timer = window.setTimeout(() => setHistoryReady(true), 350);
    return () => window.clearTimeout(timer);
  }, [sportId, days]);

  const dates = useMemo(() => {
    const selectedExtras = extraKey.split(",").filter(Boolean);
    const past = historyReady ? recentDates.slice(1) : [];
    return Array.from(new Set([todayKey, ...selectedExtras, ...past]));
  }, [todayKey, extraKey, historyReady, recentDates]);

  const queries = useQueries({
    queries: dates.map((date) => {
      const cacheKey = `espn-scores:${sportId}:${date}`;
      const cached = readCachedData<ScoreFeedResponse>(cacheKey);
      const isToday = date === todayKey;
      return {
        queryKey: ["espn-daily-scores", sportId, date],
        // Today (and an explicit selected date) starts first; past days share
        // the same query pool and appear as the reader scrolls or after paint.
        queryFn: async ({ signal }: { signal: AbortSignal }) => {
          const payload = await fetchEspnScores(sportId, date, signal);
          writeCachedData(cacheKey, payload, { staleAfterMs: isToday ? 30 * 1000 : 5 * 60 * 1000 });
          return payload;
        },
        initialData: cached?.data,
        initialDataUpdatedAt: cached?.timestamp,
        staleTime: isToday ? 30 * 1000 : 5 * 60 * 1000,
        refetchInterval: (query: { state: { data?: ScoreFeedResponse } }) =>
          query.state.data?.refreshing ? 2500 : isToday ? 60 * 1000 : (false as const),
        enabled: options.enabled ?? true,
      };
    }),
  });

  const payloads = queries
    .map((query) => query.data)
    .filter((payload): payload is ScoreFeedResponse => Boolean(payload));
  const games = dedupeGames(payloads.flatMap((payload) => payload.games));

  // Only the server's successful provider read time counts. query.dataUpdatedAt
  // is the device clock when the request finished, so a failed or empty answer
  // must never turn into a fresh "Scores updated" label.
  const updatedAt = latestScoreSuccessAt(payloads);

  const hasQueries = (options.enabled ?? true) && queries.length > 0;
  const anyQueryError = queries.some((query) => query.isError);
  const anyUnavailablePayload = payloads.some((payload) => payload.unavailable);
  const unavailable =
    hasQueries &&
    (queries.every((query) => query.isError || Boolean(query.data?.unavailable)) ||
      (payloads.length > 0 && payloads.every((payload) => payload.unavailable)));
  const stale =
    payloads.some((payload) => payload.stale) || anyQueryError || anyUnavailablePayload;

  const feeds = payloads.flatMap((payload) => payload.feeds);

  return {
    games,
    updatedAt,
    lastSuccessAt: updatedAt,
    stale,
    unavailable,
    refreshing: payloads.some((payload) => Boolean(payload.refreshing)),
    feeds,
    // More dates load after the first paint. Keep the rows on screen while
    // those dates load, so the page does not collapse and jump to the top.
    isLoading: games.length === 0 && queries.some((query) => query.isLoading),
    isError: unavailable && games.length === 0,
    refetch: () => Promise.all(queries.map((query) => query.refetch())),
  };
}

export default useEspnDailyScores;
