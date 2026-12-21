import axios from "axios";
import type { StandingsEntry } from "@shared/schema";
import type { ScenarioGame } from "@shared/scenarioEngine";
import { getScenarioRulesForSport, type ScenarioSportId } from "@shared/scenarioRules";
import type { ScenarioDataResponse } from "@shared/scenarioApi";

/**
 * Complete regular-season conference games for #MSCnarios.
 *
 * The MAC calendar RSS only lists today and future games, so it cannot supply
 * head-to-head or common-opponent results. ESPN's team schedule endpoint gives
 * the whole season (final and scheduled games) for each MAC school. We fetch
 * each school's schedule, keep only games between MAC members before the
 * conference tournament, remove duplicates, and check the computed conference
 * records against the official MAC standings.
 *
 * Team ids are ESPN's stable college team ids (the same for football and
 * basketball).
 */
const ESPN_TEAM_IDS: Record<string, string> = {
  akron: "2006",
  ballstate: "2050",
  bowlinggreen: "189",
  buffalo: "2084",
  centralmichigan: "2117",
  easternmichigan: "2199",
  kentstate: "2309",
  massachusetts: "113",
  miamioh: "193",
  ohio: "195",
  toledo: "2649",
  westernmichigan: "2711",
  sacramentostate: "16",
};

const ESPN_BASE = "https://site.web.api.espn.com/apis/site/v2/sports";

type FetchConfig = {
  espnPath: string;
  seasonParam: string;
  /** Games before this instant or at/after the cutoff are outside conference play. */
  regularSeasonStart: string;
  regularSeasonCutoff: string;
  /** Counts from the official MAC schedule release for this season. */
  expectedTeams: number;
  expectedGames: number;
  expectedGamesPerTeam: number;
  expectedHomePerTeam: number;
  expectedAwayPerTeam: number;
  maxMeetingsPerPair: number;
};

// Counts come from the official MAC releases:
// - Football (2026, 13 teams): 8 conference games per team, 4 home and 4 away.
//   https://getsomemaction.com/news/2026/3/24/2026-mac-football-schedule-released.aspx
// - Men's basketball (2026-27, 12 teams): 22 games, 11 home and 11 away.
//   https://getsomemaction.com/news/2026/8/12/mac-announces-2026-27-mens-basketball-conference-schedule.aspx
// - Women's basketball (2026-27, 12 teams): 18 games, 9 home and 9 away.
//   https://getsomemaction.com/news/2026/8/12/mac-announces-2026-27-womens-basketball-conference-schedule.aspx
const FETCH_CONFIG: Record<ScenarioSportId, FetchConfig> = {
  football: {
    espnPath: "football/college-football",
    seasonParam: "2026",
    regularSeasonStart: "2026-08-28T00:00:00.000Z",
    regularSeasonCutoff: "2026-12-05T00:00:00.000Z",
    expectedTeams: 13,
    expectedGames: 52,
    expectedGamesPerTeam: 8,
    expectedHomePerTeam: 4,
    expectedAwayPerTeam: 4,
    maxMeetingsPerPair: 1,
  },
  mbball: {
    espnPath: "basketball/mens-college-basketball",
    seasonParam: "2027",
    regularSeasonStart: "2026-12-01T00:00:00.000Z",
    regularSeasonCutoff: "2027-03-08T00:00:00.000Z",
    expectedTeams: 12,
    expectedGames: 132,
    expectedGamesPerTeam: 22,
    expectedHomePerTeam: 11,
    expectedAwayPerTeam: 11,
    maxMeetingsPerPair: 2,
  },
  wbball: {
    espnPath: "basketball/womens-college-basketball",
    seasonParam: "2027",
    regularSeasonStart: "2027-01-01T00:00:00.000Z",
    regularSeasonCutoff: "2027-03-08T00:00:00.000Z",
    expectedTeams: 12,
    expectedGames: 108,
    expectedGamesPerTeam: 18,
    expectedHomePerTeam: 9,
    expectedAwayPerTeam: 9,
    maxMeetingsPerPair: 2,
  },
};

