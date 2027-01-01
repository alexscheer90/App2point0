import type { Game, StandingsEntry } from "./schema";
import {
  gamesDescribeSameEvent,
  type MatchableGame,
} from "./gameMatching";
import {
  isMacMemberForSport,
  normalizeConferenceSportId,
} from "./conferenceMembership";

/**
 * Pure diagnostic checks for sports data quality. These helpers are used by
 * the internal audit script and tests; they never change displayed data.
 */

export type GameQualityIssueCode =
  | "missing-id"
  | "invalid-teams"
  | "same-team"
  | "invalid-date"
  | "missing-final-score"
  | "invalid-score"
  | "tied-final"
  | "duplicate-game"
  | "conflicting-result";

export interface GameQualityIssue {
  code: GameQualityIssueCode;
  gameId: string;
  message: string;
}

type QualityGame = Partial<Game> & MatchableGame;

const NO_TIE_SPORTS = new Set(["football", "mbball", "wbball", "baseball", "softball", "wvball"]);

function sportFamilyForGame(game: QualityGame): string {
  return normalizeConferenceSportId(game.sportId ?? "");
}

function validScore(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && Number.isInteger(value) && value >= 0;
}

function gameScores(game: QualityGame): { home?: number; away?: number } {
  return {
    home: game.homeTeamScore ?? game.homeScore,
    away: game.awayTeamScore ?? game.awayScore,
  };
}

/**
 * Find missing, duplicate, impossible and conflicting game records.
 * A score conflict already recorded by the merge layer is surfaced here too,
 * so a monitor reports disagreements instead of hiding them.
 */
export function findGameDataIssues(games: QualityGame[]): GameQualityIssue[] {
  const issues: GameQualityIssue[] = [];

  games.forEach((game, index) => {
    const gameId = String(game.id ?? "").trim() || `game-${index}`;
    const push = (code: GameQualityIssueCode, message: string) =>
      issues.push({ code, gameId, message });

    if (!String(game.id ?? "").trim()) push("missing-id", "Game has no id.");

    const home = String(game.homeTeamId ?? "").trim();
    const away = String(game.awayTeamId ?? "").trim();
    if (!home || !away) {
      push("invalid-teams", "Game is missing a home or away team id.");
    } else if (home === away) {
      push("same-team", `Game lists ${home} on both sides.`);
    }

    const rawDate = game.startTime ?? game.scheduledTime ?? "";
    if (!rawDate || !Number.isFinite(Date.parse(rawDate))) {
      push("invalid-date", `Game has an invalid start time "${rawDate}".`);
    }

    const { home: homeScore, away: awayScore } = gameScores(game);
    const hasAnyScore = homeScore !== undefined || awayScore !== undefined;
    if (hasAnyScore) {
      if (!validScore(homeScore) || !validScore(awayScore)) {
        push("invalid-score", `Game has an impossible score ${String(homeScore)}-${String(awayScore)}.`);
      }
    }

    if (game.status === "final") {
      if (!validScore(homeScore) || !validScore(awayScore)) {
        push(
          "missing-final-score",
          `Final game is missing a complete non-negative score (${String(homeScore)}-${String(awayScore)}).`,
        );
      } else if (homeScore === awayScore && NO_TIE_SPORTS.has(sportFamilyForGame(game))) {
        push("tied-final", `${sportFamilyForGame(game)} final cannot end tied at ${homeScore}-${awayScore}.`);
      }
    }

    if (Array.isArray(game.scoreConflicts) && game.scoreConflicts.length > 0) {
      for (const conflict of game.scoreConflicts) {
        push(
          "conflicting-result",
          `Provider ${conflict.source ?? "unknown"} reports ${conflict.homeScore}-${conflict.awayScore} ` +
            `instead of the shown score.`,
        );
      }
    }
  });

  // Duplicate detection uses the same matcher as the score merge, so two
  // doubleheader games with separate provider ids stay separate.
  for (let left = 0; left < games.length; left += 1) {
    for (let right = left + 1; right < games.length; right += 1) {
      if (gamesDescribeSameEvent(games[left], games[right])) {
        issues.push({
          code: "duplicate-game",
          gameId: String(games[left].id ?? `game-${left}`),
          message: `Game duplicates ${String(games[right].id ?? `game-${right}`)}.`,
        });
      } else if (
        games[left].id &&
        games[left].id === games[right].id
      ) {
        issues.push({
          code: "duplicate-game",
          gameId: String(games[left].id),
          message: "Game id appears more than once.",
        });
      }
    }
  }

  return issues;
}

