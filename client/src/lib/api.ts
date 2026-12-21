import { apiRequest } from "./queryClient";
import {
  School,
  Sport,
  StandingsEntry,
  Rivalry,
  SchoolSound,
  LocalEats,
} from "@shared/schema";
import { macSchools } from "../data/macSchools";
import { macSports } from "../data/macSports";
import { macRivalries } from "../data/macRivalries";
import { macSchoolSounds } from "../data/macSchoolSounds";
import { macLocalEats } from "../data/macLocalEats";
import type { ScenarioDataResponse } from "@shared/scenarioApi";

// Static reference lists that ship with the app: schools, sports, rivalries,
// school songs and local places. Live scores, schedules, standings, news and
// highlights come from the server routes below.

export async function getSchools(): Promise<School[]> {
  return macSchools;
}

export async function getSchool(id: string): Promise<School | undefined> {
  return macSchools.find((school) => school.id === id);
}

export async function getSports(): Promise<Sport[]> {
  return macSports;
}

export async function getRivalries(): Promise<Rivalry[]> {
  return macRivalries;
}

export async function getRivalry(id: string): Promise<Rivalry | undefined> {
  return macRivalries.find((rivalry) => rivalry.id === id);
}

export async function getSchoolRivalries(schoolId: string): Promise<Rivalry[]> {
  return macRivalries.filter(
    (rivalry) => rivalry.team1Id === schoolId || rivalry.team2Id === schoolId,
  );
}

export async function getSchoolSounds(schoolId: string): Promise<SchoolSound[]> {
  if (!schoolId) return macSchoolSounds;
  return macSchoolSounds.filter((sound) => sound.schoolId === schoolId);
}

export async function getSchoolSound(id: string): Promise<SchoolSound | undefined> {
  return macSchoolSounds.find((sound) => sound.id === id);
}

export async function getSchoolSoundsByType(
  schoolId: string,
  type: "fight_song" | "alma_mater",
): Promise<SchoolSound[]> {
  if (!schoolId) return macSchoolSounds.filter((sound) => sound.type === type);
  return macSchoolSounds.filter((sound) => sound.schoolId === schoolId && sound.type === type);
}

export async function getLocalEats(schoolId: string): Promise<LocalEats[]> {
  if (!schoolId) return macLocalEats;
  return macLocalEats.filter((restaurant) => restaurant.schoolId === schoolId);
}

export async function getLocalEat(id: string): Promise<LocalEats | undefined> {
  return macLocalEats.find((restaurant) => restaurant.id === id);
}

// Standings API - one request for every sport, cached on the server
export async function getAllStandings(): Promise<Record<string, StandingsEntry[]>> {
  try {
    const response = await apiRequest("GET", "/api/sheets/standings");
    const result = await response.json();
    return result?.success && result.data ? result.data : {};
  } catch (error) {
    console.error("Error fetching standings:", error);
    return {};
  }
}

// #MSCnarios data: complete regular-season conference games for one sport.
export async function getScenarioData(sportId: string): Promise<ScenarioDataResponse> {
  const response = await apiRequest("GET", `/api/scenarios/${encodeURIComponent(sportId)}`);
  const result = await response.json();
  if (!result?.success) {
    throw new Error(result?.error || "Could not load conference game results");
  }
  return result as ScenarioDataResponse;
}

// Standings for one sport, from the same bulk response
export async function getStandings(sportId: string): Promise<StandingsEntry[]> {
  const allStandings = await getAllStandings();
  return allStandings[sportId] ?? [];
}

// Get all standings for a specific school
export async function getSchoolStandings(
  _schoolId: string,
): Promise<{ sportId: string; entries: StandingsEntry[] }[]> {
  const allStandings = await getAllStandings();
  const sports = ["football", "mbball", "baseball"];

  return sports
    .map((sport) => ({ sportId: sport, entries: allStandings[sport] ?? [] }))
    .filter((item) => item.entries.length > 0);
}
