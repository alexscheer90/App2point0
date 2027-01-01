/**
 * Independent TFRRS provider integration.
 *
 * Public TFRRS pages are used only with browser headers and sparse requests.
 * Team pages are discovered from permanent institution slugs; competition
 * result links come from the team pages (no manual URL entry). Current result
 * pages use a short cache TTL, historical cross-country result pages are
 * immutable in the central cache and are skipped when verified data exists.
 *
 * Not used: login, subscription, or bot-protection bypass. TFRRS pages do not
 * expose an authorized live feed, so current-season pages are refreshed on the
 * normal sport cadence.
 */

import { isMacMemberForSport } from "../macSportMembership.mjs";
import { recentSeasonLabels, seasonYearRange } from "../seasonCalendar.mjs";
import {
  parseTfrrsTeamPage,
  parseTfrrsTopQualifiers,
  parseTfrrsXcResults,
  parseTfrrsMeetPage,
  parseTfrrsEventResults,
  tfrrsTrackEventKey,
  tfrrsMarkValue,
  betterTfrrsValue,
} from "../tfrrsParsing.mjs";
import {
  getInstitution,
  providerInstitutions,
  resolveInstitutionByName,
} from "./institutionRegistry.mjs";
import {
  cachedText,
  hasAnySeasonData,
  providerCacheStats,
  providerCurrentSeason,
  providerHttp,
  providerMembershipDate,
  providerReferenceDate,
} from "./runtime.mjs";

export const TFRRS_DESCRIPTOR = Object.freeze({
  id: "tfrrs",
  name: "TFRRS",
  owner: "TFRRS (tfrrs.org), the Track & Field Results Reporting System",
  sports: ["track", "xc"],
  authorization: "public_pages",
  access: "Public team, performance-list, meet and event result HTML pages.",
  ownership: "Meet hosts publish results; TFRRS compiles and publishes the pages.",
  redistribution: "Public results may be cited with attribution to TFRRS. Do not bulk redistribute or resell pages.",
  restrictions: "Respect robots.txt and site terms. Use browser headers, sparse requests and cache historical pages. Do not bypass access controls or subscriptions.",
  fallbackSources: ["sidearm", "mac"],
  capabilities: Object.freeze({
    autoDiscovery: true,
    historicalBackfill: "cross country and accumulated track seasons",
    incremental: "central cache with immutable historical result pages and skip of stored cross-country seasons",
    liveResults: false,
    liveNotes: "No authorized live feed; current-season pages refresh on the active-sport cadence (12 hours).",
  }),
  license: "No paid subscription is used. Source terms and attribution apply.",
});

const TEAM_TTL_MS = 6 * 60 * 60 * 1000;
const RESULT_TTL_MS = 15 * 60 * 1000;

