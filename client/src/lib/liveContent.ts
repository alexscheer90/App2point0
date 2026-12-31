import { useEffect, useState } from "react";
import { apiUrl } from "./apiBase";
import { fetchWithRetry } from "./http";
import { readCachedData, writeCachedData } from "./persistentCache";
import { CURRENT_CHAMPIONS, type CurrentChampion } from "../data/currentChampions";
import {
  CHAMPIONSHIP_ENTRIES,
  TRACKER_SEASON,
  TRACKER_UPDATED,
  type ChampionshipEntry,
} from "../data/championshipTracker";
import {
  MAC_HALL_OF_FAME,
  MAC_HALL_OF_FAME_ESTABLISHED,
  MAC_HALL_OF_FAME_SOURCE_URL,
  MAC_HALL_OF_FAME_UPDATED,
  type HallOfFameMember,
} from "../data/macHallOfFame";

/**
 * Live copies of content that changes during the year: current champions,
 * championship tracker and Hall of Fame. The server holds the latest copy, so
 * a data update goes live without a new app build. The bundled copy is shown
 * first and stays as the fallback when the server cannot be reached.
 */

export interface CurrentChampionsPayload {
  updated?: string;
  champions: CurrentChampion[];
}

export interface ChampionshipTrackerPayload {
  season: string;
  updated: string;
  entries: ChampionshipEntry[];
}

export interface HallOfFamePayload {
  updated: string;
  established: number;
  sourceUrl: string;
  members: HallOfFameMember[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isCurrentChampion(value: unknown): value is CurrentChampion {
  return (
    isRecord(value) &&
    isText(value.sportId) &&
    isText(value.schoolId) &&
    isText(value.schoolName) &&
    isText(value.season) &&
    isText(value.title) &&
    isText(value.date) &&
    isText(value.sourceUrl)
  );
}

function isChampionshipEntry(value: unknown): value is ChampionshipEntry {
  if (!isRecord(value)) return false;
  if (!isText(value.season) || !isText(value.sport) || !isText(value.school)) return false;
  if (!isText(value.date) || !isText(value.sourceUrl)) return false;
  if (value.phase !== "Fall" && value.phase !== "Winter" && value.phase !== "Spring") return false;
  return (
    value.titleType === "regular_season" ||
    value.titleType === "tournament" ||
    value.titleType === "meet" ||
    value.titleType === "championship_game"
  );
}

function isHallOfFameMember(value: unknown): value is HallOfFameMember {
  return (
    isRecord(value) &&
    typeof value.id === "number" &&
    isText(value.name) &&
    typeof value.year === "number" &&
    isText(value.school) &&
    Array.isArray(value.sports) &&
    value.sports.every(isText) &&
    typeof value.summary === "string" &&
    isText(value.url)
  );
}

export function isCurrentChampionsPayload(value: unknown): value is CurrentChampionsPayload {
  return (
    isRecord(value) &&
    Array.isArray(value.champions) &&
    value.champions.length > 0 &&
    value.champions.every(isCurrentChampion)
  );
}

export function isChampionshipTrackerPayload(
  value: unknown,
): value is ChampionshipTrackerPayload {
  return (
    isRecord(value) &&
    isText(value.season) &&
    isText(value.updated) &&
    Array.isArray(value.entries) &&
    value.entries.length > 0 &&
    value.entries.every(isChampionshipEntry)
  );
}

export function isHallOfFamePayload(value: unknown): value is HallOfFamePayload {
  return (
    isRecord(value) &&
    isText(value.updated) &&
    typeof value.established === "number" &&
    isText(value.sourceUrl) &&
    Array.isArray(value.members) &&
    value.members.length > 0 &&
    value.members.every(isHallOfFameMember)
  );
}

const FALLBACK_CHAMPIONS: CurrentChampionsPayload = { champions: CURRENT_CHAMPIONS };
const FALLBACK_TRACKER: ChampionshipTrackerPayload = {
  season: TRACKER_SEASON,
  updated: TRACKER_UPDATED,
  entries: CHAMPIONSHIP_ENTRIES,
};
const FALLBACK_HALL_OF_FAME: HallOfFamePayload = {
  updated: MAC_HALL_OF_FAME_UPDATED,
  established: MAC_HALL_OF_FAME_ESTABLISHED,
  sourceUrl: MAC_HALL_OF_FAME_SOURCE_URL,
  members: MAC_HALL_OF_FAME,
};

function useLiveContent<T>(
  path: string,
  fallback: T,
  isValid: (value: unknown) => value is T,
): T {
  const [data, setData] = useState<T>(() => {
    const cached = readCachedData<unknown>(path);
    return cached && isValid(cached.data) ? cached.data : fallback;
  });

  useEffect(() => {
    let cancelled = false;
    const cached = readCachedData<unknown>(path);
    if (cached && isValid(cached.data)) setData(cached.data);

    fetchWithRetry(apiUrl(path), {
      method: "GET",
      cache: "no-store",
      reportStatus: false,
      timeoutMs: 8000,
      attempts: 2,
    })
      .then((response) => {
        if (!response.ok) throw new Error(`Content request failed: ${response.status}`);
        return response.json() as Promise<unknown>;
      })
      .then((payload) => {
        if (cancelled || !isValid(payload)) return;
        setData(payload);
        writeCachedData(path, payload);
      })
      .catch(() => {
        // Keep the bundled copy or the last good cached copy.
      });

    return () => {
      cancelled = true;
    };
    // The validators are stable top-level functions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  return data;
}

/** Current MAC champions for every sport with a decided title. */
export function useCurrentChampions(): CurrentChampion[] {
  return useLiveContent("/api/content/champions", FALLBACK_CHAMPIONS, isCurrentChampionsPayload)
    .champions;
}

/** This year's MAC team titles and the last update date. */
export function useChampionshipTracker(): ChampionshipTrackerPayload {
  return useLiveContent(
    "/api/content/championship-tracker",
    FALLBACK_TRACKER,
    isChampionshipTrackerPayload,
  );
}

/** MAC Hall of Fame inductees and the last update date. */
export function useHallOfFame(): HallOfFamePayload {
  return useLiveContent("/api/content/hall-of-fame", FALLBACK_HALL_OF_FAME, isHallOfFamePayload);
}