const CACHE_MS = 5 * 60 * 1000;
type ScheduleCache = {
  at: number;
  games: ScenarioGame[];
  issues: string[];
  conflicts: string[];
  coverage: Map<string, Set<string>>;
};
const scheduleCache = new Map<string, ScheduleCache>();
const inflight = new Map<string, Promise<ScheduleCache>>();

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchTeamSchedule(
  config: FetchConfig,
  espnTeamId: string,
): Promise<any> {
  const url = `${ESPN_BASE}/${config.espnPath}/teams/${espnTeamId}/schedule?season=${config.seasonParam}&seasontype=2`;
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await axios.get(url, {
        headers: { "User-Agent": "App2point0 scenario data" },
        timeout: 20000,
      });
      return response.data;
    } catch (error) {
      lastError = error;
      if (attempt === 0) await sleep(350);
    }
  }
  throw lastError instanceof Error ? lastError : new Error("ESPN team schedule failed");
}

interface ParsedSchedule {
  games: ScenarioGame[];
  issues: string[];
  /** Full game ids (espn-...) seen in this school's schedule. */
  seenGameIds: Set<string>;
}

function parseScheduleGames(
  schoolId: string,
  data: any,
  config: FetchConfig,
  allowedTeams: Set<string>,
): ParsedSchedule {
  const schoolByEspnId = new Map(
    Object.entries(ESPN_TEAM_IDS).map(([id, espnId]) => [espnId, id]),
  );
  const games: ScenarioGame[] = [];
  const issues: string[] = [];
  const seenGameIds = new Set<string>();
  const events: any[] = Array.isArray(data?.events) ? data.events : [];
  const seasonStart = Date.parse(config.regularSeasonStart);
  const seasonCutoff = Date.parse(config.regularSeasonCutoff);

  for (const event of events) {
    const competition = event?.competitions?.[0];
    if (!competition) continue;
    const competitors: any[] = Array.isArray(competition.competitors)
      ? competition.competitors
      : [];
    if (competitors.length !== 2) continue;
    const home = competitors.find((competitor) => competitor?.homeAway === "home");
    const away = competitors.find((competitor) => competitor?.homeAway === "away");
    if (!home || !away) continue;
    const homeTeamId = schoolByEspnId.get(String(home?.team?.id ?? ""));
    const awayTeamId = schoolByEspnId.get(String(away?.team?.id ?? ""));
    if (
      !homeTeamId ||
      !awayTeamId ||
      homeTeamId === awayTeamId ||
      !allowedTeams.has(homeTeamId) ||
      !allowedTeams.has(awayTeamId)
    ) {
      continue;
    }

    const date = typeof event.date === "string" ? event.date : "";
    const time = Date.parse(date);
    const gameId = `espn-${event.id}`;
    if (!Number.isFinite(time)) {
      issues.push(`Conference game ${gameId} for ${schoolId} has no valid date and is not counted.`);
      continue;
    }
    const noteText = [
      ...(Array.isArray(event?.notes) ? event.notes : []),
      ...(Array.isArray(competition?.notes) ? competition.notes : []),
    ]
      .map((note: any) => String(note?.headline ?? ""))
      .join(" ");
    const isConferenceChampionship = /championship/i.test(noteText);
    if (time < seasonStart || time >= seasonCutoff) {
      // The football MAC Championship is a conference game after the regular
      // season and is not part of the 8-game round robin. Do not report it as
      // a data problem. Any other out-of-window game is still flagged.
      if (isConferenceChampionship) continue;
      const label = time < seasonStart ? "before" : "after";
      issues.push(
        `Conference game ${gameId} (${homeTeamId} vs ${awayTeamId}) is ${label} the regular-season window and is not counted.`,
      );
      continue;
    }
    seenGameIds.add(gameId);

    const statusType = competition?.status?.type ?? {};
    const state = String(statusType.state ?? "");
    const completed = Boolean(statusType.completed);
    const homeScoreRaw = home?.score?.value;
    const awayScoreRaw = away?.score?.value;
    const homeScore =
      typeof homeScoreRaw === "number" && Number.isFinite(homeScoreRaw)
        ? homeScoreRaw
        : undefined;
    const awayScore =
      typeof awayScoreRaw === "number" && Number.isFinite(awayScoreRaw)
        ? awayScoreRaw
        : undefined;

    let game: ScenarioGame | null = null;
    if (state === "post" && completed) {
      let winnerId: string | undefined;
      if (typeof homeScore === "number" && typeof awayScore === "number" && homeScore !== awayScore) {
        winnerId = homeScore > awayScore ? homeTeamId : awayTeamId;
      } else if (home?.winner === true) {
        winnerId = homeTeamId;
      } else if (away?.winner === true) {
        winnerId = awayTeamId;
      }
      game = {
        id: gameId,
        date,
        homeTeamId,
        awayTeamId,
        status: "final",
        homeScore,
        awayScore,
        winnerId,
        venue: competition?.venue?.fullName || undefined,
      };
    } else if (state === "pre") {
      game = {
        id: gameId,
        date,
        homeTeamId,
        awayTeamId,
        status: "scheduled",
        venue: competition?.venue?.fullName || undefined,
      };
    } else if (state === "in") {
      issues.push(`Live game ${event.id} is not counted until it is final.`);
    }

    if (game) games.push(game);
  }

  if (events.length === 0) {
    issues.push(`ESPN returned no games for ${schoolId}.`);
  } else if (seenGameIds.size === 0) {
    issues.push(`ESPN returned no conference games for ${schoolId}.`);
  }
  return { games, issues, seenGameIds };
}

