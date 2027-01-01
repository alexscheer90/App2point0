/**
 * Internal data-refresh monitoring.
 *
 * The refresh scripts write a small JSON status file; the owner-only operations
 * endpoint reads it. Nothing here is sent to the mobile app or shown in user
 * screens. Diagnostics deliberately omit local paths, secrets and raw provider
 * error bodies.
 *
 * Metrics track:
 *   - last successful refresh by sport and provider
 *   - records added and updated
 *   - failed imports and rate-limit incidents
 *   - duplicate or conflicting results
 *   - unexpected coverage decreases
 *   - source and redistribution authorization status
 */

import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  MAC_AFFILIATE_MEMBERSHIPS,
  MAC_FORMER_MEMBERSHIPS,
  MAC_SPORT_FULL_MEMBER_IDS,
  isMacMemberForSport,
} from "./macSportMembership.mjs";

export const MONITORING_STATE_PATH = path.resolve(
  process.env.DATA_REFRESH_STATUS_PATH ||
    path.join(import.meta.dirname, "..", "..", "server", "data", "dataRefreshStatus.json"),
);

/**
 * Authorization and redistribution status for every data provider.
 * These values describe what the project may use. Restricted providers are
 * never scraped or bypassed.
 */
export const PROVIDER_AUTHORIZATION = {
  roadtonationals: {
    name: "Road to Nationals",
    access: "public JSON endpoints used by the public score pages",
    authorization: "public_pages",
    redistribution: "Public meet scores; cite Road to Nationals.",
    restrictions: "robots.txt requests crawl-delay 30; keep requests sparse.",
  },
  swimcloud: {
    name: "SwimCloud",
    access: "public JSON API used by SwimCloud top-times pages",
    authorization: "public_api",
    ownership: "SwimCloud compiles published meet times; meet hosts and schools publish the underlying results.",
    redistribution: "Public top times may be cited with attribution to SwimCloud. Do not bulk redistribute or resell.",
    restrictions: "Rate limited (HTTP 429); respect Retry-After, use exponential backoff, central cache and incremental refresh; do not bypass Cloudflare or access controls.",
  },
  tfrrs: {
    name: "TFRRS",
    access: "public team, meet and performance-list pages",
    authorization: "public_pages",
    ownership: "Meet hosts publish results; TFRRS compiles and publishes the pages.",
    redistribution: "Public results may be cited with attribution to TFRRS. Do not bulk redistribute or resell pages.",
    restrictions: "Use browser headers, sparse incremental requests and the central cache; do not bypass bot protection or subscriptions.",
  },
  golfstat: {
    name: "Golfstat",
    access: "public tournament leaderboards",
    authorization: "public_pages",
    redistribution: "Public leaderboards; cite Golfstat.",
    restrictions: "Only events linked from official school schedules are requested.",
  },
  clippd: {
    name: "Scoreboard by Clippd",
    access: "public tournament leaderboards (scoreboard.clippd.com)",
    authorization: "public_pages",
    redistribution: "Public NCAA tournament results; cite Scoreboard by Clippd.",
    restrictions: "Do not scrape authenticated Coach Portal or Partner API without credentials.",
  },
  sidearm: {
    name: "School athletics sites (Sidearm)",
    access: "official institutional roster, schedule and cumulative stats pages",
    authorization: "school_published",
    redistribution: "Published by each member institution.",
    restrictions: "Respect school site availability; keep requests spaced.",
  },
  ncaa: {
    name: "ncaa.com data API (ncaa-api.henrygd.me)",
    access: "public API",
    authorization: "public_api",
    redistribution: "Public NCAA statistics; cite ncaa.com.",
    restrictions: "Keep requests spaced.",
  },
  mac: {
    name: "getsomemaction.com",
    access: "official conference standings pages",
    authorization: "conference_published",
    redistribution: "Published by the Mid-American Conference.",
    restrictions: "Keep requests spaced.",
  },
  flowrestling: {
    name: "FloWrestling",
    access: "no authorized API credentials; robots.txt restricts general crawling",
    authorization: "restricted_not_authorized",
    ownership: "FloSports/FloWrestling owns the service and its compiled results.",
    redistribution: "Not authorized. Do not scrape, copy or redistribute FloWrestling data.",
    restrictions: "Do not bypass subscriptions, logins or access controls. Use official school schedules and published PDF statistics instead.",
  },
  trackwrestling: {
    name: "Trackwrestling",
    access: "no public API; direct automated requests return HTTP 406",
    authorization: "restricted_not_authorized",
    redistribution: "Not authorized in this round.",
    restrictions: "Do not bypass access controls; Trackwrestling directs users to FloWrestling. Use official school sources instead.",
  },
};

