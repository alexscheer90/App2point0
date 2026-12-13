// MAC affiliate memberships by sport.
//
// Source: the MAC Affiliate Members page and MAC press releases, checked
// December 2026. A membership starts on July 1 of the academic year unless a
// note says otherwise. A `from` date that is in the future keeps the school out
// of the MAC for that sport until the date passes, so a scheduled change lands
// at the turn of the calendar without a code change.
//
// This list does not discover new announcements. When the MAC announces a new
// affiliate, add one record here with its effective date.
export type AffiliateMembership = {
  schoolId: string;
  sportId: string;
  /** ISO date (YYYY-MM-DD). Membership is not active before this day. */
  from?: string;
  /** ISO date (YYYY-MM-DD). Membership is not active on or after this day. */
  until?: string;
};

export const MAC_AFFILIATE_MEMBERSHIPS: AffiliateMembership[] = [
  // Football: Sacramento State joined for the 2026 season.
  { schoolId: 'sacramentostate', sportId: 'football' },

  // Field hockey. Delaware joins for the 2027-28 academic year.
  { schoolId: 'appstate', sportId: 'fhockey' },
  { schoolId: 'bellarmine', sportId: 'fhockey' },
  { schoolId: 'jmu', sportId: 'fhockey' },
  { schoolId: 'longwood', sportId: 'fhockey' },
  { schoolId: 'delaware', sportId: 'fhockey', from: '2027-07-01' },

  // Wrestling.
  { schoolId: 'bloomsburg', sportId: 'wrestling' },
  { schoolId: 'clarion', sportId: 'wrestling' },
  { schoolId: 'edinboro', sportId: 'wrestling' },
  { schoolId: 'georgemason', sportId: 'wrestling' },
  { schoolId: 'lockhaven', sportId: 'wrestling' },
  { schoolId: 'rider', sportId: 'wrestling' },
  { schoolId: 'siuedwardsville', sportId: 'wrestling' },

  // Women's rowing. Sacramento State starts with the 2027 season.
  { schoolId: 'delaware', sportId: 'rowing' },
  { schoolId: 'highpoint', sportId: 'rowing' },
  { schoolId: 'temple', sportId: 'rowing' },
  { schoolId: 'sacramentostate', sportId: 'rowing', from: '2027-01-01' },

  // Women's lacrosse.
  { schoolId: 'detroitmercy', sportId: 'wlax' },
  { schoolId: 'robertmorris', sportId: 'wlax' },
  { schoolId: 'youngstownstate', sportId: 'wlax' },

  // Men's tennis. Drake and Omaha joined for 2026-27.
  { schoolId: 'drake', sportId: 'mten' },
  { schoolId: 'omaha', sportId: 'mten' },
  { schoolId: 'uic', sportId: 'mten' },
];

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
  return MAC_AFFILIATE_MEMBERSHIPS.filter(
    (membership) =>
      membership.sportId === sportId && isAffiliateMembershipActive(membership, date),
  ).map((membership) => membership.schoolId);
}
