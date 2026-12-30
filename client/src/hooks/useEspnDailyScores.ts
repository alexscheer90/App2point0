import { useMemo } from "react";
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
    refetchInterval: 60 * 1000,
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
  // Dates after today (for example, the visible upcoming games) bring in the
  // provider copy of those games, which has team logos the calendar feed lacks.
  const extraKey = extraDates.join(",");
  const dates = useMemo(
    () => Array.from(new Set([...recentDates, ...extraKey.split(",").filter(Boolean)])),
    [recentDates, extraKey],
  );

  const queries = useQueries({
    queries: dates.map((date) => {
      const cacheKey = `espn-scores:${sportId}:${date}`;
      const cached = readCachedData<ScoreFeedResponse>(cacheKey);
      return {
        queryKey: ["espn-daily-scores", sportId, date],
        enabled: options.enabled ?? true,
        queryFn: async ({ signal }: { signal: AbortSignal }) => {
          const payload = await fetchEspnScores(sportId, date, signal);
          writeCachedData(cacheKey, payload);
          return payload;
        },
        initialData: cached?.data,
        initialDataUpdatedAt: cached?.timestamp,
        staleTime: date === todayKey ? 30 * 1000 : 5 * 60 * 1000,
        refetchInterval: date === todayKey ? 60 * 1000 : (false as const),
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
    feeds,
    // More dates load when the list grows. Keep the rows on screen while those
    // dates load, so the page does not collapse and jump to the top.
    isLoading: games.length === 0 && queries.some((query) => query.isLoading),
    isError: unavailable && games.length === 0,
    refetch: () => Promise.all(queries.map((query) => query.refetch())),
  };
}

export default useEspnDailyScores;
