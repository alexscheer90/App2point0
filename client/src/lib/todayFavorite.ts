import type { Game, NewsItem } from "@shared/schema";

/**
 * Favorite-team helpers for the Today page.
 *
 * The favorite school gets priority on Today, not the whole app. These helpers
 * keep the selection pure so the result and news order are easy to check.
 */

export interface TodayNewsEntry {
  item: NewsItem;
  isFavorite: boolean;
}

function localDateKey(date: Date): string {
  return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

function gameStartTime(game: Game): number {
  const raw = game.scheduledTime || game.startTime || "";
  return raw ? new Date(raw).getTime() : Number.NaN;
}

/** Home and away scores, or null when either real score is missing. */
export function gameScores(game: Game): { home: number; away: number } | null {
  const home = game.homeTeamScore ?? game.homeScore;
  const away = game.awayTeamScore ?? game.awayScore;
  if (
    typeof home !== "number" ||
    typeof away !== "number" ||
    !Number.isFinite(home) ||
    !Number.isFinite(away)
  ) {
    return null;
  }
  return { home, away };
}

/**
 * The favorite school's most recent final game from today's local calendar
 * day, or null when it has not finished a game today. A final without both
 * scores is not shown as a result.
 */
export function todayFavoriteResult(
  games: Game[],
  favoriteSchoolId: string | null,
  now = new Date(),
): Game | null {
  if (!favoriteSchoolId) return null;
  const today = localDateKey(now);

  return (
    games
      .filter((game) => {
        if (game.status !== "final") return false;
        if (game.homeTeamId !== favoriteSchoolId && game.awayTeamId !== favoriteSchoolId) {
          return false;
        }
        if (!gameScores(game)) return false;
        const start = gameStartTime(game);
        return Number.isFinite(start) && localDateKey(new Date(start)) === today;
      })
      .sort((a, b) => gameStartTime(b) - gameStartTime(a))[0] ?? null
  );
}

function newsKey(item: NewsItem): { id: string; url: string } {
  return {
    id: String(item.id || "").trim(),
    url: String(item.url || "").trim(),
  };
}

/**
 * Build the Today news list. Up to two favorite-school stories come first.
 * The rest come from other schools so Today still shows the conference. Duplicate
 * ids and links are skipped.
 */
export function todayFavoriteNews(
  allNews: NewsItem[],
  favoriteSchoolId: string | null,
  favoriteNews: NewsItem[],
  limit = 3,
): TodayNewsEntry[] {
  const entries: TodayNewsEntry[] = [];
  const seenIds = new Set<string>();
  const seenUrls = new Set<string>();

  const add = (item: NewsItem, isFavorite: boolean): boolean => {
    if (!item || entries.length >= limit) return false;
    const key = newsKey(item);
    if (key.id && seenIds.has(key.id)) return false;
    if (key.url && seenUrls.has(key.url)) return false;
    if (key.id) seenIds.add(key.id);
    if (key.url) seenUrls.add(key.url);
    entries.push({ item, isFavorite });
    return true;
  };

  if (!favoriteSchoolId) {
    for (const item of allNews) {
      if (entries.length >= limit) break;
      add(item, false);
    }
    return entries;
  }

  let favoriteCount = 0;
  for (const item of favoriteNews) {
    if (favoriteCount >= 2 || entries.length >= limit) break;
    if (item.schoolId !== favoriteSchoolId) continue;
    if (add(item, true)) favoriteCount += 1;
  }

  // If the favorite feed failed but the all-school list has its stories, use
  // them rather than dropping the favorite from Today.
  if (favoriteCount === 0) {
    for (const item of allNews) {
      if (favoriteCount >= 2 || entries.length >= limit) break;
      if (item.schoolId !== favoriteSchoolId) continue;
      if (add(item, true)) favoriteCount += 1;
    }
  }

  for (const item of allNews) {
    if (entries.length >= limit) break;
    if (item.schoolId === favoriteSchoolId) continue;
    add(item, false);
  }

  return entries;
}
