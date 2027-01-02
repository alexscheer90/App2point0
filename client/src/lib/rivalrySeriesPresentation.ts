export interface SeriesSideLike {
  wins?: number | null;
}

export interface FavoriteSideLike {
  team: { id: string };
}

/**
 * Put the side with more wins first. Equal totals keep their original order so
 * tied series and three-way lists stay stable.
 */
export function leadingFirst<T extends SeriesSideLike>(a: T, b: T): [T, T] {
  const aw = a.wins ?? 0;
  const bw = b.wins ?? 0;
  return bw > aw ? [b, a] : [a, b];
}

/**
 * Format a two-way series score. Callers pass the leader's wins first when a
 * leader is being named, so the leading school's total always appears first.
 */
export function seriesScore(
  firstWins: number | null | undefined,
  secondWins: number | null | undefined,
  ties?: number | null,
): string {
  const tieText = ties && ties > 0 ? `–${ties}` : "";
  return `${firstWins ?? 0}–${secondWins ?? 0}${tieText}`;
}

/**
 * Move the favorite school's side to the left of the card without changing
 * which win total belongs to which school. The summary record is computed
 * separately, so favoriting never reverses the leader-first series score.
 */
export function orderSidesForFavorite<T extends FavoriteSideLike>(
  sides: T[],
  favoriteSchoolId?: string | null,
): T[] {
  if (!favoriteSchoolId) return sides;
  const index = sides.findIndex((side) => side.team.id === favoriteSchoolId);
  if (index <= 0) return sides;
  return [sides[index], ...sides.filter((_, i) => i !== index)];
}

/** Sort three-way win totals leader-first, keeping original order on ties. */
export function leaderFirstThreeWay<T extends SeriesSideLike>(sides: T[]): T[] {
  return sides
    .map((side, index) => ({ side, index }))
    .sort((a, b) => (b.side.wins ?? 0) - (a.side.wins ?? 0) || a.index - b.index)
    .map((entry) => entry.side);
}