async function loadSeasonGames(
  sportId: ScenarioSportId,
  schoolIds: string[],
): Promise<ScheduleCache> {
  const now = Date.now();
  const allowedTeams = new Set(schoolIds);
  const cacheKey = `${sportId}:${Array.from(allowedTeams).sort().join(",")}`;
  const cached = scheduleCache.get(cacheKey);
  if (cached && now - cached.at < CACHE_MS) return cached;

  const existing = inflight.get(cacheKey);
  if (existing) return existing;

  const config = FETCH_CONFIG[sportId];
  const teams = schoolIds.filter((schoolId) => ESPN_TEAM_IDS[schoolId]);
  if (teams.length === 0) {
    throw new Error(`No ESPN team ids are configured for ${sportId}.`);
  }

  const work = (async (): Promise<ScheduleCache> => {
    const results = new Array<{ schoolId: string; data: any }>(teams.length);
    const failures: string[] = [];
    let nextIndex = 0;
    const workerCount = Math.min(4, teams.length);
    await Promise.all(
      Array.from({ length: workerCount }, async () => {
        while (nextIndex < teams.length) {
          const index = nextIndex;
          nextIndex += 1;
          const schoolId = teams[index];
          try {
            const data = await fetchTeamSchedule(config, ESPN_TEAM_IDS[schoolId]);
            results[index] = { schoolId, data };
          } catch (error) {
            failures.push(
              `${schoolId}: ${error instanceof Error ? error.message : "schedule fetch failed"}`,
            );
          }
        }
      }),
    );
    if (failures.length > 0) {
      throw new Error(`ESPN schedule fetch failed for ${failures.join("; ")}`);
    }

    const byId = new Map<string, ScenarioGame>();
    const issues: string[] = [];
    const conflicts: string[] = [];
    const coverage = new Map<string, Set<string>>();
    for (const { schoolId, data } of results) {
      const parsed = parseScheduleGames(schoolId, data, config, allowedTeams);
      issues.push(...parsed.issues);
      for (const gameId of Array.from(parsed.seenGameIds)) {
        const schools = coverage.get(gameId) ?? new Set<string>();
        schools.add(schoolId);
        coverage.set(gameId, schools);
      }
      for (const game of parsed.games) {
        const existingGame = byId.get(game.id);
        if (!existingGame) {
          byId.set(game.id, game);
          continue;
        }
        // Both schools' schedules should describe the same event the same way.
        // Report any disagreement so a bad school feed cannot pass silently.
        if (existingGame.homeTeamId !== game.homeTeamId || existingGame.awayTeamId !== game.awayTeamId) {
          conflicts.push(
            `Event ${game.id} lists different home/away teams (${existingGame.homeTeamId} vs ${existingGame.awayTeamId} and ${game.homeTeamId} vs ${game.awayTeamId}).`,
          );
          continue;
        }
        if (existingGame.date !== game.date) {
          conflicts.push(
            `Event ${game.id} has different dates (${existingGame.date} and ${game.date}).`,
          );
        }
        if (existingGame.status !== game.status) {
          // A final from one school feed is stronger than a pending copy from
          // the other. Still report the disagreement.
          conflicts.push(
            `Event ${game.id} has different statuses (${existingGame.status} and ${game.status}).`,
          );
          if (game.status === "final" && existingGame.status !== "final") {
            byId.set(game.id, game);
          }
          continue;
        }
        if (game.status === "final") {
          const existingHasScores =
            typeof existingGame.homeScore === "number" && typeof existingGame.awayScore === "number";
          const gameHasScores =
            typeof game.homeScore === "number" && typeof game.awayScore === "number";
          if (
            existingHasScores &&
            gameHasScores &&
            (existingGame.homeScore !== game.homeScore || existingGame.awayScore !== game.awayScore)
          ) {
            conflicts.push(
              `Event ${game.id} has conflicting final scores (${existingGame.awayScore}-${existingGame.homeScore} and ${game.awayScore}-${game.homeScore}).`,
            );
            continue;
          }
          if (!existingHasScores && gameHasScores) {
            byId.set(game.id, game);
            continue;
          }
          if (
            existingGame.winnerId &&
            game.winnerId &&
            existingGame.winnerId !== game.winnerId
          ) {
            conflicts.push(`Event ${game.id} has conflicting winners.`);
          }
        }
      }
    }

    const entry: ScheduleCache = {
      at: Date.now(),
      games: Array.from(byId.values()).sort((a, b) => a.date.localeCompare(b.date)),
      issues: Array.from(new Set(issues)),
      conflicts: Array.from(new Set(conflicts)),
      coverage,
    };
    scheduleCache.set(cacheKey, entry);
    return entry;
  })().finally(() => {
    inflight.delete(cacheKey);
  });

  inflight.set(cacheKey, work);
  return work;
}

