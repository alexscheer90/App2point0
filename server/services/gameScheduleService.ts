import { Game } from '@shared/schema';

/**
 * In-memory store of the games we have seen, keyed by game id.
 *
 * This used to fetch `/api/games/:id` over HTTP from the server's own API, which can
 * never work in Node (a relative URL has no base) and would recurse if it ever did.
 * The calendar importer now hands its results to `cacheGames`, and the game-detail
 * route reads them back from here.
 */
class GameScheduleService {
  private games: Map<string, Game> = new Map();
  // When we last saw each game in a fresh calendar fetch. The MAC feed drops a
  // game when the calendar day changes, so this lets us keep serving that day's
  // games until the user's local clock flips.
  private lastSeen: Map<string, number> = new Map();

  /**
   * Store games that have just been imported. Called by the calendar route.
   */
  cacheGames(games: Array<Partial<Game>>): void {
    const now = Date.now();
    for (const game of games) {
      if (!game.id) continue;

      // The MAC calendar feed has no team logos and no watch link. A score
      // refresh adds them, and the calendar is fetched again every ten minutes,
      // so keep the added values here.
      const existing = this.games.get(game.id);
      if (!existing) {
        this.games.set(game.id, game as Game);
        this.lastSeen.set(game.id, now);
        continue;
      }

      const links: Record<string, string> = { ...(existing.links ?? {}) };
      for (const [key, value] of Object.entries(game.links ?? {})) {
        if (value) links[key] = value;
      }

      this.games.set(game.id, {
        ...game,
        homeTeamLogo: game.homeTeamLogo ?? existing.homeTeamLogo,
        awayTeamLogo: game.awayTeamLogo ?? existing.awayTeamLogo,
        ...(Object.keys(links).length > 0 ? { links } : {}),
      } as Game);
      this.lastSeen.set(game.id, now);
    }
  }

  /**
   * Games seen recently, even if the feed no longer lists them. A game is kept
   * for `hours` after the last time it appeared in a fetch (default 36 hours),
   * which covers the rest of the local day for every US timezone.
   */
  getRecentGames(hours = 36): Game[] {
    const cutoff = Date.now() - hours * 60 * 60 * 1000;
    return Array.from(this.games.entries())
      .filter(([id]) => (this.lastSeen.get(id) ?? 0) >= cutoff)
      .map(([, game]) => game);
  }

  /**
   * Sports that have a game near a YYYYMMDD date. Used to limit a score lookup
   * to the sports that are actually playing instead of every MAC sport.
   */
  getSportsNearDate(dateKey: string, windowHours = 24): string[] {
    const match = /^(\d{4})(\d{2})(\d{2})$/.exec(dateKey);
    if (!match) return [];

    const center = new Date(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3]),
      12,
    ).getTime();
    const windowMs = windowHours * 60 * 60 * 1000;
    const sports = new Set<string>();

    for (const game of Array.from(this.games.values())) {
      const start = new Date(game.scheduledTime || game.startTime || "").getTime();
      if (Number.isFinite(start) && Math.abs(start - center) <= windowMs && game.sportId) {
        sports.add(game.sportId);
      }
    }

    return Array.from(sports);
  }

  /**
   * Merge a fresh feed with recently seen games that have dropped out of it.
   * Fresh data wins on id. A cached game that has clearly finished is marked
   * final so it stops looking like an upcoming game.
   */
  mergeWithRecent(freshGames: Array<Partial<Game>>, hours = 36): Game[] {
    const byId = new Map<string, Game>();
    for (const game of freshGames) {
      if (game.id) byId.set(game.id, game as Game);
    }

    const now = Date.now();
    for (const game of this.getRecentGames(hours)) {
      // ESPN and NCAA games are cached for the game-details page, but they must
      // not leak into the MAC calendar list and show up twice beside their MAC twin.
      if (game.id.startsWith("espn-") || game.id.startsWith("ncaa-")) continue;
      if (byId.has(game.id)) continue;

      const start = new Date(game.scheduledTime || game.startTime).getTime();
      // Four hours after the scheduled start, an old scheduled game is over.
      const isOver = Number.isFinite(start) && now - start > 4 * 60 * 60 * 1000;
      byId.set(game.id, isOver && game.status === "scheduled" ? { ...game, status: "final" } : game);
    }

    return Array.from(byId.values());
  }

  /**
   * Get a game by ID from the cache.
   */
  getGameById(gameId: string): Game | null {
    return this.games.get(gameId) ?? null;
  }

  /**
   * Get games scheduled for today (local server date).
   */
  getTodaysGames(): Game[] {
    const today = new Date();
    const isToday = (value: string | undefined): boolean => {
      if (!value) return false;
      const date = new Date(value);
      return (
        date.getFullYear() === today.getFullYear() &&
        date.getMonth() === today.getMonth() &&
        date.getDate() === today.getDate()
      );
    };

    return Array.from(this.games.values()).filter((game) =>
      isToday(game.startTime ?? game.scheduledTime),
    );
  }

  /**
   * Update a game in memory (e.g. after receiving score updates).
   */
  updateGame(gameId: string, gameData: Partial<Game>): void {
    const existingGame = this.games.get(gameId);

    if (existingGame) {
      this.games.set(gameId, { ...existingGame, ...gameData });
    }
  }

  get size(): number {
    return this.games.size;
  }
}

// Export a singleton instance
export const gameScheduleService = new GameScheduleService();
