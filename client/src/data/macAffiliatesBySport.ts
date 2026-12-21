// Re-export the shared MAC membership rules so client code has one source.
export type { AffiliateMembership } from "@shared/conferenceMembership";
export {
  MAC_AFFILIATE_MEMBERSHIPS,
  getAffiliateSchoolIdsForSport,
  isAffiliateMembershipActive,
} from "@shared/conferenceMembership";
