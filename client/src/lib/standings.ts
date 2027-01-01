import type { StandingsEntry } from "@shared/schema";
import { isMacMemberForSport } from "@shared/conferenceMembership";
import { macSports } from "../data/macSports";

/**
 * Standings response details shared by the standings pages. A failed request
 * throws; when a refresh fails after an earlier success the server sends the
 * saved tables with stale: true instead of empty data.
 */
export interface StandingsSnapshot {
  data: Record<string, StandingsEntry[]>;
  /** Last time at least one table was verified from the MAC site. */
  updatedAt: string | null;
  /** Last verified time for each sport. */
  sportUpdatedAt: Record<string, string>;
  /** True when saved tables are shown because a refresh failed. */
  stale: boolean;
  /** True when saved or expired tables are being verified in the background. */
  refreshing?: boolean;
  /** Sports that still show saved rows after a failed refresh. */
  staleSports: string[];
  /** Sports with no verified rows because their refresh failed. */
  unavailableSports: string[];
}

export interface SchoolStandingsGroup {
  sportId: string;
  entries: StandingsEntry[];
}

export interface SchoolStandingsResult {
  groups: SchoolStandingsGroup[];
  updatedAt: string | null;
  sportUpdatedAt: Record<string, string>;
  stale: boolean;
  refreshing?: boolean;
  staleSports: string[];
  unavailableSports: string[];
}

/**
 * The sports where a school actually competes and has a MAC standings table.
 * Every sport with a table in which the school appears is included; a school
 * that is not a MAC member in a sport (for example an affiliate in another
 * sport) is left out. Sports are ordered the same way as the rest of the app.
 */
export function buildSchoolStandings(
  schoolId: string,
  allStandings: Record<string, StandingsEntry[]>,
  date: Date = new Date(),
): SchoolStandingsGroup[] {
  const id = (schoolId ?? "").trim().toLowerCase();
  if (!id) return [];
  const sportOrder = new Map(macSports.map((sport, index) => [sport.id, index]));

  return Object.keys(allStandings)
    .filter((sportId) => (allStandings[sportId]?.length ?? 0) > 0)
    .filter((sportId) => allStandings[sportId].some((entry) => entry.schoolId === id))
    .filter((sportId) => isMacMemberForSport(id, sportId, date))
    .sort((a, b) => {
      const aIndex = sportOrder.get(a);
      const bIndex = sportOrder.get(b);
      return (
        (aIndex === undefined ? Number.MAX_SAFE_INTEGER : aIndex) -
          (bIndex === undefined ? Number.MAX_SAFE_INTEGER : bIndex) || a.localeCompare(b)
      );
    })
    .map((sportId) => ({ sportId, entries: allStandings[sportId] }));
}
