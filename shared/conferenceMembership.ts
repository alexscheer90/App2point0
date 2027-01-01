// MAC membership rules shared by the app and server.
//
// Full membership is school-wide, but each MAC school only sponsors a subset of
// MAC sports. Affiliate members compete only in the sports listed below. A
// membership starts on July 1 of the academic year unless a `from` or `until`
// date says otherwise.

export type AffiliateMembership = {
  schoolId: string;
  sportId: string;
  /** ISO date (YYYY-MM-DD). Membership is not active before this day. */
  from?: string;
  /** ISO date (YYYY-MM-DD). Membership is not active on or after this day. */
  until?: string;
};

export type FormerMembership = {
  schoolId: string;
  sportIds: readonly string[];
  /** ISO date (YYYY-MM-DD). Membership ends on this day. */
  until: string;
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

/**
 * Effective date for full-member participation when a school joined after the
 * conference's founding. Membership checks pass the reference date, so future
 * seasons follow these dates without a code change.
 */
export const MAC_FULL_MEMBERSHIP_EFFECTIVE: Readonly<Record<string, { from: string }>> = {
  massachusetts: { from: "2025-07-01" },
};

const ALL_FULL = MAC_FULL_MEMBER_IDS;

/**
 * Which full members sponsor each current MAC sport (2026-27).
 *
 * Verified against the official MAC standings, championship fields and sport
 * sponsorship page. A full member is not automatically a member of every sport:
 * for example, Buffalo does not sponsor baseball and Akron does not sponsor
 * field hockey. Men's swimming & diving and men's soccer are not current MAC
 * sports and have no entries here.
 */
export const MAC_SPORT_FULL_MEMBER_IDS: Readonly<Record<string, readonly string[]>> = {
  baseball: [
    "akron",
    "ballstate",
    "bowlinggreen",
    "centralmichigan",
    "easternmichigan",
    "kentstate",
    "massachusetts",
    "miamioh",
    "ohio",
    "toledo",
    "westernmichigan",
  ],
  mbball: ALL_FULL,
  wbball: ALL_FULL,
  // Cross country and track & field are combined in the app. All 12 full
  // members sponsor at least the women's side; men's cross country has 10 and
  // men's track & field has 5-6.
  xc: ALL_FULL,
  fhockey: [
    "ballstate",
    "centralmichigan",
    "kentstate",
    "massachusetts",
    "miamioh",
    "ohio",
  ],
  football: ALL_FULL,
  mgolf: [
    "ballstate",
    "bowlinggreen",
    "centralmichigan",
    "easternmichigan",
    "kentstate",
    "miamioh",
    "ohio",
    "toledo",
  ],
  wgolf: [
    "akron",
    "ballstate",
    "bowlinggreen",
    "centralmichigan",
    "easternmichigan",
    "kentstate",
    "ohio",
    "toledo",
    "westernmichigan",
  ],
  gym: [
    "ballstate",
    "bowlinggreen",
    "centralmichigan",
    "easternmichigan",
    "kentstate",
    "westernmichigan",
  ],
  wlax: ["akron", "centralmichigan", "easternmichigan", "kentstate", "massachusetts"],
  rowing: ["easternmichigan", "massachusetts", "toledo"],
  wsoc: ALL_FULL,
  softball: [
    "akron",
    "ballstate",
    "bowlinggreen",
    "buffalo",
    "centralmichigan",
    "kentstate",
    "massachusetts",
    "miamioh",
    "ohio",
    "toledo",
    "westernmichigan",
  ],
  wswim: [
    "akron",
    "ballstate",
    "bowlinggreen",
    "buffalo",
    "easternmichigan",
    "massachusetts",
    "miamioh",
    "ohio",
    "toledo",
  ],
  mten: ["ballstate", "buffalo", "toledo", "westernmichigan"],
  wten: [
    "ballstate",
    "bowlinggreen",
    "buffalo",
    "easternmichigan",
    "massachusetts",
    "miamioh",
    "toledo",
    "westernmichigan",
  ],
  track: ALL_FULL,
  wvball: [
    "akron",
    "ballstate",
    "bowlinggreen",
    "buffalo",
    "centralmichigan",
    "easternmichigan",
    "kentstate",
    "miamioh",
    "ohio",
    "toledo",
    "westernmichigan",
  ],
  wrestling: ["buffalo", "centralmichigan", "kentstate", "ohio"],
};

/** Every sport the MAC currently sponsors, using the app's sport ids. */
export const MAC_SPONSORED_SPORT_IDS = Object.keys(MAC_SPORT_FULL_MEMBER_IDS) as string[];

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
 * Northern Illinois left the MAC on July 1, 2026. Its rows stay valid in the
 * 2026 spring standings pages (baseball, softball, men's and women's tennis)
 * that the MAC still publishes as the last completed season.
 */
export const MAC_FORMER_MEMBERSHIPS: FormerMembership[] = [
  {
    schoolId: "northernillinois",
    sportIds: ["baseball", "softball", "mten", "wten"],
    until: "2026-07-01",
  },
];

/**
 * Map the many sport id spellings used by feeds and links onto the app's
 * membership sport ids. "Soccer", "lacrosse", "swimming" and "volleyball" mean
 * the sports the MAC currently sponsors because the MAC does not sponsor the
 * men's versions of those sports in 2026-27.
 */
export function normalizeConferenceSportId(sportId: string): string {
  const raw = (sportId ?? "").trim().toLowerCase();
  const compact = raw.replace(/[^a-z]/g, "");
  if (!compact) return "";
  if (compact === "baseball") return "baseball";
  if (["mbball", "mensbasketball", "basketball"].includes(compact)) return "mbball";
  if (["wbball", "womensbasketball"].includes(compact)) return "wbball";
  if (["xc", "crosscountry", "menscrosscountry", "womenscrosscountry"].includes(compact)) return "xc";
  if (["fhockey", "fieldhockey", "womensfieldhockey", "hockey"].includes(compact)) return "fhockey";
  if (compact === "football") return "football";
  if (["mgolf", "mensgolf"].includes(compact)) return "mgolf";
  if (["wgolf", "womensgolf"].includes(compact)) return "wgolf";
  if (["gym", "gymnastics", "womensgymnastics"].includes(compact)) return "gym";
  if (["wlax", "womenslacrosse", "lacrosse"].includes(compact)) return "wlax";
  if (["wsoc", "wsoccer", "womenssoccer", "soccer"].includes(compact)) return "wsoc";
  if (compact === "softball") return "softball";
  if (["wswim", "womensswimming", "womensswimminganddiving", "swimming", "swimminganddiving"].includes(compact)) {
    return "wswim";
  }
  if (["mswim", "mensswimming", "mensswimminganddiving"].includes(compact)) return "mswim";
  if (["mten", "mtennis", "mentennis"].includes(compact)) return "mten";
  if (["wten", "wtennis", "womentennis", "womenstennis"].includes(compact)) return "wten";
  if (["track", "trackandfield", "indoortrack", "outdoortrack", "mensindoortrack", "womensindoortrack", "mensoutdoortrack", "womensoutdoortrack"].includes(compact)) {
    return "track";
  }
  if (["wvball", "volleyball", "womensvolleyball"].includes(compact)) return "wvball";
  if (compact === "wrestling") return "wrestling";
  if (["rowing", "womensrowing", "wrow", "crew"].includes(compact)) return "rowing";
  if (["msoc", "msoccer", "menssoccer"].includes(compact)) return "msoc";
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

function isFormerMembershipActive(
  membership: FormerMembership,
  sportId: string,
  date: Date = new Date(),
): boolean {
  const today = date.toISOString().slice(0, 10);
  return today < membership.until && membership.sportIds.includes(sportId);
}

/** Full members that sponsor a sport on the given date. */
export function getFullSchoolIdsForSport(sportId: string): string[] {
  const normalized = normalizeConferenceSportId(sportId);
  return [...(MAC_SPORT_FULL_MEMBER_IDS[normalized] ?? [])];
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

/** Every school that is a MAC member in a sport, including active affiliates. */
export function getMacSchoolIdsForSport(sportId: string, date: Date = new Date()): string[] {
  const normalized = normalizeConferenceSportId(sportId);
  const former = MAC_FORMER_MEMBERSHIPS.filter(
    (membership) =>
      membership.sportIds.includes(normalized) && isFormerMembershipActive(membership, normalized, date),
  ).map((membership) => membership.schoolId);
  return Array.from(
    new Set([
      ...getFullSchoolIdsForSport(normalized),
      ...getAffiliateSchoolIdsForSport(normalized, date),
      ...former,
    ]),
  );
}

/**
 * The date used to check membership for an official MAC standings table. A
 * spring sport's single-year title (for example "2026 Baseball Standings") is
 * the season that ended in June of that year, so a school that was a member
 * then stays in that historical table. Other titles use the supplied date.
 */
export function standingsMembershipDate(
  sportId: string,
  season?: string | null,
  fallback: Date = new Date(),
): Date {
  const sport = normalizeConferenceSportId(sportId);
  const label = (season ?? "").trim();
  const range = /^(20\d{2})-(\d{2}|\d{4})$/.exec(label);
  if (range) {
    const startYear = Number(range[1]);
    const endYear =
      range[2].length === 2 ? Math.floor(startYear / 100) * 100 + Number(range[2]) : Number(range[2]);
    return new Date(`${endYear}-01-15T12:00:00.000Z`);
  }
  if (/^20\d{2}$/.test(label) && ["baseball", "softball", "mten", "wten"].includes(sport)) {
    return new Date(`${label}-06-01T12:00:00.000Z`);
  }
  return fallback;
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
  const full = MAC_SPORT_FULL_MEMBER_IDS[sport];
  if (full) {
    if (full.includes(id)) {
      const effective = MAC_FULL_MEMBERSHIP_EFFECTIVE[id];
      if (!effective || date.toISOString().slice(0, 10) >= effective.from) return true;
    }
    if (getAffiliateSchoolIdsForSport(sport, date).includes(id)) return true;
  }
  return MAC_FORMER_MEMBERSHIPS.some(
    (membership) =>
      membership.schoolId === id &&
      isFormerMembershipActive(membership, sport, date),
  );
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
