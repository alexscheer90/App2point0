/**
 * Verification for independent supplemental provider integrations.
 * Runs entirely offline with mocked HTTP and temporary cache directories.
 */
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  PROVIDER_AUTHORIZATION,
  applyRunToState,
  createRunMetrics,
  emptyMonitoringState,
} from "./lib/dataMonitoring.mjs";
import {
  EXPECTED_SCHOOLS,
  parsePlayersFile,
  parseTeamStatsFile,
  validateGeneratedData,
} from "./lib/generatedDataValidation.mjs";
import { MAC_AFFILIATE_MEMBERSHIPS } from "./lib/macSportMembership.mjs";
import { currentSeasonLabels, resolveReferenceDate } from "./lib/seasonCalendar.mjs";
import { SWIMCLOUD_TEAM_IDS } from "./lib/swimcloudParsing.mjs";
import { createProviderCache } from "./lib/providers/providerCache.mjs";
import {
  INSTITUTIONS,
  getProviderIdentity,
  providerInstitutions,
  registryCoverage,
  resolveInstitutionByName,
} from "./lib/providers/institutionRegistry.mjs";
import {
  PROVIDER_DESCRIPTORS,
  createFlowrestlingProvider,
  createProviders,
  createSwimcloudProvider,
  createTfrrsProvider,
  providerMatrix,
} from "./lib/providers/index.mjs";
import { addTeamBlock, upsertPlayer } from "./lib/supplementalStats.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let passed = 0;
let failed = 0;
function check(name, condition, detail = "") {
  if (condition) {
    passed += 1;
    console.log(`PASS ${name}`);
  } else {
    failed += 1;
    console.error(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}
function response(status, body, { etag = null, lastModified = null, contentType = "text/html" } = {}) {
  const headers = {
    get(name) {
      const key = String(name).toLowerCase();
      if (key === "etag") return etag;
      if (key === "last-modified") return lastModified;
      if (key === "content-type") return contentType;
      return null;
    },
  };
  return {
    ok: status >= 200 && status < 300,
    status,
    headers,
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
    json: async () => (typeof body === "string" ? JSON.parse(body) : body),
    arrayBuffer: async () => Buffer.from(typeof body === "string" ? body : JSON.stringify(body)),
  };
}

const tmpDirs = [];
async function tmpDir(prefix) {
  const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
  tmpDirs.push(dir);
  return dir;
}

try {
  /* ---------------------------------------------- institution registry */
  {
    const coverage = registryCoverage({
      expectedSchools: EXPECTED_SCHOOLS,
      membershipRules: MAC_AFFILIATE_MEMBERSHIPS,
    });
    check("registry covers all expected MAC schools", coverage.ok && coverage.missingSchools.length === 0, JSON.stringify(coverage));
    check("registry covers all dated membership rules", coverage.missingRuleSchools.length === 0, JSON.stringify(coverage.missingRuleSchools));
    check("registry includes 33 active institutions (13 full + 20 affiliates)", INSTITUTIONS.length === 33);
    check("registry TFRRS identifiers cover 12 team-sport members", providerInstitutions("tfrrs").length === 12);
    check("registry SwimCloud identifiers cover 9 swimming members", providerInstitutions("swimcloud").length === 9);
    const swimMatches = providerInstitutions("swimcloud").every((entry) => SWIMCLOUD_TEAM_IDS[entry.schoolId] === entry.teamId);
    check("registry SwimCloud team ids match verified parser constants", swimMatches);
    const flowIds = providerInstitutions("flowrestling");
    check(
      "FloWrestling registry exposes no external ids",
      flowIds.length > 0 && flowIds.every((entry) => entry.sourceKey === null && entry.status === "restricted_not_authorized"),
    );
    check(
      "every institution has official host and Sidearm identifier",
      INSTITUTIONS.every((entry) => entry.officialHost && entry.providerIds.sidearm === entry.officialHost),
    );
    check("all MAC institution ids are unique", new Set(INSTITUTIONS.map((entry) => entry.id)).size === INSTITUTIONS.length);
    check(
      "institution lookup is exact and unambiguous",
      resolveInstitutionByName("tfrrs", "Ball State")?.id === "ballstate" &&
        resolveInstitutionByName("tfrrs", "Miami (OH)")?.id === "miamioh" &&
        resolveInstitutionByName("tfrrs", "Not A MAC School") === null,
    );
    check(
      "affiliate Sacramento State has no invented TFRRS/SwimCloud ids",
      getProviderIdentity("tfrrs", "sacramentostate") === null && getProviderIdentity("swimcloud", "sacramentostate") === null,
    );
    check("affiliate lookup retains permanent fallback host", getProviderIdentity("sidearm", "bloomsburg")?.host === "bloomsburgathletics.com");
    check("FloWrestling fallback points at official host", getProviderIdentity("flowrestling", "clarion")?.fallback.host === "clariongoldeneagles.com");
    check(
      "provider matrix has three candidates with restrictions",
      providerMatrix().length === 3 && providerMatrix().every((row) => row.restrictions && row.redistribution && row.authorization),
    );
    check(
      "all provider descriptors document ownership and fallback",
      Object.values(PROVIDER_DESCRIPTORS).every((d) => d.owner && d.ownership && d.redistribution && d.restrictions && d.fallbackSources.length > 0),
    );
    check(
      "authorization registry matches provider descriptors",
      Object.values(PROVIDER_DESCRIPTORS).every((d) => PROVIDER_AUTHORIZATION[d.id]?.authorization === d.authorization),
    );
  }

  /* ------------------------------------------------------ provider cache */
  {
    const dir = await tmpDir("provider-cache-");
    let now = Date.parse("2027-01-15T12:00:00.000Z");
    const cache = createProviderCache({ dir, now: () => now, defaultTtlMs: 1000 });
    let networkCalls = 0;
    let lastHeaders = null;
    const http = {
      async request(_url, opts) {
        networkCalls += 1;
        lastHeaders = opts.headers;
        return {
          ok: true,
          status: 200,
          data: "<html>page</html>",
          notModified: false,
          etag: '"v1"',
          lastModified: "Thu, 14 Jan 2027 00:00:00 GMT",
          error: null,
        };
      },
    };
    const first = await cache.fetchResource({ http, provider: "tfrrs", url: "https://example.test/a", parse: "text", ttlMs: 1000 });
    check("cache miss fetches once and returns fresh data", first.ok && !first.fromCache && first.data === "<html>page</html>" && networkCalls === 1);
    const second = await cache.fetchResource({ http, provider: "tfrrs", url: "https://example.test/a", parse: "text", ttlMs: 1000 });
    check("cache hit avoids a second network request", second.fromCache && second.data === first.data && networkCalls === 1);
    check("cache persists response to disk", (await stat(dir)).isDirectory() && cache.stats().writes === 1);

    now += 5000;
    const conditionalHttp = {
      async request(_url, opts) {
        networkCalls += 1;
        lastHeaders = opts.headers;
        return { ok: true, status: 304, data: null, notModified: true, etag: '"v1"', lastModified: null, error: null };
      },
    };
    const third = await cache.fetchResource({ http: conditionalHttp, provider: "tfrrs", url: "https://example.test/a", parse: "text", ttlMs: 1000 });
    check(
      "expired entry revalidates with If-None-Match and If-Modified-Since",
      lastHeaders?.["If-None-Match"] === '"v1"' && lastHeaders?.["If-Modified-Since"] === "Thu, 14 Jan 2027 00:00:00 GMT",
    );
    check(
      "HTTP 304 reuses cached body and counts notModified",
      third.fromCache && third.notModified && third.data === first.data && cache.stats().notModified === 1,
    );

    now += 5000;
    const failingHttp = {
      async request() {
        networkCalls += 1;
        return { ok: false, status: 429, data: null, notModified: false, error: "rate_limited" };
      },
    };
    const fourth = await cache.fetchResource({ http: failingHttp, provider: "tfrrs", url: "https://example.test/a", parse: "text", ttlMs: 1000 });
    check(
      "provider failure falls back to stale cached response",
      fourth.ok && fourth.fromCache && fourth.staleFallback && fourth.data === first.data && cache.stats().staleFallbacks === 1,
    );

    const dir2 = await tmpDir("provider-cache-inflight-");
    const cache2 = createProviderCache({ dir: dir2 });
    let concurrentNet = 0;
    const slowHttp = {
      async request() {
        concurrentNet += 1;
        await new Promise((resolve) => setTimeout(resolve, 15));
        return { ok: true, status: 200, data: "json-body", notModified: false, etag: null, lastModified: null };
      },
    };
    const [a, b] = await Promise.all([
      cache2.fetchResource({ http: slowHttp, provider: "swimcloud", url: "https://example.test/same", parse: "text" }),
      cache2.fetchResource({ http: slowHttp, provider: "swimcloud", url: "https://example.test/same", parse: "text" }),
    ]);
    check("concurrent identical requests share one in-flight fetch", concurrentNet === 1 && a.data === "json-body" && b.data === "json-body");

    let immutableNet = 0;
    const immutableHttp = {
      async request() {
        immutableNet += 1;
        return { ok: true, status: 200, data: "old", notModified: false, etag: null, lastModified: null };
      },
    };
    await cache2.fetchResource({ http: immutableHttp, provider: "tfrrs", url: "https://example.test/history", parse: "text", immutable: true });
    await cache2.fetchResource({ http: immutableHttp, provider: "tfrrs", url: "https://example.test/history", parse: "text", immutable: true });
    await cache2.fetchResource({ http: immutableHttp, provider: "tfrrs", url: "https://example.test/history", parse: "text", immutable: true });
    check("immutable historical cache entry never re-downloads", immutableNet === 1);

    const persisted = createProviderCache({ dir });
    const entry = await persisted.getEntry("tfrrs", "text", "https://example.test/a");
    check("cache key lookup survives a new cache instance", entry?.etag === '"v1"' && entry?.data === first.data);
  }

  /* --------------------------------------------------- TFRRS integration */
  {
    const dir = await tmpDir("provider-tfrrs-");
    const date = resolveReferenceDate("2027-01-15");
    const seasons = currentSeasonLabels(date);
    const makeCtx = (cacheDir, log, shared = {}) => {
      if (!shared.players) shared.players = [];
      if (!shared.teamStats) shared.teamStats = [];
      return {
      players: shared.players,
      teamStats: shared.teamStats,
      previousIndex: null,
      previousPlayersUpdatedAt: null,
      updated: "2027-01-15T12:00:00.000Z",
      referenceDate: date,
      seasons,
      metrics: createRunMetrics("2027-01-15T12:00:00.000Z"),
      cacheDir,
      tfrrsBackfillSeasons: 2,
      maxTrackMeetsPerTeam: 1,
      maxTrackEventsPerMeet: 1,
      maxXcRegularMeets: 1,
      sleep: async () => {},
      fetchImpl: async (url) => {
        const href = String(url);
        log.push(href);
        if (href.includes("/top_qualifiers/")) return response(200, "<html><body></body></html>");
        if (href.includes("/results/xc/")) {
          const historical = href.includes("/9003/");
          const time = historical ? "24:30.0" : "25:00.0";
          const dateText = historical ? "2025" : "2026";
          return response(
            200,
            `<html><head><title>${dateText} MAC Cross Country Championships</title></head><body>
            <h3>Men's 8K Team Results</h3>
            <table><thead><tr><th>PL</th><th>TEAM</th><th>TOTAL TIME</th><th>AVG. TIME</th><th>SCORE</th></tr></thead>
            <tbody><tr><td>1</td><td>Akron</td><td>2:05:00.0</td><td>25:00.0</td><td>40</td></tr></tbody></table>
            <h3>Women's 6K Team Results</h3>
            <table><thead><tr><th>PL</th><th>TEAM</th><th>TOTAL TIME</th><th>AVG. TIME</th><th>SCORE</th></tr></thead>
            <tbody><tr><td>1</td><td>Akron</td><td>1:50:00.0</td><td>22:00.0</td><td>35</td></tr></tbody></table>
            <h3>Men's 8K Individual Results (8k)</h3>
            <table><thead><tr><th>PL</th><th>NAME</th><th>YEAR</th><th>TEAM</th><th>AVG. MILE</th><th>TIME</th><th>SCORE</th></tr></thead>
            <tbody><tr><td>1</td><td><a href="/athletes/456/john-doe">Doe, John</a></td><td>SO</td><td>Akron</td><td>5:00.0</td><td>${time}</td><td>1</td></tr></tbody></table>
            <h3>Women's 6K Individual Results (6k)</h3>
            <table><thead><tr><th>PL</th><th>NAME</th><th>YEAR</th><th>TEAM</th><th>AVG. MILE</th><th>TIME</th><th>SCORE</th></tr></thead>
            <tbody><tr><td>1</td><td><a href="/athletes/789/jane-roe">Roe, Jane</a></td><td>JR</td><td>Akron</td><td>5:40.0</td><td>${historical ? "21:30.0" : "22:00.0"}</td><td>1</td></tr></tbody></table>
          </body></html>`,
          );
        }
        if (href.match(/\/results\/12346\/\d+\//)) {
          return response(
            200,
            `<html><body><table><thead><tr><th>PL</th><th>NAME</th><th>YEAR</th><th>TEAM</th><th>TIME</th></tr></thead>
            <tbody><tr><td>1</td><td><a href="/athletes/456/john-doe">Doe, John</a></td><td>SO</td><td>Akron</td><td>6.75</td></tr></tbody></table></body></html>`,
          );
        }
        if (href.includes("/results/12346/")) {
          return response(
            200,
            `<html><head><title>2026 Akron Invitational - Feb 28, 2026</title></head><body>
            <a href="/results/12346/700/2026-akron-invite-60m">Men 60 Meters</a></body></html>`,
          );
        }
        if (href.includes("/teams/tf/")) {
          const women = href.includes("_f_");
          return response(
            200,
            `<html><head><title>Akron ${women ? "Women's" : "Men's"} Track &amp; Field</title></head><body>
            <a href="/top_qualifiers/OH_college_${women ? "f" : "m"}_Akron.html">Top</a>
            <table><thead><tr><th>NAME</th><th>YEAR</th></tr></thead><tbody>
              <tr><td><a href="/athletes/${women ? "789" : "456"}/${women ? "jane-roe" : "john-doe"}">${women ? "Roe, Jane" : "Doe, John"}</a></td><td>${women ? "JR" : "SO"}</td></tr>
            </tbody></table>
            <table><thead><tr><th>DATE</th><th>MEET</th></tr></thead><tbody>
              <tr><td>Feb 28</td><td><a href="/results/12346/2026-akron-invite">2026 Akron Invitational</a></td></tr>
            </tbody></table></body></html>`,
          );
        }
        if (href.includes("/teams/xc/")) {
          const women = href.includes("_f_");
          return response(
            200,
            `<html><head><title>Akron ${women ? "Women's" : "Men's"} Cross Country</title></head><body>
            <table><thead><tr><th>NAME</th><th>YEAR</th></tr></thead><tbody>
              <tr><td><a href="/athletes/${women ? "789" : "456"}/${women ? "jane-roe" : "john-doe"}">${women ? "Roe, Jane" : "Doe, John"}</a></td><td>${women ? "JR" : "SO"}</td></tr>
            </tbody></table>
            <table><thead><tr><th>DATE</th><th>MEET</th></tr></thead><tbody>
              <tr><td>Oct 31</td><td><a href="/results/xc/9001/2026-mac-championship">2026 MAC Cross Country Championships</a></td></tr>
              <tr><td>Sep 19</td><td><a href="/results/xc/9002/2026-akron-invitational">2026 Akron Cross Country Invitational</a></td></tr>
              <tr><td>Nov 1</td><td><a href="/results/xc/9003/2025-mac-championship">2025 MAC Cross Country Championships</a></td></tr>
            </tbody></table></body></html>`,
          );
        }
        return response(404, "not found");
      },
      };
    };

    const shared = {};
    const log1 = [];
    const ctx1 = makeCtx(dir, log1, shared);
    const provider1 = createTfrrsProvider(ctx1, { upsertPlayer, addTeamBlock });
    const discovered = await provider1.discoverCompetitions({ sportId: "xc", schoolIds: ["akron"] });
    check(
      "TFRRS auto-discovers XC competitions from team page",
      discovered.ok &&
        discovered.competitions.some((m) => /2026 MAC Cross Country Championships/.test(m.name)) &&
        discovered.competitions.every((m) => m.providerMeetId),
    );
    check(
      "TFRRS identifier list excludes non-TFRRS affiliates",
      provider1.identifiers("xc").every((entry) => entry.schoolId !== "sacramentostate" && entry.men && entry.women),
    );

    const xc1 = await provider1.syncCrossCountry();
    check("TFRRS XC sync succeeds with mocked pages", xc1.ok, xc1.error || "");
    const akronJohn = shared.players.find((p) => p.schoolId === "akron" && p.sportId === "xc" && p.name === "John Doe");
    const akronJane = shared.players.find((p) => p.schoolId === "akron" && p.sportId === "xc" && p.name === "Jane Roe");
    check("TFRRS XC attaches permanent athlete id", akronJohn?.providerIds?.tfrrs === "456" && akronJane?.providerIds?.tfrrs === "789");
    check("TFRRS XC current season stats stored", akronJohn?.stats?.xc8kSeconds === 1500 && akronJane?.stats?.xc6kSeconds === 1320);
    check(
      "TFRRS XC backfills historical performance",
      akronJohn?.seasonStats?.some((line) => line.season === "2025" && line.stats?.xc8kSeconds === 1470),
    );
    const xcBlock = shared.teamStats?.find((b) => b.schoolId === "akron" && b.sportId === "xc" && b.season === "2026");
    check("TFRRS XC championship team block stored", xcBlock?.stats?.xcMen8kTeamPlace === 1 && xcBlock?.stats?.xcWomen6kTeamPlace === 1, JSON.stringify(xcBlock));
    check("TFRRS XC historical seasons fetched only for backfill window", log1.some((url) => url.includes("/results/xc/9003/")));
    check("TFRRS XC uses cache for historical meet pages", xc1.cache?.writes > 0 && xc1.cache?.networkRequests > 0);

    const xcPlayerCount = shared.players.length;
    const log2 = [];
    const ctx2 = makeCtx(await tmpDir("provider-tfrrs-second-"), log2, shared);
    const provider2 = createTfrrsProvider(ctx2, { upsertPlayer, addTeamBlock });
    const xc2 = await provider2.syncCrossCountry();
    check("TFRRS XC second sync succeeds", xc2.ok, xc2.error || "");
    check(
      "TFRRS XC skips stored historical seasons incrementally",
      !log2.some((url) => url.includes("/results/xc/9003/")) && log2.some((url) => url.includes("/results/xc/9001/")),
    );
    check("TFRRS XC repeat sync creates no duplicate players", shared.players.length === xcPlayerCount);
    const johnAfter = shared.players.filter((p) => p.schoolId === "akron" && p.sportId === "xc" && p.providerIds?.tfrrs === "456");
    check(
      "TFRRS XC keeps one athlete row and one line per season",
      johnAfter.length === 1 &&
        new Set(johnAfter[0].seasonStats.map((line) => line.season)).size === johnAfter[0].seasonStats.length &&
        johnAfter[0].seasonStats.some((line) => line.season === "2025" && line.stats?.xc8kSeconds === 1470),
    );

    const trackLog = [];
    const trackCtx = makeCtx(await tmpDir("provider-tfrrs-track-"), trackLog, {});
    const trackProvider = createTfrrsProvider(trackCtx, { upsertPlayer, addTeamBlock });
    const track = await trackProvider.syncTrack();
    check("TFRRS track sync succeeds with mocked pages", track.ok, track.error || "");
    const akronTrack = trackCtx.players.filter((p) => p.schoolId === "akron" && p.sportId === "track");
    const trackJohn = akronTrack.find((p) => p.providerIds?.tfrrs === "456");
    check(
      "TFRRS track links roster and event result to one athlete",
      akronTrack.filter((p) => p.providerIds?.tfrrs === "456").length === 1 && trackJohn?.name === "John Doe",
    );
    check("TFRRS track stores event mark and provider id", trackJohn?.stats?.track60mSeconds === 6.75);
    check("TFRRS track discovered meet/event requests were cached", trackLog.some((url) => url.includes("/results/12346/700/")) && track.cache?.hits > 0);
  }

  /* ------------------------------------------------ SwimCloud integration */
  {
    const dir = await tmpDir("provider-swim-");
    const date = resolveReferenceDate("2027-01-15");
    const seasons = currentSeasonLabels(date);
    const makeCtx = (cacheDir, log, shared = {}) => {
      if (!shared.players) shared.players = [];
      if (!shared.teamStats) shared.teamStats = [];
      return {
      players: shared.players,
      teamStats: shared.teamStats,
      previousIndex: null,
      previousPlayersUpdatedAt: null,
      updated: "2027-01-15T12:00:00.000Z",
      referenceDate: date,
      seasons,
      metrics: createRunMetrics("2027-01-15T12:00:00.000Z"),
      cacheDir,
      swimBackfillSeasons: 2,
      swimMaxPages: 2,
      sleep: async () => {},
      fetchImpl: async (url) => {
        const href = String(url);
        log.push(href);
        const parsed = new URL(href);
        const teamId = parsed.searchParams.get("team_id");
        const seasonId = parsed.searchParams.get("season_id");
        const event = parsed.searchParams.get("event");
        const page = Number(parsed.searchParams.get("page") || 1);
        if (teamId !== "209") {
          return response(200, { number: 0, count: 0, page_count: 1, results: [] }, { contentType: "application/json" });
        }
        if (event === "1|50|1") {
          const row =
            page === 1
              ? {
                  swimmer_id: 555,
                  swimmer: { display_name: "Jane Swimmer" },
                  numlegs: 1,
                  eventtime: seasonId === "29" ? 25.8 : 25.5,
                  eventdistance: 50,
                  eventstroke: "1",
                  eventcourse: "Y",
                }
              : {
                  swimmer_id: 556,
                  swimmer: { display_name: "Amy Anchor" },
                  numlegs: 1,
                  eventtime: 26.1,
                  eventdistance: 50,
                  eventstroke: "1",
                  eventcourse: "Y",
                };
          return response(200, { number: 2, count: 2, page_count: 2, results: [row] }, { contentType: "application/json" });
        }
        if (event === "6|200|1") {
          return response(
            200,
            {
              number: 1,
              count: 1,
              page_count: 1,
              results: [{ swimmer_id: null, swimmer: null, numlegs: 4, eventtime: 100.2, eventdistance: 200, eventstroke: "6", eventcourse: "1" }],
            },
            { contentType: "application/json" },
          );
        }
        return response(200, { number: 0, count: 0, page_count: 1, results: [] }, { contentType: "application/json" });
      },
      };
    };

    const shared = {};
    const log1 = [];
    const ctx1 = makeCtx(dir, log1, shared);
    const provider1 = createSwimcloudProvider(ctx1, { upsertPlayer, addTeamBlock });
    check(
      "SwimCloud identifiers cover 9 permanent team ids",
      provider1.identifiers().length === 9 && provider1.identifiers().find((e) => e.schoolId === "akron")?.teamId === 209,
    );
    check("SwimCloud seasons map to permanent season ids", provider1.seasons().map((s) => s.seasonId).join(",") === "30,29");
    const swim1 = await provider1.sync();
    check("SwimCloud sync succeeds with mocked API", swim1.ok, swim1.error || "");
    const akronSwim = shared.players.filter((p) => p.schoolId === "akron" && p.sportId === "wswim");
    check(
      "SwimCloud paginates and stores both swimmers",
      akronSwim.length === 2 &&
        akronSwim.some((p) => p.providerIds?.swimcloud === "555") &&
        akronSwim.some((p) => p.providerIds?.swimcloud === "556"),
    );
    const janeFirst = akronSwim.find((p) => p.providerIds?.swimcloud === "555");
    check(
      "SwimCloud stores current and previous season lines",
      janeFirst?.seasonStats?.some((line) => line.season === "2026-27" && line.stats?.swim50FreeSeconds === 25.5) &&
        janeFirst?.seasonStats?.some((line) => line.season === "2025-26" && line.stats?.swim50FreeSeconds === 25.8),
    );
    const swimBlock = shared.teamStats?.find((b) => b.schoolId === "akron" && b.sportId === "wswim" && b.season === "2026-27");
    check("SwimCloud relay team block stored", swimBlock?.stats?.swim200FreeRelaySeconds === 100.2);
    check(
      "SwimCloud fetches page 2 only up to page_count",
      log1.some((url) => url.includes("team_id=209") && url.includes("page=2")) &&
        !log1.some((url) => url.includes("team_id=209") && url.includes("page=3")),
    );

    const swimPlayerCount = shared.players.length;
    const log2 = [];
    const dir2 = await tmpDir("provider-swim-second-");
    const ctx2 = makeCtx(dir2, log2, shared);
    const provider2 = createSwimcloudProvider(ctx2, { upsertPlayer, addTeamBlock });
    const swim2 = await provider2.sync();
    check("SwimCloud second sync succeeds", swim2.ok, swim2.error || "");
    check(
      "SwimCloud skips stored historical school/season pairs",
      !log2.some((url) => url.includes("team_id=209") && url.includes("season_id=29")) &&
        log2.some((url) => url.includes("team_id=209") && url.includes("season_id=30")),
    );
    const janeAfter = shared.players.filter((p) => p.schoolId === "akron" && p.sportId === "wswim" && p.providerIds?.swimcloud === "555");
    check("SwimCloud repeat sync creates no duplicate players", shared.players.length === swimPlayerCount && janeAfter.length === 1);
    check(
      "SwimCloud repeat sync preserves one line per season",
      janeAfter[0]?.seasonStats &&
        new Set(janeAfter[0].seasonStats.map((line) => line.season)).size === janeAfter[0].seasonStats.length &&
        janeAfter[0].seasonStats.some((line) => line.season === "2025-26" && line.stats?.swim50FreeSeconds === 25.8),
    );
    const ctx3 = makeCtx(dir2, [], shared);
    const provider3 = createSwimcloudProvider(ctx3, { upsertPlayer, addTeamBlock });
    const swim3 = await provider3.sync();
    check("SwimCloud third sync reuses central disk cache without network", swim3.ok && swim3.cache?.hits > 0 && swim3.cache?.networkRequests === 0);
  }

  /* ------------------------------------------- FloWrestling restricted */
  {
    const date = resolveReferenceDate("2027-01-15");
    let networkCalls = 0;
    const ctx = {
      referenceDate: date,
      seasons: currentSeasonLabels(date),
      metrics: createRunMetrics("2027-01-15T12:00:00.000Z"),
      fetchImpl: async () => {
        networkCalls += 1;
        throw new Error("FloWrestling network must never be called");
      },
      sleep: async () => {},
    };
    const flow = createFlowrestlingProvider(ctx);
    const ids = flow.identifiers();
    check(
      "FloWrestling maps wrestling members to official fallbacks",
      ids.some((e) => e.schoolId === "clarion" && e.fallback.host === "clariongoldeneagles.com") &&
        ids.every((e) => !Object.prototype.hasOwnProperty.call(e, "sourceKey")),
    );
    const discovery = await flow.discoverCompetitions({ sportId: "wrestling" });
    check(
      "FloWrestling discovery reports restricted without network",
      discovery.ok === false && discovery.blocked === true && discovery.competitions.length === 0 && networkCalls === 0,
    );
    const result = await flow.sync();
    check(
      "FloWrestling sync records restricted skip with zero requests",
      result.ok === false && result.skipped === true && result.restricted === true && result.networkRequests === 0 && networkCalls === 0,
    );
    check(
      "FloWrestling fallback keeps official wrestling URL",
      flow.fallbackFor("clarion")?.sportsUrl === "https://clariongoldeneagles.com/sports/wrestling",
    );
    const state = applyRunToState(emptyMonitoringState(), {
      metrics: ctx.metrics,
      runAt: "2027-01-15T12:00:00.000Z",
      ok: true,
      dueSports: ["wrestling"],
    });
    check(
      "monitoring marks FloWrestling restricted, not failed or successful",
      state.providers.flowrestling?.lastStatus === "restricted" &&
        state.providers.flowrestling?.skipped === true &&
        state.providers.flowrestling?.lastSuccessAt === null,
    );
    check(
      "FloWrestling does not add restricted athlete identifiers or failures",
      ctx.metrics.providers.flowrestling.requests === 0 && ctx.metrics.providers.flowrestling.failures === 0,
    );
  }

  /* ----------------------------------- provider identity dedupe + checks */
  {
    const date = resolveReferenceDate("2027-01-15");
    const ctx = {
      players: [],
      teamStats: [],
      previousIndex: null,
      previousPlayersUpdatedAt: null,
      updated: "2027-01-15T12:00:00.000Z",
      referenceDate: date,
      seasons: currentSeasonLabels(date),
      metrics: createRunMetrics("2027-01-15T12:00:00.000Z"),
    };
    upsertPlayer(ctx, { schoolId: "akron", sportId: "track", name: "John Doe", providerIds: { tfrrs: "456" }, stats: { track60mSeconds: 6.8 } });
    upsertPlayer(ctx, { schoolId: "akron", sportId: "track", name: "Johnny Doe", providerIds: { tfrrs: "456" }, stats: { track200mSeconds: 21.5 } });
    check(
      "upsertPlayer matches by provider id even when name differs",
      ctx.players.length === 1 &&
        ctx.players[0].name === "John Doe" &&
        ctx.players[0].stats.track60mSeconds === 6.8 &&
        ctx.players[0].stats.track200mSeconds === 21.5,
    );
    check("upsertPlayer keeps the permanent provider id", ctx.players[0].providerIds.tfrrs === "456");

    const providers = createProviders(ctx, { upsertPlayer, addTeamBlock });
    check(
      "provider factory exposes all three candidate providers",
      providers.tfrrs.descriptor.id === "tfrrs" &&
        providers.swimcloud.descriptor.id === "swimcloud" &&
        providers.flowrestling.descriptor.id === "flowrestling",
    );

    const teamText = await readFile(path.join(ROOT, "client/src/data/macTeamStats.ts"), "utf8");
    const playersText = await readFile(path.join(ROOT, "server/data/macPlayers.ts"), "utf8");
    const teamStats = parseTeamStatsFile(teamText);
    const players = parsePlayersFile(playersText);
    const baseline = validateGeneratedData({ teamStats, players });
    check("current generated data passes provider-id validation baseline", baseline.errors.length === 0, baseline.errors.slice(0, 2).join("; "));
    const duplicated = players.map((player) => structuredClone(player));
    const pairA = duplicated.findIndex((p, i) =>
      duplicated.some((q, j) => j !== i && q.schoolId === p.schoolId && q.sportId === p.sportId),
    );
    const pairB = duplicated.findIndex((q, j) => j !== pairA && q.schoolId === duplicated[pairA]?.schoolId && q.sportId === duplicated[pairA]?.sportId);
    if (pairA >= 0 && pairB >= 0) {
      duplicated[pairA].providerIds = { ...(duplicated[pairA].providerIds || {}), swimcloud: "dupe-id" };
      duplicated[pairB].providerIds = { ...(duplicated[pairB].providerIds || {}), swimcloud: "dupe-id" };
    }
    duplicated[0].providerIds = { ...(duplicated[0].providerIds || {}), flowrestling: "not-allowed" };
    const invalid = validateGeneratedData({ teamStats, players: duplicated });
    check("generated validation rejects duplicate provider ids", pairA < 0 || invalid.errors.some((e) => /shares swimcloud athlete id/i.test(e)));
    check("generated validation rejects forbidden FloWrestling ids", invalid.errors.some((e) => /providerIds\.flowrestling is not allowed/i.test(e)));
  }

  /* ---------------------------------------------- workflow and docs */
  {
    const workflow = await readFile(path.join(ROOT, ".github/workflows/refresh-data.yml"), "utf8");
    check(
      "workflow restores central provider cache with actions/cache",
      workflow.includes("actions/cache@v4") && workflow.includes("scripts/.provider-cache") && workflow.includes("restore-keys"),
    );
    const gitignore = await readFile(path.join(ROOT, ".gitignore"), "utf8");
    check("provider cache directory is gitignored", gitignore.includes("scripts/.provider-cache/"));
    const docs = await readFile(path.join(ROOT, "docs/provider-integrations.md"), "utf8");
    const missingDocs = INSTITUTIONS.filter((entry) => !docs.includes(`\`${entry.id}\``));
    check("provider documentation lists every institution and affiliate", missingDocs.length === 0, missingDocs.map((e) => e.id).join(", "));
    check(
      "provider documentation covers ownership, redistribution, restrictions and fallback",
      ["Ownership", "Redistribution", "Restrictions", "Fallback", "restricted_not_authorized", "live", "PROVIDER_CACHE_DIR", ".provider-cache"].every((term) =>
        docs.includes(term),
      ),
    );
    const serverRoutes = await readFile(path.join(ROOT, "server/routes/operations.ts"), "utf8");
    check(
      "provider ingestion stays out of user routes",
      !/tfrrsProvider|swimcloudProvider|flowrestlingProvider|swimcloud\.com|tfrrs\.org/.test(serverRoutes),
    );
    const pkg = JSON.parse(await readFile(path.join(ROOT, "package.json"), "utf8"));
    check("test:services runs provider verification", pkg.scripts["test:services"].includes("node scripts/verify-provider-integrations.mjs"));
  }
} finally {
  await Promise.all(tmpDirs.map((dir) => rm(dir, { recursive: true, force: true })));
}

console.log(`\nProvider integration verification ${failed === 0 ? "passed" : "FAILED"} (${passed} passed, ${failed} failed).`);
if (failed > 0) process.exit(1);
