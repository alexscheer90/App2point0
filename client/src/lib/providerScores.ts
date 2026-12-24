import { Game } from "@shared/schema";
import { dedupeGames, gamesDescribeSameEvent, teamsLikelySame } from "@shared/gameMatching";
import { isAbnormalStatus } from "./liveMoments";

/**
 * Copy verified status, score and logo data from the score feed onto a calendar
 * game. A calendar entry is the schedule; it never replaces a verified score
 * or a provider status. The provider copy can list the teams in reverse order.
 */
export function applyProviderData(game: Game, provider: Game | undefined): Game {
  if (!provider) return game;

  const swapped =
    !teamsLikelySame(
      game.homeTeamId,
      game.homeTeamName ?? game.homeTeam,
      provider.homeTeamId,
      provider.homeTeamName ?? provider.homeTeam,
    ) &&
    teamsLikelySame(
      game.homeTeamId,
      game.homeTeamName ?? game.homeTeam,
      provider.awayTeamId,
      provider.awayTeamName ?? provider.awayTeam,
    );

  const providerVerified =
    isAbnormalStatus(provider.status) || provider.status === "live" || provider.status === "final";
  const calendarAbnormal = isAbnormalStatus(game.status);
  // A verified provider status always wins. If the provider still says
  // "scheduled" but the calendar says postponed, cancelled or delayed, keep
  // the explicit schedule change until the provider confirms something newer.
  const status = providerVerified
    ? provider.status
    : calendarAbnormal
      ? game.status
      : provider.status ?? game.status;
  const providerHasScore = provider.status === "live" || provider.status === "final";
  const showsScore = status === "live" || status === "final";

  const providerHomeScore = swapped ? provider.awayTeamScore : provider.homeTeamScore;
  const providerAwayScore = swapped ? provider.homeTeamScore : provider.awayTeamScore;
  const providerHomeAlias = swapped ? provider.awayScore : provider.homeScore;
  const providerAwayAlias = swapped ? provider.homeScore : provider.awayScore;
  const homeTeamScore = showsScore
    ? providerHasScore
      ? providerHomeScore ?? providerHomeAlias ?? game.homeTeamScore
      : (swapped ? game.awayTeamScore : game.homeTeamScore) ?? game.homeScore
    : undefined;
  const awayTeamScore = showsScore
    ? providerHasScore
      ? providerAwayScore ?? providerAwayAlias ?? game.awayTeamScore
      : (swapped ? game.homeTeamScore : game.awayTeamScore) ?? game.awayScore
    : undefined;

  // A live football scoreboard names the team with the ball. Flip the side
  // when the provider lists the two teams in the other order.
  const football = (game.sportId || provider.sportId || "").toLowerCase().includes("football");
  const providerPossession =
    provider.status === "live" && (provider.possession === "home" || provider.possession === "away")
      ? swapped
        ? provider.possession === "home"
          ? "away"
          : "home"
        : provider.possession
      : null;

  const statusDetail = providerVerified
    ? provider.statusDetail ?? (isAbnormalStatus(provider.status) ? game.statusDetail : undefined)
    : calendarAbnormal
      ? game.statusDetail
      : undefined;

  const merged: Game = {
    ...game,
    status,
    statusDetail,
    homeTeamScore,
    awayTeamScore,
    homeScore: homeTeamScore,
    awayScore: awayTeamScore,
    clock: providerHasScore ? provider.clock ?? game.clock : undefined,
    period: providerHasScore ? provider.period ?? game.period : undefined,
    periodDetail: providerHasScore ? provider.periodDetail ?? game.periodDetail : undefined,
    situation: providerHasScore ? provider.situation ?? game.situation : undefined,
    possession: football ? providerPossession : null,
    lastUpdated: provider.lastUpdated ?? game.lastUpdated,
    stale: Boolean(provider.stale) || Boolean(game.stale),
    dataSource: provider.dataSource ?? game.dataSource,
    homeTeamLogo: swapped
      ? provider.awayTeamLogo ?? game.homeTeamLogo
      : provider.homeTeamLogo ?? game.homeTeamLogo,
    awayTeamLogo: swapped
      ? provider.homeTeamLogo ?? game.awayTeamLogo
      : provider.awayTeamLogo ?? game.awayTeamLogo,
    homeTeamSchoolName: swapped
      ? provider.awayTeamSchoolName ?? game.homeTeamSchoolName
      : provider.homeTeamSchoolName ?? game.homeTeamSchoolName,
    awayTeamSchoolName: swapped
      ? provider.homeTeamSchoolName ?? game.awayTeamSchoolName
      : provider.awayTeamSchoolName ?? game.awayTeamSchoolName,
    links: { ...provider.links, ...game.links },
  };
  return merged;
}

/**
 * Overlay provider scores on the MAC calendar schedule and keep any provider
 * game the calendar does not list. One provider copy is used per calendar game.
 */
export function mergeProviderData(calendarGames: Game[], providerGames: Game[]): Game[] {
  const usedProviderIds = new Set<string>();
  const mergedCalendar = calendarGames.map((game) => {
    const provider = providerGames.find(
      (candidate) =>
        !usedProviderIds.has(candidate.id) && gamesDescribeSameEvent(game, candidate),
    );
    if (provider) usedProviderIds.add(provider.id);
    return applyProviderData(game, provider);
  });
  const unmatchedProviders = providerGames.filter((game) => !usedProviderIds.has(game.id));
  return dedupeGames([...mergedCalendar, ...unmatchedProviders]);
}
