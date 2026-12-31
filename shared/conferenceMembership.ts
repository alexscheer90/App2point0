// MAC membership rules shared by the app and server.
//
// Full members compete in every MAC sport. Affiliate members compete only in
// the sports listed below. A membership starts on July 1 of the academic year
// unless a `from` or `until` date says otherwise.

export type AffiliateMembership = {
  schoolId: string;
  sportId: string;
  /** ISO date (YYYY-MM-DD). Membership is not active before this day. */
  from?: string;
  /** ISO date (YYYY-MM-DD). Membership is not active on or after this day. */
  until?: string;
};

export const MAC_FULL_MEMBER_IDS = [
  "akron",
  "ballstate",
  "bowlinggreen",
  "buffalo",
  "centralmichigan",
  "easternmichigan",
  "kentstate",
  "massachusetts",
  "miamioh",
  "ohio",
  "toledo",
  "westernmichigan",
] as const;

const FULL_MEMBERS = new Set<string>(MAC_FULL_MEMBER_IDS);

export const MAC_AFFILIATE_MEMBERSHIPS: AffiliateMembership[] = [
  // Football: Sacramento State joined for the 2026 season.
  { schoolId: "sacramentostate", sportId: "football" },

  // Field hockey. Delaware joins for the 2027-28 academic year.
  { schoolId: "appstate", sportId: "fhockey" },
  { schoolId: "bellarmine", sportId: "fhockey" },
  { schoolId: "jmu", sportId: "fhockey" },
  { schoolId: "longwood", sportId: "fhockey" },
  { schoolId: "delaware", sportId: "fhockey", from: "2027-07-01" },

  // Wrestling.
  { schoolId: "bloomsburg", sportId: "wrestling" },
  { schoolId: "clarion", sportId: "wrestling" },
  { schoolId: "edinboro", sportId: "wrestling" },
  { schoolId: "georgemason", sportId: "wrestling" },
  { schoolId: "lockhaven", sportId: "wrestling" },
  { schoolId: "rider", sportId: "wrestling" },
  { schoolId: "siuedwardsville", sportId: "wrestling" },

  // Women's rowing. Sacramento State joins for the 2027-28 season.
  { schoolId: "delaware", sportId: "rowing" },
  { schoolId: "highpoint", sportId: "rowing" },
  { schoolId: "temple", sportId: "rowing" },
  { schoolId: "sacramentostate", sportId: "rowing", from: "2027-07-01" },

  // Women's lacrosse.
  { schoolId: "detroitmercy", sportId: "wlax" },
  { schoolId: "robertmorris", sportId: "wlax" },
  { schoolId: "youngstownstate", sportId: "wlax" },

  // Men's tennis. Drake and Omaha joined for 2026-27.
  { schoolId: "drake", sportId: "mten" },
  { schoolId: "omaha", sportId: "mten" },
  { schoolId: "uic", sportId: "mten" },
];

/**
 * Map the many sport id spellings used by feeds and links onto the app's
 * membership sport ids. "Soccer" and "lacrosse" mean the women's sports here
 * because those are the sports the MAC sponsors.
 */
export function normalizeConferenceSportId(sportId: string): string {
  const raw = (sportId ?? "").trim().toLowerCase();
  const compact = raw.replace(/[^a-z]/g, "");
  if (!compact) return "";
  if (["fhockey", "fieldhockey", "womensfieldhockey", "hockey"].includes(compact)) return "fhockey";
  if (["wsoc", "wsoccer", "womenssoccer", "soccer"].includes(compact)) return "wsoc";
  if (["wlax", "womenslacrosse", "lacrosse"].includes(compact)) return "wlax";
  if (["mten", "mtennis", "mentennis"].includes(compact)) return "mten";
  if (["wten", "wtennis", "womentennis", "womenstennis"].includes(compact)) return "wten";
  if (compact === "wrestling") return "wrestling";
  if (["rowing", "womensrowing"].includes(compact)) return "rowing";
  return raw;
}

export function isAffiliateMembershipActive(
  membership: AffiliateMembership,
  date: Date = new Date(),
): boolean {
  // Compare calendar days in UTC so the switch does not depend on the device
  // time zone.
  const today = date.toISOString().slice(0, 10);
  if (membership.from && today < membership.from) return false;
  if (membership.until && today >= membership.until) return false;
  return true;
}

export function getAffiliateSchoolIdsForSport(
  sportId: string,
  date: Date = new Date(),
): string[] {
  const normalized = normalizeConferenceSportId(sportId);
  return MAC_AFFILIATE_MEMBERSHIPS.filter(
    (membership) =>
      membership.sportId === normalized && isAffiliateMembershipActive(membership, date),
  ).map((membership) => membership.schoolId);
}

/** True when a school is a full MAC member or an active affiliate in this sport. */
export function isMacMemberForSport(
  schoolId: string | null | undefined,
  sportId: string | null | undefined,
  date: Date = new Date(),
): boolean {
  const id = (schoolId ?? "").trim().toLowerCase();
  const sport = normalizeConferenceSportId(sportId ?? "");
  if (!id || !sport) return false;
  if (FULL_MEMBERS.has(id)) return true;
  return getAffiliateSchoolIdsForSport(sport, date).includes(id);
}

export interface ConferenceMatchupLike {
  homeTeamId?: string | null;
  awayTeamId?: string | null;
  sportId?: string | null;
}

/**
 * True when both teams are MAC members in the game's sport. Membership does not
 * depend on what the reader follows, and affiliates count only in their sports.
 */
export function isConferenceMatchup(
  game: ConferenceMatchupLike,
  sportId?: string | null,
  date: Date = new Date(),
): boolean {
  const sport = normalizeConferenceSportId(sportId || game.sportId || "");
  const home = (game.homeTeamId ?? "").trim().toLowerCase();
  const away = (game.awayTeamId ?? "").trim().toLowerCase();
  if (!sport || !home || !away || home === away) return false;
  return isMacMemberForSport(home, sport, date) && isMacMemberForSport(away, sport, date);
}