export interface StandingsResultsDiscrepancy {
  sportId: string;
  schoolId: string;
  standings: { wins: number; losses: number; ties: number };
  results: { wins: number; losses: number; ties: number };
  message: string;
}

/**
 * Compare conference records in an official standings table with final
 * conference game results. Only games between MAC members in the same sport
 * are counted; cancelled, postponed and unfinished games do not count.
 * The caller can limit the game set to a regular-season window.
 */
export function compareStandingsWithResults(
  standings: StandingsEntry[],
  games: QualityGame[],
  sportId: string,
  options: {
    membershipDate?: Date;
    includeGame?: (game: QualityGame) => boolean;
  } = {},
): StandingsResultsDiscrepancy[] {
  const normalizedSport = normalizeConferenceSportId(sportId);
  const records = new Map<string, { wins: number; losses: number; ties: number }>();
  const ensure = (schoolId: string) => {
    if (!records.has(schoolId)) records.set(schoolId, { wins: 0, losses: 0, ties: 0 });
    return records.get(schoolId)!;
  };

  for (const game of games) {
    if (game.status !== "final") continue;
    if (options.includeGame && !options.includeGame(game)) continue;
    if (normalizeConferenceSportId(game.sportId ?? "") !== normalizedSport) continue;
    const home = String(game.homeTeamId ?? "").trim().toLowerCase();
    const away = String(game.awayTeamId ?? "").trim().toLowerCase();
    if (!home || !away || home === away) continue;
    const date =
      options.membershipDate ??
      (game.startTime && Number.isFinite(Date.parse(game.startTime))
        ? new Date(game.startTime)
        : new Date());
    if (!isMacMemberForSport(home, normalizedSport, date)) continue;
    if (!isMacMemberForSport(away, normalizedSport, date)) continue;
    const { home: homeScore, away: awayScore } = gameScores(game);
    if (!validScore(homeScore) || !validScore(awayScore)) continue;
    if (homeScore === awayScore) {
      ensure(home).ties += 1;
      ensure(away).ties += 1;
    } else if (homeScore > awayScore) {
      ensure(home).wins += 1;
      ensure(away).losses += 1;
    } else {
      ensure(away).wins += 1;
      ensure(home).losses += 1;
    }
  }

  const discrepancies: StandingsResultsDiscrepancy[] = [];
  for (const entry of standings) {
    if (normalizeConferenceSportId(entry.sportId) !== normalizedSport) continue;
    const schoolId = String(entry.schoolId ?? "").trim().toLowerCase();
    const standing = {
      wins: entry.conference.wins,
      losses: entry.conference.losses,
      ties: entry.conference.ties ?? 0,
    };
    const result = records.get(schoolId) ?? { wins: 0, losses: 0, ties: 0 };
    if (
      standing.wins !== result.wins ||
      standing.losses !== result.losses ||
      standing.ties !== result.ties
    ) {
      discrepancies.push({
        sportId: normalizedSport,
        schoolId,
        standings: standing,
        results: { ...result },
        message:
          `${schoolId}: standings ${standing.wins}-${standing.losses}` +
          `${standing.ties ? `-${standing.ties}` : ""}, results ` +
          `${result.wins}-${result.losses}${result.ties ? `-${result.ties}` : ""}`,
      });
    }
  }
  return discrepancies;
}