/** Categories expected for each sport; used to spot missing stat families. */
export const EXPECTED_STAT_CATEGORIES = {
  football: ["passing", "rushing", "receiving"],
  mbball: ["points", "rebounds", "assists", "fieldGoals"],
  wbball: ["points", "rebounds", "assists", "fieldGoals"],
  baseball: ["hitting", "pitching", "fielding"],
  softball: ["hitting", "pitching", "fielding"],
  wswim: ["swim"],
  gym: ["gym"],
  wrestling: ["wrestling"],
  track: ["track"],
  xc: ["xc"],
  mgolf: ["golf"],
  wgolf: ["golf"],
  mten: ["singles", "doubles"],
  wten: ["singles", "doubles"],
  rowing: [],
  wsoc: [],
  wvball: [],
  fhockey: [],
  wlax: [],
};

export function emptyMonitoringState() {
  return {
    version: 1,
    updatedAt: null,
    lastRun: null,
    providers: {},
    sports: {},
    coverage: null,
    cache: null,
    alerts: {
      coverageDrops: [],
      missingInstitutions: [],
      missingCategories: [],
      duplicateConflicts: [],
    },
    sourceAuthorization: PROVIDER_AUTHORIZATION,
  };
}

export async function loadMonitoringState(statePath = MONITORING_STATE_PATH) {
  try {
    const raw = await readFile(statePath, "utf8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return emptyMonitoringState();
    return {
      ...emptyMonitoringState(),
      ...parsed,
      alerts: { ...emptyMonitoringState().alerts, ...(parsed.alerts || {}) },
      sourceAuthorization: PROVIDER_AUTHORIZATION,
    };
  } catch {
    return emptyMonitoringState();
  }
}

export async function saveMonitoringState(state, statePath = MONITORING_STATE_PATH) {
  await mkdir(path.dirname(statePath), { recursive: true });
  const temp = `${statePath}.${process.pid}.tmp`;
  await writeFile(temp, `${JSON.stringify(state, null, 2)}\n`);
  await rename(temp, statePath);
}

/** Create a collector passed through importer contexts. */
export function createRunMetrics(referenceDate = new Date().toISOString()) {
  return {
    startedAt: referenceDate,
    finishedAt: null,
    providers: {},
    sports: {},
    conflicts: [],
    cache: { hits: 0, misses: 0, notModified: 0, staleFallbacks: 0, writes: 0, networkRequests: 0 },
  };
}

function metricsEntry(container, key, initial) {
  if (!container[key]) container[key] = { ...initial };
  return container[key];
}

/** Record one provider/sport refresh outcome. */
export function recordProviderOutcome(
  metrics,
  provider,
  sportId,
  {
    ok = true,
    error = null,
    rateLimited = false,
    recordsAdded = 0,
    recordsUpdated = 0,
    requests = 0,
    conflicts = 0,
    duplicate = false,
  } = {},
) {
  if (!metrics) return;
  const now = new Date().toISOString();
  const p = metricsEntry(metrics.providers, provider, {
    provider,
    sportId,
    requests: 0,
    failures: 0,
    rateLimitIncidents: 0,
    recordsAdded: 0,
    recordsUpdated: 0,
    conflicts: 0,
    lastAttemptAt: now,
    lastSuccessAt: null,
    lastFailureAt: null,
    lastError: null,
    ok: true,
  });
  p.sportId = sportId;
  p.lastAttemptAt = now;
  p.requests += requests;
  p.recordsAdded += recordsAdded;
  p.recordsUpdated += recordsUpdated;
  p.conflicts += conflicts;
  if (rateLimited) {
    p.rateLimitIncidents += 1;
    p.failures += 1;
    p.lastError = "rate_limited";
  }
  if (error) {
    p.failures += 0;
  }
  if (ok) {
    p.ok = true;
    p.lastSuccessAt = now;
  } else {
    p.ok = false;
    if (!rateLimited) p.failures += 1;
    p.lastFailureAt = now;
    p.lastError = error ? String(error).slice(0, 160) : "provider_failed";
  }
  if (duplicate) {
    metrics.conflicts.push({ provider, sportId, type: "duplicate", at: now });
  }
  if (conflicts > 0) {
    p.conflicts += 0;
  }
  const s = metricsEntry(metrics.sports, sportId, {
    sportId,
    provider,
    requests: 0,
    failures: 0,
    rateLimitIncidents: 0,
    recordsAdded: 0,
    recordsUpdated: 0,
    conflicts: 0,
    lastAttemptAt: now,
    lastSuccessAt: null,
    lastFailureAt: null,
    lastError: null,
    ok: true,
  });
  s.provider = provider;
  s.lastAttemptAt = now;
  s.requests += requests;
  s.recordsAdded += recordsAdded;
  s.recordsUpdated += recordsUpdated;
  s.conflicts += conflicts;
  if (rateLimited) {
    s.rateLimitIncidents += 1;
    s.failures += 1;
    s.lastError = "rate_limited";
  }
  if (ok) {
    s.ok = true;
    s.lastSuccessAt = now;
  } else {
    s.ok = false;
    if (!rateLimited) s.failures += 1;
    s.lastFailureAt = now;
    s.lastError = error ? String(error).slice(0, 160) : "provider_failed";
  }
}

/** Record a provider that is intentionally skipped because access is not authorized. */
export function recordProviderSkip(metrics, provider, sportId, reason = "restricted_not_authorized") {
  if (!metrics) return;
  const now = new Date().toISOString();
  const p = metricsEntry(metrics.providers, provider, {
    provider,
    sportId,
    requests: 0,
    failures: 0,
    rateLimitIncidents: 0,
    recordsAdded: 0,
    recordsUpdated: 0,
    conflicts: 0,
    lastAttemptAt: now,
    lastSuccessAt: null,
    lastFailureAt: null,
    lastError: reason,
    ok: false,
    skipped: true,
  });
  p.sportId = sportId;
  p.lastAttemptAt = now;
  p.lastError = reason;
  p.skipped = true;
  p.ok = false;
}

/** Compare two coverage snapshots and list unexpected decreases. */
export function compareCoverage(previous, current) {
  const drops = [];
  if (!previous || !current) return drops;
  const pTotals = previous.totals || {};
  const cTotals = current.totals || {};
  const check = (label, before, after, thresholdRatio, thresholdFloor) => {
    if (!Number.isFinite(before) || !Number.isFinite(after) || before <= 0) return;
    const floor = Math.max(thresholdFloor, Math.ceil(before * thresholdRatio));
    if (after < before - floor) {
      drops.push({ scope: label, previous: before, current: after, decrease: before - after });
    }
  };
  check("total.currentWithStats", pTotals.playersWithCurrentStats, cTotals.playersWithCurrentStats, 0.01, 2);
  check("total.anyWithStats", pTotals.playersWithAnyStats, cTotals.playersWithAnyStats, 0.01, 2);
  const pBySport = new Map((previous.bySport || []).map((s) => [s.sportId, s]));
  for (const sport of current.bySport || []) {
    const before = pBySport.get(sport.sportId);
    if (!before) continue;
    check(`sport.${sport.sportId}.currentWithStats`, before.currentWithStats, sport.currentWithStats, 0.03, 2);
    check(`sport.${sport.sportId}.anyWithStats`, before.anyWithStats, sport.anyWithStats, 0.03, 2);
  }
  return drops;
}

/** Expected members for a sport on a given date, including dated affiliates. */
export function expectedMembersForSport(sportId, date = new Date()) {
  const schools = new Set(MAC_SPORT_FULL_MEMBER_IDS[sportId] || []);
  for (const membership of MAC_AFFILIATE_MEMBERSHIPS) {
    if (membership.sportId === sportId && isMacMemberForSport(membership.schoolId, sportId, date)) {
      schools.add(membership.schoolId);
    }
  }
  for (const former of MAC_FORMER_MEMBERSHIPS) {
    if (former.sportIds.includes(sportId) && isMacMemberForSport(former.schoolId, sportId, date)) {
      schools.add(former.schoolId);
    }
  }
  return [...schools].sort();
}

export function findMissingInstitutions(coverage, date = new Date()) {
  const missing = [];
  if (!coverage) return missing;
  const bySportSchool = new Map(
    (coverage.bySchoolSport || []).map((row) => [`${row.sportId}\u0001${row.schoolId}`, row]),
  );
  for (const sportId of Object.keys(MAC_SPORT_FULL_MEMBER_IDS)) {
    for (const schoolId of expectedMembersForSport(sportId, date)) {
      const row = bySportSchool.get(`${sportId}\u0001${schoolId}`);
      if (!row || row.players === 0) {
        missing.push({ sportId, schoolId, reason: "no roster rows" });
      } else if (row.anyWithStats === 0 && sportId !== "rowing") {
        missing.push({ sportId, schoolId, reason: "no individual statistics" });
      }
    }
  }
  return missing;
}

export function findMissingCategories(statKeysBySport) {
  const missing = [];
  for (const [sportId, expected] of Object.entries(EXPECTED_STAT_CATEGORIES)) {
    if (!expected || expected.length === 0) continue;
    const keys = (statKeysBySport?.[sportId] || []).map((key) => String(key).toLowerCase());
    if (keys.length === 0) {
      if (statKeysBySport && Object.prototype.hasOwnProperty.call(statKeysBySport, sportId)) {
        missing.push({ sportId, category: "*", reason: "no individual statistics" });
      }
      continue;
    }
    for (const category of expected) {
      const needle = category.toLowerCase();
      if (!keys.some((key) => key.startsWith(needle))) {
        missing.push({ sportId, category, reason: "no stats in category" });
      }
    }
  }
  return missing;
}

/** Merge one run's metrics, coverage and alerts into the persistent state. */
export function applyRunToState(
  state,
  {
    runAt = new Date().toISOString(),
    referenceDate = runAt.slice(0, 10),
    metrics = null,
    coverage = null,
    statKeysBySport = null,
    workflow = "scheduled",
    dueSports = [],
    ok = true,
    error = null,
    conflicts = [],
  } = {},
) {
  const next = { ...state };
  next.updatedAt = runAt;
  next.providers = { ...(state.providers || {}) };
  next.sports = { ...(state.sports || {}) };

  for (const [providerId, entry] of Object.entries(metrics?.providers || {})) {
    const prev = next.providers[providerId] || {};
    const skipped = Boolean(entry.skipped);
    next.providers[providerId] = {
      ...prev,
      provider: providerId,
      name: PROVIDER_AUTHORIZATION[providerId]?.name || providerId,
      authorization: PROVIDER_AUTHORIZATION[providerId]?.authorization || "unknown",
      sportId: entry.sportId || prev.sportId || null,
      lastAttemptAt: entry.lastAttemptAt || prev.lastAttemptAt || null,
      lastSuccessAt: skipped ? prev.lastSuccessAt || null : entry.ok ? entry.lastSuccessAt || runAt : prev.lastSuccessAt || null,
      lastFailureAt: skipped ? prev.lastFailureAt || null : entry.ok ? prev.lastFailureAt || null : entry.lastFailureAt || runAt,
      lastError: skipped ? entry.lastError || "restricted_not_authorized" : entry.ok ? null : entry.lastError || "provider_failed",
      lastStatus: skipped ? "restricted" : entry.ok ? "ok" : "failed",
      skipped,
      requests: (prev.requests || 0) + (entry.requests || 0),
      failures: (prev.failures || 0) + (entry.failures || 0),
      rateLimitIncidents: (prev.rateLimitIncidents || 0) + (entry.rateLimitIncidents || 0),
      recordsAdded: (prev.recordsAdded || 0) + (entry.recordsAdded || 0),
      recordsUpdated: (prev.recordsUpdated || 0) + (entry.recordsUpdated || 0),
      conflicts: (prev.conflicts || 0) + (entry.conflicts || 0),
    };
  }

  for (const [sportId, entry] of Object.entries(metrics?.sports || {})) {
    const prev = next.sports[sportId] || {};
    next.sports[sportId] = {
      ...prev,
      sportId,
      provider: entry.provider || prev.provider || null,
      lastAttemptAt: entry.lastAttemptAt || prev.lastAttemptAt || null,
      lastSuccessAt: entry.ok ? entry.lastSuccessAt || runAt : prev.lastSuccessAt || null,
      lastFailureAt: entry.ok ? prev.lastFailureAt || null : entry.lastFailureAt || runAt,
      lastError: entry.ok ? null : entry.lastError || "provider_failed",
      lastStatus: entry.ok ? "ok" : "failed",
      requests: (prev.requests || 0) + (entry.requests || 0),
      failures: (prev.failures || 0) + (entry.failures || 0),
      rateLimitIncidents: (prev.rateLimitIncidents || 0) + (entry.rateLimitIncidents || 0),
      recordsAdded: (prev.recordsAdded || 0) + (entry.recordsAdded || 0),
      recordsUpdated: (prev.recordsUpdated || 0) + (entry.recordsUpdated || 0),
      conflicts: (prev.conflicts || 0) + (entry.conflicts || 0),
    };
  }

  // A successful scheduled run with due sports but no metrics still needs
  // timestamps for those sports/providers so cadence advances.
  if (ok) {
    for (const sportId of dueSports) {
      const prev = next.sports[sportId] || { sportId };
      next.sports[sportId] = {
        ...prev,
        lastAttemptAt: runAt,
        lastSuccessAt: runAt,
        lastStatus: "ok",
        lastError: null,
      };
    }
  }

  const coverageDrops = compareCoverage(state.coverage, coverage);
  if (coverage) {
    next.coverage = {
      generatedAt: coverage.generatedAt || runAt,
      updatedAt: coverage.updatedAt || null,
      totals: coverage.totals,
      bySport: (coverage.bySport || []).map((s) => ({
        sportId: s.sportId,
        players: s.players,
        currentWithStats: s.currentWithStats,
        anyWithStats: s.anyWithStats,
      })),
      bySchool: (coverage.bySchool || []).map((s) => ({
        schoolId: s.schoolId,
        players: s.players,
        currentWithStats: s.currentWithStats,
        anyWithStats: s.anyWithStats,
      })),
      bySchoolSport: (coverage.bySchoolSport || []).map((s) => ({
        schoolId: s.schoolId,
        sportId: s.sportId,
        players: s.players,
        currentWithStats: s.currentWithStats,
        anyWithStats: s.anyWithStats,
      })),
    };
  }
  const date = new Date(`${String(referenceDate).slice(0, 10)}T12:00:00Z`);
  next.alerts = {
    coverageDrops,
    missingInstitutions: findMissingInstitutions(coverage || state.coverage, date),
    missingCategories: findMissingCategories(statKeysBySport),
    duplicateConflicts: [
      ...(state.alerts?.duplicateConflicts || []).slice(-49),
      ...(metrics?.conflicts || []),
      ...(conflicts || []),
    ].slice(-50),
  };
  next.lastRun = {
    runAt,
    referenceDate: String(referenceDate).slice(0, 10),
    workflow,
    ok: Boolean(ok),
    error: error ? String(error).slice(0, 160) : null,
    dueSports,
    cache: metrics?.cache || state.lastRun?.cache || null,
  };
  next.sourceAuthorization = PROVIDER_AUTHORIZATION;
  return next;
}

/** Sanitized shape returned by the admin-only operations endpoint. */
export function buildDataHealthDiagnostics(state) {
  const current = state || emptyMonitoringState();
  const providerRows = Object.entries(current.providers || {}).map(([id, p]) => ({
    provider: id,
    name: p.name || PROVIDER_AUTHORIZATION[id]?.name || id,
    sportId: p.sportId || null,
    authorization: p.authorization || PROVIDER_AUTHORIZATION[id]?.authorization || "unknown",
    lastAttemptAt: p.lastAttemptAt || null,
    lastSuccessAt: p.lastSuccessAt || null,
    lastFailureAt: p.lastFailureAt || null,
    lastStatus: p.lastStatus || "not_run",
    lastError: p.lastError || null,
    skipped: Boolean(p.skipped),
    requests: p.requests || 0,
    failures: p.failures || 0,
    rateLimitIncidents: p.rateLimitIncidents || 0,
    recordsAdded: p.recordsAdded || 0,
    recordsUpdated: p.recordsUpdated || 0,
    conflicts: p.conflicts || 0,
  }));
  const sportRows = Object.entries(current.sports || {}).map(([id, s]) => ({
    sportId: id,
    provider: s.provider || null,
    lastAttemptAt: s.lastAttemptAt || null,
    lastSuccessAt: s.lastSuccessAt || null,
    lastFailureAt: s.lastFailureAt || null,
    lastStatus: s.lastStatus || "not_run",
    lastError: s.lastError || null,
    recordsAdded: s.recordsAdded || 0,
    recordsUpdated: s.recordsUpdated || 0,
    failures: s.failures || 0,
    rateLimitIncidents: s.rateLimitIncidents || 0,
    conflicts: s.conflicts || 0,
  }));
  return {
    ok: true,
    updatedAt: current.updatedAt,
    lastRun: current.lastRun,
    providers: providerRows,
    sports: sportRows,
    coverage: current.coverage
      ? {
          generatedAt: current.coverage.generatedAt || null,
          totals: current.coverage.totals,
          bySport: current.coverage.bySport || [],
        }
      : null,
    alerts: current.alerts || {
      coverageDrops: [],
      missingInstitutions: [],
      missingCategories: [],
      duplicateConflicts: [],
    },
    sourceAuthorization: Object.entries(PROVIDER_AUTHORIZATION).map(([id, source]) => ({
      provider: id,
      name: source.name,
      access: source.access,
      authorization: source.authorization,
      ownership: source.ownership || null,
      redistribution: source.redistribution,
      restrictions: source.restrictions,
    })),
  };
}

/** Human-readable internal report. Kept out of user screens. */
export function formatDataHealthMarkdown(state) {
  const diag = buildDataHealthDiagnostics(state);
  const lines = [];
  lines.push("# Internal sports data refresh status");
  lines.push("");
  lines.push(`Generated: ${diag.updatedAt || "never"}`);
  lines.push("");
  if (diag.lastRun) {
    lines.push(
      `Last run: ${diag.lastRun.runAt} (${diag.lastRun.workflow}), reference date ${diag.lastRun.referenceDate}, ${diag.lastRun.ok ? "ok" : `failed: ${diag.lastRun.error || "unknown"}`}.`,
    );
    lines.push("");
  }
  lines.push("## Providers");
  lines.push("");
  lines.push("| Provider | Authorization | Last status | Last success | Failures | Rate limits | Added | Updated | Conflicts |");
  lines.push("| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: |");
  for (const p of diag.providers) {
    lines.push(
      `| ${p.name} | ${p.authorization} | ${p.lastStatus} | ${p.lastSuccessAt || "—"} | ${p.failures} | ${p.rateLimitIncidents} | ${p.recordsAdded} | ${p.recordsUpdated} | ${p.conflicts} |`,
    );
  }
  lines.push("");
  lines.push("## Sports");
  lines.push("");
  lines.push("| Sport | Provider | Last status | Last success | Added | Updated | Failures | Rate limits |");
  lines.push("| --- | --- | --- | --- | ---: | ---: | ---: | ---: |");
  for (const s of diag.sports) {
    lines.push(
      `| ${s.sportId} | ${s.provider || "—"} | ${s.lastStatus} | ${s.lastSuccessAt || "—"} | ${s.recordsAdded} | ${s.recordsUpdated} | ${s.failures} | ${s.rateLimitIncidents} |`,
    );
  }
  lines.push("");
  lines.push("## Alerts");
  lines.push("");
  lines.push(`- Coverage decreases: ${diag.alerts.coverageDrops.length}`);
  lines.push(`- Missing institutions: ${diag.alerts.missingInstitutions.length}`);
  lines.push(`- Missing stat categories: ${diag.alerts.missingCategories.length}`);
  lines.push(`- Duplicate/conflict reports: ${diag.alerts.duplicateConflicts.length}`);
  if (diag.alerts.coverageDrops.length > 0) {
    lines.push("");
    lines.push("### Coverage decreases");
    for (const drop of diag.alerts.coverageDrops) {
      lines.push(`- ${drop.scope}: ${drop.previous} → ${drop.current} (decrease ${drop.decrease})`);
    }
  }
  if (diag.alerts.missingInstitutions.length > 0) {
    lines.push("");
    lines.push("### Missing institutions");
    for (const item of diag.alerts.missingInstitutions.slice(0, 50)) {
      lines.push(`- ${item.sportId} / ${item.schoolId}: ${item.reason}`);
    }
  }
  if (diag.alerts.missingCategories.length > 0) {
    lines.push("");
    lines.push("### Missing stat categories");
    for (const item of diag.alerts.missingCategories) {
      lines.push(`- ${item.sportId} / ${item.category}: ${item.reason}`);
    }
  }
  lines.push("");
  lines.push("## Source authorization and redistribution");
  lines.push("");
  for (const source of diag.sourceAuthorization) {
    lines.push(`- **${source.name}** — ${source.authorization}. ${source.access}.${source.ownership ? ` Ownership: ${source.ownership}` : ""} ${source.redistribution} ${source.restrictions}`);
  }
  lines.push("");
  return `${lines.join("\n")}\n`;
}

/** Stat key prefixes per sport from generated player rows. */
export function collectStatKeysBySport(players) {
  const result = {};
  for (const player of players || []) {
    if (!player?.sportId) continue;
    if (!result[player.sportId]) result[player.sportId] = new Set();
    const addStats = (stats) => {
      for (const [key, value] of Object.entries(stats || {})) {
        if (typeof value === "number" && Number.isFinite(value)) result[player.sportId].add(key);
      }
    };
    addStats(player.stats);
    for (const line of player.seasonStats || []) addStats(line.stats);
  }
  const plain = {};
  for (const [sportId, keys] of Object.entries(result)) plain[sportId] = [...keys];
  return plain;
}
