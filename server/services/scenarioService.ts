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
  /** Games at or after this instant are outside the conference regular season. */
  regularSeasonCutoff: string;
};

const FETCH_CONFIG: Record<ScenarioSportId, FetchConfig> = {
  football: {
    espnPath: "football/college-football",
    seasonParam: "2026",
    regularSeasonCutoff: "2026-12-05T00:00:00.000Z",
  },
  mbball: {
    espnPath: "basketball/mens-college-basketball",
    seasonParam: "2027",
    regularSeasonCutoff: "2027-03-08T00:00:00.000Z",
  },
  wbball: {
    espnPath: "basketball/womens-college-basketball",
    seasonParam: "2027",
    regularSeasonCutoff: "2027-03-08T00:00:00.000Z",
  },
};

const CACHE_MS = 5 * 60 * 1000;
type ScheduleCache = { at: number; games: ScenarioGame[]; issues: string[] };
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

function parseScheduleGames(
  schoolId: string,
  data: any,
  config: FetchConfig,
  allowedTeams: Set<string>,
): { games: ScenarioGame[]; issues: string[] } {
  const schoolByEspnId = new Map(
    Object.entries(ESPN_TEAM_IDS).map(([id, espnId]) => [espnId, id]),
  );
  const games: ScenarioGame[] = [];
  const issues: string[] = [];
  const events: any[] = Array.isArray(data?.events) ? data.events : [];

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
    if (!Number.isFinite(time) || time >= Date.parse(config.regularSeasonCutoff)) {
      continue;
    }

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
        id: `espn-${event.id}`,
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
        id: `espn-${event.id}`,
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
  }
  return { games, issues };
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
    for (const { schoolId, data } of results) {
      const parsed = parseScheduleGames(schoolId, data, config, allowedTeams);
      issues.push(...parsed.issues);
      for (const game of parsed.games) {
        const existingGame = byId.get(game.id);
        if (!existingGame) {
          byId.set(game.id, game);
        } else if (game.status === "final" && existingGame.status !== "final") {
          byId.set(game.id, game);
        }
      }
    }

    const entry: ScheduleCache = {
      at: Date.now(),
      games: Array.from(byId.values()).sort((a, b) => a.date.localeCompare(b.date)),
      issues: Array.from(new Set(issues)),
    };
    scheduleCache.set(cacheKey, entry);
    return entry;
  })().finally(() => {
    inflight.delete(cacheKey);
  });

  inflight.set(cacheKey, work);
  return work;
}

function verifyAgainstStandings(
  games: ScenarioGame[],
  standings: StandingsEntry[],
): { verified: boolean; mismatches: string[] } {
  const records = new Map<string, { wins: number; losses: number; ties: number }>();
  for (const entry of standings) {
    records.set(entry.schoolId, { wins: 0, losses: 0, ties: 0 });
  }
  for (const game of games) {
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
    const winner = records.get(winnerId);
    const loserId = winnerId === game.homeTeamId ? game.awayTeamId : game.homeTeamId;
    const loser = records.get(loserId);
    if (winner) winner.wins += 1;
    if (loser) loser.losses += 1;
  }

  const mismatches: string[] = [];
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
      mismatches.push(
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
  const verification = verifyAgainstStandings(data.games, standings);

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
