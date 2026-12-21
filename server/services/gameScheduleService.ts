import { Game } from '@shared/schema';

/**
 * In-memory store of the games we have seen, keyed by game id.
 *
 * The calendar importer hands its results to `cacheGames`, and score refreshes
 * update the same records. A schedule fetch never wipes a real score or final
 * state that a score feed already verified.
 */
class GameScheduleService {
  private games: Map<string, Game> = new Map();
  // When we last saw each game in a fresh fetch. The MAC feed drops a game
  // when the calendar day changes, so this lets us keep serving that day's
  // games until the user's local clock flips.
  private lastSeen: Map<string, number> = new Map();

  private isVerifiedSource(source: Game['dataSource'] | undefined): boolean {
    return source === 'espn' || source === 'ncaa';
  }

  private mergeGames(existing: Game, incoming: Game): Game {
    const incomingVerified = this.isVerifiedSource(incoming.dataSource);
    const existingVerified = this.isVerifiedSource(existing.dataSource);
    const incomingIsSchedule = !incomingVerified;

    // A stale scoreboard snapshot must not overwrite a newer verified copy.
    // Keep the newer status, score and lastUpdated; only fill missing fields.
    const incomingTime = Date.parse(incoming.lastUpdated || '') || 0;
    const existingTime = Date.parse(existing.lastUpdated || '') || 0;
    if (
      incomingVerified &&
      incoming.stale === true &&
      existingVerified &&
      existingTime >= incomingTime &&
      (existing.status === 'final' || existing.status === 'live')
    ) {
      const kept: Game = { ...incoming };
      for (const [key, value] of Object.entries(existing)) {
        if (key === 'links' || value === undefined || value === null || value === '') continue;
        (kept as Record<string, unknown>)[key] = value;
      }
      const links = { ...(incoming.links ?? {}), ...(existing.links ?? {}) };
      if (Object.keys(links).length > 0) kept.links = links;
      return kept;
    }

    // A calendar refresh often carries no score state. Keep the verified state
    // from a score feed, and never downgrade a final or live game to scheduled.
    const preserveExistingState =
      incomingIsSchedule &&
      existingVerified &&
      (existing.status !== 'scheduled' || incoming.status === 'scheduled') &&
      Boolean(existing.lastUpdated);

    let status: Game['status'];
    if (existing.status === 'final' && incoming.status !== 'final') {
      status = 'final';
    } else if (existing.status === 'live' && incoming.status === 'scheduled') {
      status = 'live';
    } else if (preserveExistingState) {
      status = existing.status;
    } else {
      status = incoming.status;
    }

    const links: Record<string, string> = { ...(existing.links ?? {}) };
    for (const [key, value] of Object.entries(incoming.links ?? {})) {
      if (value) links[key] = value;
    }

    const homeScore =
      typeof incoming.homeTeamScore === 'number'
        ? incoming.homeTeamScore
        : typeof incoming.homeScore === 'number'
          ? incoming.homeScore
          : existing.homeTeamScore ?? existing.homeScore;
    const awayScore =
      typeof incoming.awayTeamScore === 'number'
        ? incoming.awayTeamScore
        : typeof incoming.awayScore === 'number'
          ? incoming.awayScore
          : existing.awayTeamScore ?? existing.awayScore;

    const next: Game = { ...existing };
    for (const [key, value] of Object.entries(incoming)) {
      if (key === 'id' || key === 'status' || key === 'statusDetail' || key === 'links') continue;
      // A schedule refresh must not claim a verified score feed's record as its own.
      if (incomingIsSchedule && existingVerified && (key === 'dataSource' || key === 'stale')) continue;
      // Do not let empty values in a partial refresh erase real data.
      if (value === undefined || value === null || value === '') continue;
      (next as Record<string, unknown>)[key] = value;
    }

    next.status = status;
    // A verified final keeps its own detail when a weaker schedule refresh
    // tries to attach a different status word.
    next.statusDetail =
      incomingIsSchedule && existing.status === 'final' && status === 'final'
        ? existing.statusDetail
        : incoming.statusDetail ?? (status === existing.status ? existing.statusDetail : undefined);
    next.homeTeamScore = homeScore;
    next.awayTeamScore = awayScore;
    if (typeof homeScore === 'number') next.homeScore = homeScore;
    if (typeof awayScore === 'number') next.awayScore = awayScore;

    if (status === 'live') {
      next.clock = incoming.clock ?? (preserveExistingState ? existing.clock : incoming.clock);
      next.period = incoming.period ?? existing.period;
      next.periodDetail = incoming.periodDetail ?? existing.periodDetail;
      next.situation = incoming.situation ?? existing.situation;
    } else {
      next.clock = undefined;
      if (status === 'final') {
        next.period = incoming.period ?? existing.period;
        next.periodDetail = incoming.periodDetail ?? existing.periodDetail;
        next.situation = existing.situation;
      } else {
        next.period = undefined;
        next.periodDetail = undefined;
        next.situation = undefined;
      }
    }

    next.homeTeamLogo = incoming.homeTeamLogo || existing.homeTeamLogo;
    next.awayTeamLogo = incoming.awayTeamLogo || existing.awayTeamLogo;
    if (Object.keys(links).length > 0) next.links = links;

    // Verified provider data clears the stale flag. A calendar refresh keeps
    // the current freshness state.
    if (incomingVerified) {
      next.stale = Boolean(incoming.stale);
      next.lastUpdated = incoming.lastUpdated || new Date().toISOString();
    } else if (preserveExistingState) {
      next.lastUpdated = existing.lastUpdated;
      next.stale = existing.stale;
    } else {
      next.lastUpdated = incoming.lastUpdated || existing.lastUpdated || new Date().toISOString();
      next.stale = incoming.stale ?? existing.stale;
    }

    return next;
  }

