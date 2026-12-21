import type { Game, NewsItem } from "@shared/schema";

/**
 * Keep the whole conference visible while giving the favorite school a clear
 * place at the top or a visible marker.
 */

export function involvesFavorite(
  game: Pick<Game, "homeTeamId" | "awayTeamId">,
  favoriteSchoolId: string | null | undefined,
): boolean {
  if (!favoriteSchoolId) return false;
  return game.homeTeamId === favoriteSchoolId || game.awayTeamId === favoriteSchoolId;
}

/**
 * Sort games in the given order, then bring up to `maxFavoriteFirst` favorite
 * games to the top. Every game stays in the list, so the whole conference remains
 * on the page after the first favorite games.
 */
export function favoriteFirstGames<T extends Pick<Game, "homeTeamId" | "awayTeamId">>(
  games: T[],
  favoriteSchoolId: string | null | undefined,
  compare: (a: T, b: T) => number,
  maxFavoriteFirst = 2,
): T[] {
  const sorted = games.slice().sort(compare);
  if (!favoriteSchoolId) return sorted;
  const favorites: T[] = [];
  const rest: T[] = [];
  for (const game of sorted) {
    if (involvesFavorite(game, favoriteSchoolId) && favorites.length < maxFavoriteFirst) {
      favorites.push(game);
    } else {
      rest.push(game);
    }
  }
  return [...favorites, ...rest];
}

/**
 * Put up to `maxFavoriteFirst` favorite-school stories first. Every story stays
 * in the list, and the remaining stories keep their original newest-first order.
 */
export function favoriteFirstNews<T extends Pick<NewsItem, "schoolId">>(
  items: T[],
  favoriteSchoolId: string | null | undefined,
  maxFavoriteFirst = 2,
): T[] {
  if (!favoriteSchoolId) return items.slice();
  const favorites: T[] = [];
  const rest: T[] = [];
  for (const item of items) {
    if (item.schoolId === favoriteSchoolId && favorites.length < maxFavoriteFirst) {
      favorites.push(item);
    } else {
      rest.push(item);
    }
  }
  return [...favorites, ...rest];
}
