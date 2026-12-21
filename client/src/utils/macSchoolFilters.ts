import { Game, School } from '@shared/schema';
import { isConferenceMatchup, isMacMemberForSport } from '@shared/conferenceMembership';
import { macSchools } from '../data/macSchools';

export { isConferenceMatchup };

export function isMacSchoolForSport(schoolId: string, sportId: string, date: Date = new Date()): boolean {
  return isMacMemberForSport(schoolId, sportId, date);
}

export function getMacSchoolsForSport(sportId: string): School[] {
  if (sportId === 'all') {
    return macSchools.filter((school) => !school.affiliate);
  }

  return macSchools.filter((school) => isMacSchoolForSport(school.id, sportId));
}

export function isMacGameForSport(game: Game, sportId: string): boolean {
  return (
    isMacSchoolForSport(game.homeTeamId, sportId) ||
    isMacSchoolForSport(game.awayTeamId, sportId)
  );
}

export function filterMacGamesForSport(games: Game[], sportId: string): Game[] {
  if (!sportId) {
    return games;
  }

  return games.filter((game) => isMacGameForSport(game, sportId));
}