  /**
   * Store games that have just been imported. Called by the calendar route and
   * by score routes.
   */
  cacheGames(games: Array<Partial<Game>>): void {
    const now = Date.now();
    for (const game of games) {
      if (!game.id) continue;
      const incoming = {
        ...game,
        lastUpdated: game.lastUpdated || new Date(now).toISOString(),
        stale: game.stale ?? false,
      } as Game;
      const existing = this.games.get(game.id);
      this.games.set(game.id, existing ? this.mergeGames(existing, incoming) : incoming);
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
   * Sports that have a game near a YYYYMMDD date. Used to pick the score
   * lookups for a day. There is no cap on the number of sports returned.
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
      const start = new Date(game.scheduledTime || game.startTime || '').getTime();
      if (Number.isFinite(start) && Math.abs(start - center) <= windowMs && game.sportId) {
        sports.add(game.sportId);
      }
    }

    return Array.from(sports);
  }

  /**
   * Merge a fresh feed with recently seen games that have dropped out of it.
   * Fresh data wins on id. A past scheduled game is left as scheduled; the app
   * never turns it into a final without a verified score.
   */
  mergeWithRecent(freshGames: Array<Partial<Game>>, hours = 36): Game[] {
    const byId = new Map<string, Game>();
    for (const game of freshGames) {
      if (!game.id) continue;
      byId.set(game.id, this.games.get(game.id) ?? ({ ...game } as Game));
    }

    for (const game of this.getRecentGames(hours)) {
      // ESPN and NCAA games are cached for the game-details page, but they must
      // not leak into the MAC calendar list and show up twice beside their MAC twin.
      if (game.id.startsWith("espn-") || game.id.startsWith("ncaa-")) continue;
      if (byId.has(game.id)) continue;
      byId.set(game.id, game);
    }

    return Array.from(byId.values());
  }

  /** Get a game by ID from the cache. */
  getGameById(gameId: string): Game | null {
    return this.games.get(gameId) ?? null;
  }

  /** Get games scheduled for today (local server date). */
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

  /** Update a game in memory (e.g. after receiving verified score updates). */
  updateGame(gameId: string, gameData: Partial<Game>): void {
    const existingGame = this.games.get(gameId);
    if (!existingGame) return;
    const incoming = {
      ...existingGame,
      ...gameData,
    } as Game;
    this.games.set(gameId, this.mergeGames(existingGame, incoming));
  }

  get size(): number {
    return this.games.size;
  }
}

// Export a singleton instance
export const gameScheduleService = new GameScheduleService();