function nameKey(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

function displayTrackName(name) {
  const text = String(name ?? "").trim();
  if (text.includes(",")) {
    const [last, ...first] = text.split(",");
    return `${first.join(",").trim()} ${last.trim()}`.trim();
  }
  return text;
}

function normalizeTfrrsYear(value) {
  const match = String(value ?? "").toUpperCase().trim().match(/^(FR|SO|JR|SR|GR)\b/);
  return match ? match[1] : undefined;
}

function tfrrsSchoolId(teamName) {
  return resolveInstitutionByName("tfrrs", teamName)?.id || null;
}

function meetYear(meet) {
  const match = `${meet?.date || ""} ${meet?.name || ""}`.match(/(20\d{2})/);
  return match ? Number(match[1]) : null;
}

function isChampionshipMeet(meet) {
  return /\bMAC\b/i.test(meet?.name || "") && /championship/i.test(meet?.name || "");
}

function clampHistory(value) {
  const count = Number(value ?? 3);
  return Math.min(6, Math.max(1, Number.isFinite(count) ? Math.trunc(count) : 3));
}

export function createTfrrsProvider(ctx, deps = {}) {
  const upsertPlayer = deps.upsertPlayer;
  const addTeamBlock = deps.addTeamBlock;
  const date = providerReferenceDate(ctx);
  const teamTtlMs = Number(ctx.tfrrsTeamTtlMs ?? ctx.providerCacheTtlMs ?? TEAM_TTL_MS);
  const resultTtlMs = Number(ctx.tfrrsResultTtlMs ?? ctx.providerResultTtlMs ?? RESULT_TTL_MS);
  const historySeasons = clampHistory(
    ctx.tfrrsBackfillSeasons ?? ctx.historySeasons ?? process.env.PROVIDER_HISTORY_SEASONS,
  );

  function fetchTeamPage(url, sportId) {
    return cachedText(ctx, url, {
      provider: "tfrrs",
      sportId,
      attempts: 3,
      ttlMs: teamTtlMs,
    });
  }

  function fetchResultPage(url, sportId, { label = "", current = true } = {}) {
    const immutable = Boolean(label) && !current;
    return cachedText(ctx, url, {
      provider: "tfrrs",
      sportId,
      attempts: 3,
      ttlMs: immutable ? 365 * 24 * 60 * 60 * 1000 : resultTtlMs,
      immutable,
    });
  }

  /** Permanent institution identities relevant to TFRRS. */
  function identifiers(sportId = null) {
    return providerInstitutions("tfrrs", sportId, (schoolId, sport) =>
      isMacMemberForSport(schoolId, sport, providerMembershipDate(ctx)),
    );
  }

  /** Discover a team page and its roster, top-qualifier link and meets. */
  async function discoverTeam(schoolId, gender, sportId = "track") {
    const institution = getInstitution(schoolId);
    if (!institution?.providerIds.tfrrs) return null;
    const slug = institution.providerIds.tfrrs.replace("{g}", gender === "f" ? "f" : "m");
    const url = `https://www.tfrrs.org/teams/${sportId === "xc" ? "xc" : "tf"}/${slug}.html`;
    const html = await fetchTeamPage(url, sportId);
    if (!html) return null;
    const parsed = parseTfrrsTeamPage(html);
    return { schoolId, gender, sportId, url, html, ...parsed };
  }

  /** Discover competitions from team pages; no manual meet URLs are needed. */
  async function discoverCompetitions({ sportId = "track", schoolIds = null } = {}) {
    const ids = schoolIds || identifiers(sportId).map((entry) => entry.schoolId);
    const meets = new Map();
    let requestsOk = 0;
    let failedRequests = 0;
    for (const schoolId of ids) {
      for (const gender of ["m", "f"]) {
        const team = await discoverTeam(schoolId, gender, sportId);
        if (!team) {
          failedRequests += 1;
          continue;
        }
        requestsOk += 1;
        for (const meet of team.meets || []) {
          if (sportId === "xc" && meet.kind !== "xc") continue;
          if (sportId === "track" && meet.kind !== "tf") continue;
          if (!meets.has(meet.url)) {
            meets.set(meet.url, {
              ...meet,
              provider: "tfrrs",
              providerMeetId: meet.url.match(/\/results\/(?:xc\/)?(\d+)\//)?.[1] || meet.url,
              institutions: [],
            });
          }
          const record = meets.get(meet.url);
          if (!record.institutions.includes(schoolId)) record.institutions.push(schoolId);
        }
      }
    }
    return { ok: requestsOk > 0 && failedRequests < requestsOk, requestsOk, failedRequests, competitions: [...meets.values()] };
  }

  async function syncCrossCountry() {
    const labels = recentSeasonLabels("xc", date, historySeasons);
    const currentSeason = labels[0];
    const yearOf = (label) => {
      const range = seasonYearRange("xc", label);
      return range ? range.startYear : Number(label);
    };
    let requestsOk = 0;
    let failedRequests = 0;

    const teamPages = [];
    const discoveredMeets = new Map();
    for (const entry of identifiers("xc")) {
      for (const gender of ["m", "f"]) {
        const team = await discoverTeam(entry.schoolId, gender, "xc");
        if (!team) {
          failedRequests += 1;
          continue;
        }
        requestsOk += 1;
        teamPages.push(team);
        for (const meet of team.meets || []) {
          if (meet.kind !== "xc") continue;
          if (!discoveredMeets.has(meet.url)) discoveredMeets.set(meet.url, meet);
        }
      }
    }

    for (const [label, urls] of Object.entries(ctx.xcMeetUrls || {})) {
      for (const entry of Array.isArray(urls) ? urls : [urls]) {
        const url = typeof entry === "string" ? entry : entry.url;
        const name = typeof entry === "string" ? "" : entry.name || "";
        if (!url) continue;
        discoveredMeets.set(url, {
          url,
          name,
          date: typeof entry === "string" ? `${label}` : entry.date || `${label}`,
          kind: "xc",
          discipline: "cross_country",
          season: label,
        });
      }
    }

    const bestByAthlete = new Map();
    for (const label of labels) {
      const year = yearOf(label);
      const isCurrent = label === currentSeason;
      // Incremental history: verified past seasons are kept, not re-downloaded.
      if (!isCurrent && !ctx.forceHistory && hasAnySeasonData(ctx, "xc", label)) {
        console.log(`   xc ${label} historical (already stored)`);
        continue;
      }
      const candidates = [...discoveredMeets.values()].filter(
        (meet) => meet.season === label || (meet.kind === "xc" && meetYear(meet) === year),
      );
      const championship =
        candidates.find((meet) => isChampionshipMeet(meet) || (meet.season === label && /championship/i.test(meet.name || ""))) ||
        candidates.find((meet) => meet.season === label);
      const regular = candidates.filter(
        (meet) =>
          meet !== championship &&
          !/ncaa|championship|champions|regional|qualifier|preliminary/i.test(meet.name || ""),
      );
      const maxRegular = isCurrent ? Math.max(0, Number(ctx.maxXcRegularMeets ?? 1)) : 0;
      const meets = [...(championship ? [championship] : []), ...regular.slice(0, maxRegular)];
      if (meets.length === 0) {
        console.warn(`   ! xc ${label}: no meet results discovered`);
        continue;
      }
      for (const meet of meets) {
        const html = await fetchResultPage(meet.url, "xc", { label, current: isCurrent });
        if (!html) {
          failedRequests += 1;
          continue;
        }
        requestsOk += 1;
        const parsed = parseTfrrsXcResults(html);
        const championshipMeet = meet === championship;
        if (championshipMeet) {
          const teamStatsBySchool = new Map();
          const addTeamStat = (schoolId, key, value) => {
            if (!schoolId || value === undefined || value === null || !Number.isFinite(value)) return;
            if (!teamStatsBySchool.has(schoolId)) teamStatsBySchool.set(schoolId, {});
            teamStatsBySchool.get(schoolId)[key] = value;
          };
          for (const team of parsed.teams) {
            const schoolId = tfrrsSchoolId(team.teamName);
            if (!schoolId || !isMacMemberForSport(schoolId, "xc", providerMembershipDate(ctx))) continue;
            const prefix =
              team.gender === "women"
                ? `xcWomen${team.distanceMeters === 6000 ? "6k" : ""}`
                : `xcMen${team.distanceMeters === 8000 ? "8k" : ""}`;
            if (team.place > 0) addTeamStat(schoolId, `${prefix}TeamPlace`, team.place);
            if (team.score !== undefined) addTeamStat(schoolId, `${prefix}TeamScore`, team.score);
            if (team.totalTimeSeconds !== undefined) addTeamStat(schoolId, `${prefix}TeamTotalTimeSeconds`, team.totalTimeSeconds);
            if (team.avgTimeSeconds !== undefined) addTeamStat(schoolId, `${prefix}TeamAvgTimeSeconds`, team.avgTimeSeconds);
          }
          for (const [schoolId, stats] of teamStatsBySchool.entries()) {
            addTeamBlock(ctx, { schoolId, sportId: "xc", season: label, stats });
          }
        }

        for (const row of parsed.individuals) {
          const schoolId = tfrrsSchoolId(row.teamName);
          if (!schoolId || !isMacMemberForSport(schoolId, "xc", providerMembershipDate(ctx))) continue;
          const distanceKey = row.distanceMeters === 6000 ? "6k" : row.distanceMeters === 8000 ? "8k" : null;
          if (!distanceKey) continue;
          if (row.timeSeconds === undefined || row.timeSeconds === null) continue;
          if (!bestByAthlete.has(label)) bestByAthlete.set(label, new Map());
          const seasonMap = bestByAthlete.get(label);
          const position = row.gender === "women" ? "Women's Cross Country" : "Men's Cross Country";
          const key = `${schoolId}\u0001${nameKey(row.name)}`;
          const entry =
            seasonMap.get(key) ||
            {
              schoolId,
              name: row.name,
              position,
              year: normalizeTfrrsYear(row.year),
              providerIds: row.athleteId ? { tfrrs: String(row.athleteId) } : undefined,
              meets: new Set(),
              stats: {},
            };
          entry.meets.add(meet.url);
          const timeKey = `xc${distanceKey}Seconds`;
          if (entry.stats[timeKey] === undefined || row.timeSeconds < entry.stats[timeKey]) entry.stats[timeKey] = row.timeSeconds;
          if (row.place > 0) {
            const placeKey = `xc${distanceKey}Place`;
            if (entry.stats[placeKey] === undefined || row.place < entry.stats[placeKey]) entry.stats[placeKey] = row.place;
          }
          if (row.score !== undefined) entry.stats[`xc${distanceKey}Score`] = row.score;
          if (!entry.year && normalizeTfrrsYear(row.year)) entry.year = normalizeTfrrsYear(row.year);
          seasonMap.set(key, entry);
        }
        console.log(
          `   xc ${label} meet="${meet.name || parsed.title}" teams=${parsed.teams.length} individuals=${parsed.individuals.length}${championshipMeet ? " (championship team results)" : " (regular season)"}`,
        );
      }
    }

    for (const [label, seasonMap] of bestByAthlete.entries()) {
      let imported = 0;
      for (const entry of seasonMap.values()) {
        const stats = { ...entry.stats };
        if (entry.meets.size > 0) stats.xcMeets = entry.meets.size;
        const player = upsertPlayer(ctx, {
          schoolId: entry.schoolId,
          sportId: "xc",
          name: entry.name,
          season: label,
          stats,
          position: entry.position,
          year: entry.year,
          providerIds: entry.providerIds,
        });
        if (player) imported += 1;
      }
      console.log(`   xc ${label} athletes with meet marks: ${imported}`);
    }

    for (const team of teamPages) {
      const position = team.gender === "f" ? "Women's Cross Country" : "Men's Cross Country";
      for (const athlete of team.roster) {
        upsertPlayer(ctx, {
          schoolId: team.schoolId,
          sportId: "xc",
          name: athlete.name,
          matchName: athlete.name,
          position,
          year: normalizeTfrrsYear(athlete.year),
          providerIds: athlete.athleteId ? { tfrrs: String(athlete.athleteId) } : undefined,
        });
      }
    }

    const ok = requestsOk > 0 && failedRequests < requestsOk && !providerHttp(ctx).isCircuitOpen("tfrrs");
    return {
      ok,
      requestsOk,
      failedRequests,
      error: failedRequests > 0 ? `${failedRequests} TFRRS request(s) failed` : null,
      cache: providerCacheStats(ctx),
    };
  }

  async function syncTrack() {
    const currentSeason = providerCurrentSeason(ctx, "track");
    const range = seasonYearRange("track", currentSeason) || {
      startYear: providerReferenceDate(ctx).getUTCFullYear(),
      endYear: providerReferenceDate(ctx).getUTCFullYear() + 1,
    };
    let requestsOk = 0;
    let failedRequests = 0;
    let athletesWithMarks = 0;
    const maxMeetsPerTeam = Math.max(0, Number(ctx.maxTrackMeetsPerTeam ?? 2));
    const maxEventsPerMeet = Math.max(1, Number(ctx.maxTrackEventsPerMeet ?? 6));

    for (const entry of identifiers("track")) {
      const schoolId = entry.schoolId;
      for (const gender of ["m", "f"]) {
        const team = await discoverTeam(schoolId, gender, "track");
        if (!team) {
          failedRequests += 1;
          continue;
        }
        requestsOk += 1;
        const parsed = team.parsed || team;
        const position = gender === "f" ? "Women's Track & Field" : "Men's Track & Field";
        const rosterNameById = new Map();
        for (const athlete of parsed.roster) {
          rosterNameById.set(athlete.athleteId, athlete);
          upsertPlayer(ctx, {
            schoolId,
            sportId: "track",
            name: athlete.name,
            position,
            year: normalizeTfrrsYear(athlete.year),
            providerIds: athlete.athleteId ? { tfrrs: String(athlete.athleteId) } : undefined,
          });
        }

        const athleteStats = new Map();
        const athleteMeta = new Map();
        const addMark = (target, key, value) => {
          if (value === undefined || value === null || !Number.isFinite(value)) return;
          target.stats[key] = betterTfrrsValue(key, target.stats[key], value);
        };
        const getAthlete = (athleteId, fallbackName, fallbackYear) => {
          const key = athleteId ? `id:${athleteId}` : `name:${nameKey(fallbackName)}`;
          if (!athleteStats.has(key)) {
            const rosterEntry = athleteId ? rosterNameById.get(athleteId) : null;
            athleteStats.set(key, { stats: {}, indoor: new Set(), outdoor: new Set(), meets: new Set() });
            athleteMeta.set(key, {
              athleteId: athleteId || null,
              name: rosterEntry?.name || displayTrackName(fallbackName),
              matchName: rosterEntry?.name || fallbackName,
              year: normalizeTfrrsYear(rosterEntry?.year || fallbackYear),
            });
          }
          return { key, entry: athleteStats.get(key), meta: athleteMeta.get(key) };
        };

        if (parsed.topQualifiersUrl) {
          const topHtml = await cachedText(ctx, parsed.topQualifiersUrl, {
            provider: "tfrrs",
            sportId: "track",
            attempts: 3,
            ttlMs: resultTtlMs,
          });
          if (!topHtml) failedRequests += 1;
          else {
            requestsOk += 1;
            const entries = parseTfrrsTopQualifiers(topHtml);
            for (const topEntry of entries.values()) {
              if (!topEntry.name || Object.keys(topEntry.stats).length === 0) continue;
              const { entry: target, meta } = getAthlete(topEntry.athleteId, topEntry.rosterName || topEntry.name, topEntry.year);
              for (const [key, value] of Object.entries(topEntry.stats)) addMark(target, key, value);
              if (!meta.name) meta.name = topEntry.name;
            }
          }
        }

        const allSeasonMeets = (parsed.meets || []).filter((meet) => {
          if (meet.kind !== "tf") return false;
          if (meet.discipline !== "indoor" && meet.discipline !== "outdoor") return false;
          const year = meetYear(meet);
          if (year !== null && (year < range.startYear || year > range.endYear)) return false;
          return true;
        });
        const regularMeets = allSeasonMeets.filter(
          (meet) => !/ncaa|championship|champions|qualifier|first round|preliminary|regionals?/i.test(meet.name || ""),
        );
        const pool = regularMeets.length > 0 ? regularMeets : allSeasonMeets;
        const chosenMeets = [];
        const chosenUrls = new Set();
        for (const discipline of ["indoor", "outdoor"]) {
          const pick = pool.find((meet) => meet.discipline === discipline && !chosenUrls.has(meet.url));
          if (pick) {
            chosenMeets.push(pick);
            chosenUrls.add(pick.url);
          }
        }
        for (const meet of pool) {
          if (chosenMeets.length >= maxMeetsPerTeam) break;
          if (chosenUrls.has(meet.url)) continue;
          chosenMeets.push(meet);
          chosenUrls.add(meet.url);
        }
        const seasonMeets = chosenMeets.slice(0, maxMeetsPerTeam);

        for (const meet of seasonMeets) {
          const meetHtml = await fetchResultPage(meet.url, "track", { label: currentSeason, current: true });
          if (!meetHtml) {
            failedRequests += 1;
            continue;
          }
          requestsOk += 1;
          const meetPage = parseTfrrsMeetPage(meetHtml);
          const discipline = meetPage.discipline === "outdoor" ? "outdoor" : "indoor";
          const eventLinks = meetPage.events
            .map((event) => ({ ...event, key: tfrrsTrackEventKey(event.name) }))
            .filter((event) => event.key)
            .slice(0, maxEventsPerMeet);
          for (const event of eventLinks) {
            const eventHtml = await fetchResultPage(event.url, "track", { label: currentSeason, current: true });
            if (!eventHtml) {
              failedRequests += 1;
              continue;
            }
            requestsOk += 1;
            const results = parseTfrrsEventResults(eventHtml);
            for (const row of results.rows) {
              if (tfrrsSchoolId(row.teamName) !== schoolId) continue;
              let value;
              for (const raw of row.marks) {
                const candidate = tfrrsMarkValue(event.key, raw);
                if (candidate === undefined || !Number.isFinite(candidate)) continue;
                value = value === undefined ? candidate : betterTfrrsValue(event.key, value, candidate);
              }
              if (value === undefined) continue;
              const { entry: target, meta } = getAthlete(row.athleteId, row.rosterName || row.name, row.year);
              addMark(target, event.key, value);
              target[discipline].add(meet.url);
              target.meets.add(meet.url);
              if (!meta.name) meta.name = row.name;
            }
          }
          console.log(
            `   track ${schoolId.padEnd(16)} ${gender === "f" ? "women" : "men  "} meet="${meet.name}" ${discipline} events=${eventLinks.length}`,
          );
        }

        let matched = 0;
        for (const [key, entry] of athleteStats.entries()) {
          const meta = athleteMeta.get(key);
          if (!meta || Object.keys(entry.stats).length === 0) continue;
          if (entry.indoor.size > 0) entry.stats.trackIndoorMeets = entry.indoor.size;
          if (entry.outdoor.size > 0) entry.stats.trackOutdoorMeets = entry.outdoor.size;
          const player = upsertPlayer(ctx, {
            schoolId,
            sportId: "track",
            name: meta.name,
            matchName: meta.matchName,
            position,
            year: meta.year,
            stats: entry.stats,
            providerIds: meta.athleteId ? { tfrrs: String(meta.athleteId) } : undefined,
          });
          if (player) matched += 1;
        }
        athletesWithMarks += matched;
        console.log(
          `   track ${schoolId.padEnd(16)} ${gender === "f" ? "women" : "men  "} roster=${String(parsed.roster.length).padStart(3)} marks=${String(matched).padStart(3)} regularMeets=${seasonMeets.length}`,
        );
      }
    }

    const ok = requestsOk > 0 && failedRequests < requestsOk && !providerHttp(ctx).isCircuitOpen("tfrrs");
    console.log(`   track athletes with current marks: ${athletesWithMarks}`);
    return {
      ok,
      requestsOk,
      failedRequests,
      athletesWithMarks,
      error: failedRequests > 0 ? `${failedRequests} TFRRS request(s) failed` : null,
      cache: providerCacheStats(ctx),
    };
  }

  return {
    descriptor: TFRRS_DESCRIPTOR,
    historySeasons,
    identifiers,
    discoverTeam,
    discoverCompetitions,
    syncCrossCountry,
    syncTrack,
  };
}
