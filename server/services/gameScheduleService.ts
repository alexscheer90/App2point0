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

  /**
   * Store games that have just been imported. Called by the calendar route.
   */
  cacheGames(games: Array<Partial<Game>>): void {
    for (const game of games) {
      if (game.id) {
        this.games.set(game.id, game as Game);
      }
    }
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