export interface ScenarioVerificationOptions {
  /** Schools whose ESPN schedule listed each game id. */
  coverage?: Map<string, Set<string>>;
  /** Conflicts found while merging the school schedules. */
  conflicts?: string[];
}

/**
 * Check the schedule against the official MAC schedule release and the MAC
 * standings: team count, game count per team, home/away split, repeat
 * meetings, season window, complete final scores, both schools' schedule
 * coverage, and conference records.
 */
export function verifyScenarioSchedule(
  sportId: ScenarioSportId,
  games: ScenarioGame[],
  standings: StandingsEntry[],
  options: ScenarioVerificationOptions = {},
): { verified: boolean; mismatches: string[] } {
  const config = FETCH_CONFIG[sportId];
  const mismatches: string[] = [];
  const add = (message: string) => {
    if (!mismatches.includes(message)) mismatches.push(message);
  };
  for (const conflict of options.conflicts ?? []) add(conflict);

  const byId = new Map<string, ScenarioGame>();
  for (const game of games) {
    if (byId.has(game.id)) {
      add(`Duplicate game id ${game.id} in the conference schedule.`);
      continue;
    }
    byId.set(game.id, game);
  }
  const uniqueGames = Array.from(byId.values());

  const standingsTeams = new Map(standings.map((entry) => [entry.schoolId, entry]));
  if (standingsTeams.size !== standings.length) {
    add("MAC standings list has duplicate team entries.");
  }
  if (standingsTeams.size !== config.expectedTeams) {
    add(
      `MAC standings list ${standingsTeams.size} teams; the official MAC schedule has ${config.expectedTeams}.`,
    );
  }
  if (uniqueGames.length !== config.expectedGames) {
    add(
      `Found ${uniqueGames.length} conference games; the official MAC schedule has ${config.expectedGames}.`,
    );
  }

  const start = Date.parse(config.regularSeasonStart);
  const cutoff = Date.parse(config.regularSeasonCutoff);
  const counts = new Map<string, { total: number; home: number; away: number }>();
  for (const schoolId of Array.from(standingsTeams.keys())) {
    counts.set(schoolId, { total: 0, home: 0, away: 0 });
  }
  const pairMeetings = new Map<string, { teams: [string, string]; count: number; dates: string[] }>();

  for (const game of uniqueGames) {
    const home = standingsTeams.has(game.homeTeamId);
    const away = standingsTeams.has(game.awayTeamId);
    if (!home) add(`Game ${game.id} has home team ${game.homeTeamId}, which is not in the MAC standings.`);
    if (!away) add(`Game ${game.id} has away team ${game.awayTeamId}, which is not in the MAC standings.`);
    if (game.homeTeamId === game.awayTeamId) {
      add(`Game ${game.id} lists the same team (${game.homeTeamId}) on both sides.`);
    }
    if (home) {
      const entry = counts.get(game.homeTeamId)!;
      entry.total += 1;
      entry.home += 1;
    }
    if (away) {
      const entry = counts.get(game.awayTeamId)!;
      entry.total += 1;
      entry.away += 1;
    }
    if (game.homeTeamId !== game.awayTeamId) {
      const key = [game.homeTeamId, game.awayTeamId].sort().join("|");
      const pair = pairMeetings.get(key) ?? {
        teams: [game.homeTeamId, game.awayTeamId] as [string, string],
        count: 0,
        dates: [],
      };
      pair.count += 1;
      pair.dates.push(game.date);
      pairMeetings.set(key, pair);
    }

    const time = Date.parse(game.date);
    if (!Number.isFinite(time)) {
      add(`Game ${game.id} has no valid date.`);
    } else if (time < start || time >= cutoff) {
      add(`Game ${game.id} (${game.date}) is outside the conference regular-season window.`);
    }

    if (game.status === "final") {
      const hasBothScores =
        typeof game.homeScore === "number" &&
        Number.isFinite(game.homeScore) &&
        typeof game.awayScore === "number" &&
        Number.isFinite(game.awayScore);
      const label = `${game.awayTeamId} at ${game.homeTeamId} (${game.id})`;
      if (!hasBothScores) {
        add(`Final game ${label} has no complete final score.`);
      } else if (game.homeScore === game.awayScore) {
        add(`Final game ${label} has a tied score ${game.homeScore}-${game.awayScore}; MAC games have no ties.`);
      } else {
        const scoreWinner = game.homeScore! > game.awayScore! ? game.homeTeamId : game.awayTeamId;
        if (game.winnerId && game.winnerId !== scoreWinner) {
          add(`Final game ${label} lists ${game.winnerId} as the winner, but the score favors ${scoreWinner}.`);
        }
      }
    } else if (game.status !== "scheduled") {
      add(`Game ${game.id} has an unknown status (${String(game.status)}).`);
    }
  }

  for (const [schoolId, entry] of Array.from(standingsTeams.entries())) {
    const count = counts.get(schoolId)!;
    if (
      count.total !== config.expectedGamesPerTeam ||
      count.home !== config.expectedHomePerTeam ||
      count.away !== config.expectedAwayPerTeam
    ) {
      add(
        `${schoolId}: schedule has ${count.total} conference games (${count.home} home, ${count.away} away); the official MAC schedule has ${config.expectedGamesPerTeam} (${config.expectedHomePerTeam} home, ${config.expectedAwayPerTeam} away).`,
      );
    }
  }

  for (const pair of Array.from(pairMeetings.values())) {
    if (pair.count > config.maxMeetingsPerPair) {
      add(
        `${pair.teams[0]} and ${pair.teams[1]} meet ${pair.count} times in the conference schedule; the limit is ${config.maxMeetingsPerPair}.`,
      );
    }
    const gameDays = new Set(pair.dates.map((date) => date.slice(0, 10)));
    if (pair.count > 1 && gameDays.size < pair.count) {
      add(`${pair.teams[0]} and ${pair.teams[1]} have two conference games on the same date.`);
    }
  }

  if (options.coverage) {
    for (const game of uniqueGames) {
      const seenBy = options.coverage.get(game.id);
      if (!seenBy || seenBy.size === 0) {
        add(`Game ${game.id} (${game.awayTeamId} at ${game.homeTeamId}) was not found in either school's ESPN schedule.`);
        continue;
      }
      if (!seenBy.has(game.homeTeamId)) {
        add(`Game ${game.id} (${game.awayTeamId} at ${game.homeTeamId}) is missing from ${game.homeTeamId}'s ESPN schedule.`);
      }
      if (!seenBy.has(game.awayTeamId)) {
        add(`Game ${game.id} (${game.awayTeamId} at ${game.homeTeamId}) is missing from ${game.awayTeamId}'s ESPN schedule.`);
      }
    }
  }

  const records = new Map<string, { wins: number; losses: number; ties: number }>();
  for (const entry of standings) {
    records.set(entry.schoolId, { wins: 0, losses: 0, ties: 0 });
  }
  for (const game of uniqueGames) {
    if (game.status !== "final") continue;
    const winnerId =
      game.winnerId ??
      (typeof game.homeScore === "number" &&
      typeof game.awayScore === "number" &&
      game.homeScore !== game.awayScore
        ? game.homeScore > game.awayScore
          ? game.homeTeamId
          : game.awayTeamId
        : undefined);
    if (!winnerId) continue;
    const loserId = winnerId === game.homeTeamId ? game.awayTeamId : game.homeTeamId;
    const winner = records.get(winnerId);
    const loser = records.get(loserId);
    if (winner) winner.wins += 1;
    if (loser) loser.losses += 1;
  }

  for (const entry of standings) {
    const computed = records.get(entry.schoolId) ?? { wins: 0, losses: 0, ties: 0 };
    const expected = {
      wins: entry.conference.wins,
      losses: entry.conference.losses,
      ties: entry.conference.ties ?? 0,
    };
    if (
      computed.wins !== expected.wins ||
      computed.losses !== expected.losses ||
      computed.ties !== expected.ties
    ) {
      add(
        `${entry.schoolId}: MAC standings ${expected.wins}-${expected.losses}${expected.ties ? `-${expected.ties}` : ""}, game results ${computed.wins}-${computed.losses}${computed.ties ? `-${computed.ties}` : ""}`,
      );
    }
  }
  return { verified: mismatches.length === 0, mismatches };
}

/** Cached season games for a sport, verified against the current MAC standings. */
export async function getScenarioData(
  sportId: string,
  standings: StandingsEntry[],
): Promise<Omit<ScenarioDataResponse, "success">> {
  const rules = getScenarioRulesForSport(sportId);
  if (!rules) {
    throw new Error(`Official rules are not loaded for ${sportId}.`);
  }
  const data = await loadSeasonGames(
    rules.sportId,
    standings.map((entry) => entry.schoolId),
  );
  const verification = verifyScenarioSchedule(rules.sportId, data.games, standings, {
    coverage: data.coverage,
    conflicts: data.conflicts,
  });

  return {
    sportId: rules.sportId,
    seasonLabel: rules.seasonLabel,
    games: data.games,
    verifiedAgainstStandings: verification.verified,
    verificationMismatches: verification.mismatches,
    dataIssues: data.issues,
    updatedAt: new Date(data.at).toISOString(),
    rules,
  };
}
