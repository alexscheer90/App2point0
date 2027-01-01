/**
 * Independent FloWrestling provider adapter.
 *
 * FloWrestling has no authorized public API for this project and its robots
 * policy restricts general crawling. This adapter therefore never opens a
 * network connection. It records a restricted-status skip for monitoring and
 * exposes the permanent institution mapping plus official athletics-site
 * fallbacks, so the rest of the provider framework treats it uniformly
 * without collecting or redistributing FloWrestling data.
 */

import { isMacMemberForSport } from "../macSportMembership.mjs";
import { recordProviderSkip } from "../dataMonitoring.mjs";
import { INSTITUTIONS, getInstitution } from "./institutionRegistry.mjs";
import { providerMembershipDate, providerMetrics } from "./runtime.mjs";

export const FLOWRESTLING_DESCRIPTOR = Object.freeze({
  id: "flowrestling",
  name: "FloWrestling",
  owner: "FloSports / FloWrestling",
  sports: ["wrestling"],
  authorization: "restricted_not_authorized",
  access: "No authorized public API or data-access credentials. robots.txt restricts crawling.",
  ownership: "FloSports/FloWrestling owns the service and its compiled results.",
  redistribution: "Not authorized. Do not scrape, copy or redistribute FloWrestling data.",
  restrictions: "Do not bypass subscriptions, logins, robots rules or access controls. Do not send requests from this integration.",
  fallbackSources: ["sidearm", "mac"],
  capabilities: Object.freeze({
    autoDiscovery: false,
    historicalBackfill: "not available without authorized access",
    incremental: "not applicable (network disabled)",
    liveResults: false,
    liveNotes: "No authorized live data. Use official school schedules and published PDFs.",
  }),
  license: "No subscription or paid access is purchased or bypassed.",
});

export function createFlowrestlingProvider(ctx, deps = {}) {
  /** Relevant wrestling institutions with fallback official hosts, no external ids. */
  function identifiers() {
    const date = providerMembershipDate(ctx);
    return INSTITUTIONS.filter((institution) =>
      isMacMemberForSport(institution.id, "wrestling", date),
    ).map((institution) => ({
      schoolId: institution.id,
      name: institution.name,
      officialHost: institution.officialHost,
      fallback: {
        provider: "sidearm",
        host: institution.officialHost,
        note: "Official schedules and published PDFs remain the authorized fallback.",
      },
    }));
  }

  function fallbackFor(schoolId) {
    const institution = getInstitution(schoolId);
    if (!institution) return null;
    return {
      schoolId: institution.id,
      name: institution.name,
      provider: "sidearm",
      host: institution.officialHost,
      sportsUrl: `https://${institution.officialHost}/sports/wrestling`,
    };
  }

  /** Network is intentionally disabled; discovery returns an explicit blocked status. */
  async function discoverCompetitions() {
    return {
      ok: false,
      blocked: true,
      authorization: "restricted_not_authorized",
      reason: "FloWrestling access is not authorized; network requests are disabled.",
      competitions: [],
      identifiers: identifiers(),
    };
  }

  async function sync() {
    const metrics = providerMetrics(ctx);
    recordProviderSkip(
      metrics,
      "flowrestling",
      "wrestling",
      "restricted_not_authorized: no authorized API; network disabled; Sidearm/MAC fallback retained",
    );
    if (deps.recordCoverage) deps.recordCoverage({});
    console.log("   ! wrestling FloWrestling skipped (restricted_not_authorized; official school sources retained)");
    return {
      ok: false,
      skipped: true,
      restricted: true,
      authorization: "restricted_not_authorized",
      networkRequests: 0,
      identifiers: identifiers().length,
      fallback: "sidearm_and_mac",
      error: null,
    };
  }

  return {
    descriptor: FLOWRESTLING_DESCRIPTOR,
    identifiers,
    fallbackFor,
    discoverCompetitions,
    sync,
  };
}
