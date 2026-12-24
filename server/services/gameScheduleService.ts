import { Game } from '@shared/schema';
import { loadCachedGames, saveCachedGames } from './gameCacheStore';

const STATE_FIELDS = new Set([
  'id',
  'status',
  'statusDetail',
  'homeTeamScore',
  'awayTeamScore',
  'homeScore',
  'awayScore',
  'clock',
  'period',
  'periodDetail',
  'situation',
  'possession',
  'homeTimeouts',
  'awayTimeouts',
  'stale',
  'lastUpdated',
  'dataSource',
  'scoreConflicts',
  'links',
]);

/**
 * Store of the games we have seen, keyed by game id.
 *
 * The calendar importer hands its results to `cacheGames`, and score refreshes
 * update the same records. Games are also saved in SQLite, so a shared game
 * link still opens after a server restart. A schedule fetch never wipes a real
 * score or final state that a score feed already verified.
 */
class GameScheduleService {
  private games: Map<string, Game> = new Map();
  // When we last saw each game in a fetch. The MAC feed drops a game
  // when the calendar day changes, so this lets us keep serving that day's
  // games until the user's local clock flips.
  private lastSeen: Map<string, number> = new Map();
  private hydrated = false;
  private hydratePromise: Promise<void> | null = null;
  private pendingWrites = new Set<Promise<void>>();

  /**
   * Load saved games once at startup, before routes and alert checks read the
   * cache. The work runs in the database worker, so this never blocks the
   * event loop.
   */
  async initialize(): Promise<void> {
    if (this.hydrated) return;
    if (!this.hydratePromise) {
      this.hydratePromise = (async () => {
        const stored = await loadCachedGames();
        for (const { game, lastSeen } of stored) {
          if (!game?.id || this.games.has(game.id)) continue;
          this.games.set(game.id, game);
          this.lastSeen.set(game.id, lastSeen);
        }
        this.hydrated = true;
      })().finally(() => {
        this.hydratePromise = null;
      });
    }
    await this.hydratePromise;
  }

  private queueSave(records: Array<{ game: Game; lastSeen: number }>): void {
    const pending = saveCachedGames(records).catch(() => {});
    this.pendingWrites.add(pending);
    void pending.finally(() => {
      this.pendingWrites.delete(pending);
    });
  }

  /** Wait for queued game-cache writes. Used by checks and shutdown paths. */
  async flushWrites(): Promise<void> {
    while (this.pendingWrites.size > 0) {
      await Promise.all(Array.from(this.pendingWrites));
    }
  }

  private isVerifiedSource(source: Game['dataSource'] | undefined): boolean {
    return source === 'espn' || source === 'ncaa';
  }

