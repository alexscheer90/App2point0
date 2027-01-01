/**
 * JavaScript mirror of shared/conferenceMembership.ts for the Node data
 * scripts. scripts/verify-sports-data.ts checks that both lists stay identical.
 *
 * Full members only sponsor some MAC sports. Affiliate members compete only in
 * the sports listed below.
 */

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
];

const ALL = MAC_FULL_MEMBER_IDS;

/**
 * Effective date for full-member participation when a school joined after the
 * conference's founding. Applied automatically when a reference date is passed
 * to isMacMemberForSport, so future seasons need no code change.
 */
export const MAC_FULL_MEMBERSHIP_EFFECTIVE = {
  massachusetts: { from: "2025-07-01" },
};

export const MAC_SPORT_FULL_MEMBER_IDS = {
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
  mbball: ALL,
  wbball: ALL,
  xc: ALL,
  fhockey: ["ballstate", "centralmichigan", "kentstate", "massachusetts", "miamioh", "ohio"],
  football: ALL,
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
  gym: ["ballstate", "bowlinggreen", "centralmichigan", "easternmichigan", "kentstate", "westernmichigan"],
  wlax: ["akron", "centralmichigan", "easternmichigan", "kentstate", "massachusetts"],
  rowing: ["easternmichigan", "massachusetts", "toledo"],
  wsoc: ALL,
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
  track: ALL,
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

export const MAC_AFFILIATE_MEMBERSHIPS = [
  { schoolId: "sacramentostate", sportId: "football" },
  { schoolId: "appstate", sportId: "fhockey" },
  { schoolId: "bellarmine", sportId: "fhockey" },
  { schoolId: "jmu", sportId: "fhockey" },
  { schoolId: "longwood", sportId: "fhockey" },
  { schoolId: "delaware", sportId: "fhockey", from: "2027-07-01" },
  { schoolId: "bloomsburg", sportId: "wrestling" },
  { schoolId: "clarion", sportId: "wrestling" },
  { schoolId: "edinboro", sportId: "wrestling" },
  { schoolId: "georgemason", sportId: "wrestling" },
  { schoolId: "lockhaven", sportId: "wrestling" },
  { schoolId: "rider", sportId: "wrestling" },
  { schoolId: "siuedwardsville", sportId: "wrestling" },
  { schoolId: "delaware", sportId: "rowing" },
  { schoolId: "highpoint", sportId: "rowing" },
  { schoolId: "temple", sportId: "rowing" },
  { schoolId: "sacramentostate", sportId: "rowing", from: "2027-07-01" },
  { schoolId: "detroitmercy", sportId: "wlax" },
  { schoolId: "robertmorris", sportId: "wlax" },
  { schoolId: "youngstownstate", sportId: "wlax" },
  { schoolId: "drake", sportId: "mten" },
  { schoolId: "omaha", sportId: "mten" },
  { schoolId: "uic", sportId: "mten" },
];

export const MAC_FORMER_MEMBERSHIPS = [
  {
    schoolId: "northernillinois",
    sportIds: ["baseball", "softball", "mten", "wten"],
    until: "2026-07-01",
  },
];

function activeDate(membership, date) {
  const today = date.toISOString().slice(0, 10);
  if (membership.from && today < membership.from) return false;
  if (membership.until && today >= membership.until) return false;
  return true;
}

export function isMacMemberForSport(schoolId, sportId, date = new Date()) {
  const id = String(schoolId ?? "").trim().toLowerCase();
  const sport = String(sportId ?? "").trim().toLowerCase();
  if (!id || !sport) return false;
  const full = MAC_SPORT_FULL_MEMBER_IDS[sport];
  if (full?.includes(id)) {
    const effective = MAC_FULL_MEMBERSHIP_EFFECTIVE[id];
    if (!effective || activeDate(effective, date)) return true;
  }
  if (
    MAC_AFFILIATE_MEMBERSHIPS.some(
      (membership) =>
        membership.schoolId === id &&
        membership.sportId === sport &&
        activeDate(membership, date),
    )
  ) {
    return true;
  }
  return MAC_FORMER_MEMBERSHIPS.some(
    (membership) =>
      membership.schoolId === id &&
      membership.sportIds.includes(sport) &&
      date.toISOString().slice(0, 10) < membership.until,
  );
}
