import type { Rivalry, School } from "@shared/schema";
import { MAC_FULL_MEMBER_IDS } from "@shared/conferenceMembership";
import { macSchools } from "../data/macSchools";
import { rivalryOpponentsById } from "../data/rivalryOpponents";

/**
 * The rivalry feature covers the 12 full MAC institutions plus Sacramento
 * State, which is a football-only MAC member. Other sport affiliates are not
 * rivalry-feature institutions.
 */
export const RIVALRY_FEATURE_SCHOOL_IDS = [...MAC_FULL_MEMBER_IDS, "sacramentostate"] as const;
const featureSchoolIds = new Set<string>(RIVALRY_FEATURE_SCHOOL_IDS);
const fullMemberIds = new Set<string>(MAC_FULL_MEMBER_IDS);
const staticMacById = new Map(macSchools.map((school) => [school.id, school]));

export function isFullMacMemberId(id: string): boolean {
  return fullMemberIds.has(id);
}

export function isRivalryFeatureSchoolId(id: string): boolean {
  return featureSchoolIds.has(id);
}

/** Resolve a rivalry team from the MAC directory or the external opponent directory. */
export function getRivalrySchool(id: string | undefined): School | undefined {
  if (!id) return undefined;
  return rivalryOpponentsById.get(id) ?? staticMacById.get(id);
}

/** Full members first, with the favorite school first, then Sacramento State. */
export function getRivalryFilterSchools(favoriteSchoolId?: string | null): School[] {
  const schools = RIVALRY_FEATURE_SCHOOL_IDS
    .map((id) => staticMacById.get(id))
    .filter((school): school is School => Boolean(school));
  if (!favoriteSchoolId) return schools;
  const index = schools.findIndex((school) => school.id === favoriteSchoolId);
  if (index <= 0) return schools;
  return [schools[index], ...schools.slice(0, index), ...schools.slice(index + 1)];
}

export function getRivalryScope(rivalry: Rivalry): "mac" | "non-conference" {
  if (rivalry.scope) return rivalry.scope;
  return fullMemberIds.has(rivalry.team1Id) && fullMemberIds.has(rivalry.team2Id)
    ? "mac"
    : "non-conference";
}

export function getRivalrySportId(rivalry: Rivalry): string {
  return rivalry.sportId ?? "football";
}

export function getRivalryRecordStatus(
  rivalry: Rivalry,
): "complete" | "partial" | "conflicting" | "unavailable" {
  if (rivalry.recordStatus) return rivalry.recordStatus;
  return rivalry.series ? "complete" : "unavailable";
}

export function isRivalrySupported(rivalry: Rivalry): boolean {
  const ids = [rivalry.team1Id, rivalry.team2Id, rivalry.team3Id].filter(Boolean) as string[];
  if (!ids.every((id) => Boolean(getRivalrySchool(id)))) return false;
  return ids.some((id) => featureSchoolIds.has(id));
}

/** The non-MAC side of a non-conference rivalry, when there is one. */
export function getRivalryExternalOpponent(rivalry: Rivalry) {
  for (const id of [rivalry.team1Id, rivalry.team2Id]) {
    if (rivalryOpponentsById.has(id)) return rivalryOpponentsById.get(id);
  }
  return undefined;
}

export const RIVALRY_SPORT_LABELS: Readonly<Record<string, string>> = {
  football: "Football",
};

export const RIVALRY_STATUS_LABELS: Readonly<Record<string, string>> = {
  active: "Active",
  intermittent: "Intermittent",
  dormant: "Dormant",
  historical: "Historical",
};

export const RIVALRY_CATEGORY_LABELS: Readonly<Record<string, string>> = {
  trophy: "Trophy rivalry",
  regional: "Regional rivalry",
  historical: "Historical rivalry",
  "former-conference": "Former-conference rivalry",
};

export const RIVALRY_RECORD_STATUS_LABELS: Readonly<Record<string, string>> = {
  complete: "All-time record verified",
  partial: "Partial archive only",
  conflicting: "Official records conflict",
  unavailable: "Record not verified",
};