  private mergeGames(existing: Game, incoming: Game): Game {
    const incomingVerified = this.isVerifiedSource(incoming.dataSource);
    const existingVerified = this.isVerifiedSource(existing.dataSource);
    const incomingIsSchedule = !incomingVerified;

    const incomingTime = Date.parse(incoming.lastUpdated || '') || 0;
    const existingTime = Date.parse(existing.lastUpdated || '') || 0;

    // Keep every field of the stronger existing record, but fill details it
    // does not have (logos, links, venue) from the incoming copy.
    const keepExisting = (): Game => {
      const kept: Game = { ...existing };
      const record = kept as Record<string, unknown>;
      for (const [key, value] of Object.entries(incoming)) {
        if (STATE_FIELDS.has(key)) continue;
        if (value === undefined || value === null || value === '') continue;
        const current = record[key];
        if (current === undefined || current === null || current === '') record[key] = value;
      }
      const links: Record<string, string> = {};
      for (const source of [incoming.links, existing.links]) {
        for (const [key, value] of Object.entries(source ?? {})) {
          if (typeof value === 'string' && value.trim()) links[key] = value;
        }
      }
      if (Object.keys(links).length > 0) kept.links = links;
      return kept;
    };

    // A fresh verified final replaces an older final. Any other incoming copy
    // (live, scheduled, delayed or stale) must not overwrite a verified final.
    const incomingFreshFinal =
      incomingVerified && incoming.stale !== true && incoming.status === 'final';
    const incomingCanReplaceFinal =
      incomingFreshFinal && (!existingVerified || incomingTime >= existingTime);
    const protectFinal = existing.status === 'final' && existingVerified && !incomingCanReplaceFinal;
    if (protectFinal) return keepExisting();

    // A stale scoreboard snapshot must not overwrite a verified live or final
    // copy, even when the stale copy carries a newer timestamp.
    const protectStale =
      incomingVerified &&
      incoming.stale === true &&
      existingVerified &&
      (existing.status === 'final' || existing.status === 'live');
    if (protectStale) return keepExisting();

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

    const keepExistingScores =
      (existing.status === 'final' && !incomingCanReplaceFinal) ||
      (existing.status === 'live' && incoming.status === 'scheduled') ||
      (incomingIsSchedule && existingVerified);
    const incomingHome =
      typeof incoming.homeTeamScore === 'number'
        ? incoming.homeTeamScore
        : typeof incoming.homeScore === 'number'
          ? incoming.homeScore
          : undefined;
    const incomingAway =
      typeof incoming.awayTeamScore === 'number'
        ? incoming.awayTeamScore
        : typeof incoming.awayScore === 'number'
          ? incoming.awayScore
          : undefined;
    const existingHome = existing.homeTeamScore ?? existing.homeScore;
    const existingAway = existing.awayTeamScore ?? existing.awayScore;
    const homeScore = keepExistingScores
      ? existingHome
      : incomingHome ?? existingHome;
    const awayScore = keepExistingScores
      ? existingAway
      : incomingAway ?? existingAway;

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
    else delete next.homeScore;
    if (typeof awayScore === 'number') next.awayScore = awayScore;
    else delete next.awayScore;

    if (status === 'live') {
      const incomingIsLive = incoming.status === 'live';
      next.clock = incomingIsLive ? incoming.clock ?? existing.clock : existing.clock;
      next.period = incomingIsLive ? incoming.period ?? existing.period : existing.period;
      next.periodDetail = incomingIsLive
        ? incoming.periodDetail ?? existing.periodDetail
        : existing.periodDetail;
      next.situation = incomingIsLive
        ? incoming.situation ?? existing.situation
        : existing.situation;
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

  private changed(existing: Game | undefined, next: Game): boolean {
    if (!existing) return true;
    return JSON.stringify(existing) !== JSON.stringify(next);
  }

  /**
   * Store games that have just been imported. Called by the calendar route and
   * by score routes.
   */
  cacheGames(games: Array<Partial<Game>>): void {
    const now = Date.now();
    const changedRecords: Array<{ game: Game; lastSeen: number }> = [];
    for (const game of games) {
      if (!game.id) continue;
      const incoming = {
        ...game,
        lastUpdated: game.lastUpdated || new Date(now).toISOString(),
        stale: game.stale ?? false,
      } as Game;
      const existing = this.games.get(game.id);
      const next = existing ? this.mergeGames(existing, incoming) : incoming;
      const previousSeen = this.lastSeen.get(game.id) ?? 0;
      this.games.set(game.id, next);
      this.lastSeen.set(game.id, now);
      if (this.changed(existing, next) || now - previousSeen >= 5 * 60 * 1000) {
        changedRecords.push({ game: next, lastSeen: now });
      }
    }
    if (changedRecords.length > 0) this.queueSave(changedRecords);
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

  /** Update a game in memory and in the durable cache. */
  updateGame(gameId: string, gameData: Partial<Game>): void {
    const existingGame = this.games.get(gameId);
    if (!existingGame) return;

    // An explicit stale mark (a failed refresh or scoreboard watch) updates
    // freshness only. It must not be treated as an older snapshot that loses
    // to the current copy.
    const keys = Object.keys(gameData);
    if (keys.length === 1 && gameData.stale === true) {
      if (existingGame.stale) return;
      const next = { ...existingGame, stale: true };
      this.games.set(gameId, next);
      this.queueSave([{ game: next, lastSeen: this.lastSeen.get(gameId) ?? Date.now() }]);
      return;
    }

    const incoming = {
      ...existingGame,
      ...gameData,
    } as Game;
    const next = this.mergeGames(existingGame, incoming);
    this.games.set(gameId, next);
    if (this.changed(existingGame, next)) {
      this.queueSave([{ game: next, lastSeen: this.lastSeen.get(gameId) ?? Date.now() }]);
    }
  }

  /** Clear the in-memory copy so checks can simulate a server restart. */
  resetForTests(): void {
    this.games.clear();
    this.lastSeen.clear();
    this.hydrated = false;
    this.hydratePromise = null;
  }

  get size(): number {
    return this.games.size;
  }
}

// Export a singleton instance
export const gameScheduleService = new GameScheduleService();
