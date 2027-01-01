/**
 * Supplemental MAC sport importers used by scripts/fetch-mac-stats.mjs.
 *
 * Covers the sports without an NCAA stats feed:
 *   - women's swimming & diving (SwimCloud JSON API, individual events,
 *     diving and relays, current and previous season)
 *   - gymnastics (Road to Nationals API, current roster + 2026 scores and
 *     team totals; 2027 scores only exist after the first meet)
 *   - track & field and cross country (TFRRS team pages, top qualifiers and
 *     the MAC cross country championship results)
 *   - men's and women's golf (school schedule results + Golfstat player
 *     leaderboards)
 *   - women's rowing (rosters; meet results have no reliable published feed)
 *
 * Every importer matches rows to rosters by normalized name, keeps unmatched
 * real athletes, preserves existing/previous stats, and never turns a missing
 * value into zero.
 */

import { isMacMemberForSport } from "./macSportMembership.mjs";
import { parseTennisSeason } from "./tennisStatsParsing.mjs";
import { preserveSeasonStats } from "./sidearmStatsParsing.mjs";
import {
  SWIMCLOUD_TEAM_IDS,
  SWIM_EVENTS,
  SWIM_RELAY_EVENTS,
  parseSwimcloudTopTimes,
  parseSwimcloudRelayTopTimes,
  mergeSwimcloudEntries,
} from "./swimcloudParsing.mjs";
import {
  GYMNASTICS_TEAM_IDS,
  parseRtnRoster,
  summarizeGymnastMeets,
  summarizeTeamDashboard,
} from "./gymnasticsParsing.mjs";
import {
  parseTfrrsTeamPage,
  parseTfrrsTopQualifiers,
  parseTfrrsXcResults,
} from "./tfrrsParsing.mjs";
import {
  parseSidearmGolfSchedule,
  parseGolfstatLeaderboard,
  summarizeGolfPlayers,
  golfPlayerStatsToStatKeys,
  summarizeGolfTeamSchedule,
  normalizeGolfName,
} from "./golfParsing.mjs";

const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

const CURRENT_SEASON = {
  wswim: "2026-27",
  gym: "2027",
  track: "2026-27",
  fhockey: "2026",
  wrestling: "2026-27",
  wlax: "2026",
  mten: "2026-27",
  wten: "2026-27",
  xc: "2026",
  mgolf: "2026-27",
  wgolf: "2026-27",
  rowing: "2026-27",
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  async function run() {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

async function fetchText(url, { tfrrs = false, attempts = 2 } = {}) {
  const headers = {
    "User-Agent": BROWSER_UA,
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
  };
  if (!tfrrs) headers.Accept = "text/html,application/xhtml+xml";
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const res = await fetch(url, { headers });
      if (res.ok) return await res.text();
      if (res.status === 404) return null;
    } catch {
      // retry
    }
    await sleep(350 * (attempt + 1));
  }
  return null;
}

async function fetchJsonUrl(url, attempts = 2) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": BROWSER_UA, Accept: "application/json" },
      });
      if (res.ok) return await res.json();
      if (res.status === 404) return null;
    } catch {
      // retry
    }
    await sleep(400 * (attempt + 1));
  }
  return null;
}

function nameKey(name) {
  return String(name ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter((part) => part && !["jr", "sr", "ii", "iii", "iv", "v"].includes(part))
    .join(" ");
}

function playerNameKey(name) {
  const key = nameKey(name);
  const parts = key.split(" ");
  if (parts.length === 2) {
    // Some feeds print "Last, First" as "First Last" and others keep the
    // natural order. Allow matching a reversed name as a fallback.
    return key;
  }
  return key;
}

function findPlayer(players, schoolId, sportId, name) {
  const target = playerNameKey(name);
  const reversed = target.split(" ").reverse().join(" ");
  return players.find((player) => {
    if (player.schoolId !== schoolId || player.sportId !== sportId) return false;
    const key = playerNameKey(player.name);
    return key === target || key === reversed;
  });
}

function slugName(name) {
  return nameKey(name).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "athlete";
}

function mergeSeasonStats(player, currentSeason, incoming, history) {
  const bySeason = new Map();
  for (const line of player.seasonStats || []) {
    if (!line || typeof line.season !== "string") continue;
    bySeason.set(line.season, { ...(line.stats || {}) });
  }
  if (incoming && Object.keys(incoming).length > 0) {
    const merged = { ...(bySeason.get(currentSeason) || {}) };
    for (const [key, value] of Object.entries(incoming)) {
      if (value === undefined || value === null || !Number.isFinite(value)) continue;
      const previous = merged[key];
      if (previous === undefined) merged[key] = value;
      else if (key.endsWith("Seconds")) merged[key] = Math.min(previous, value);
      else if (key.endsWith("Points") || key.endsWith("Meters") || key.includes("High")) merged[key] = Math.max(previous, value);
      else merged[key] = value;
    }
    bySeason.set(currentSeason, merged);
  }
  for (const [season, stats] of Object.entries(history || {})) {
    if (!stats || Object.keys(stats).length === 0) continue;
    bySeason.set(season, { ...(bySeason.get(season) || {}), ...stats });
  }
  const currentStats = bySeason.get(currentSeason) || {};
  const historyMap = {};
  for (const [season, stats] of bySeason.entries()) {
    if (season !== currentSeason) historyMap[season] = stats;
  }
  return { currentStats, historyMap };
}

function findPreviousFor(player, ctx) {
  const index = ctx.previousIndex;
  if (!index) return null;
  const candidates = [];
  const byId = index.byId?.get(player.id);
  if (byId) candidates.push(byId);
  if (player.rosterBioId) {
    const byBio = index.byBio?.get(`${player.schoolId}|${player.sportId}|${player.rosterBioId}`);
    if (byBio && !candidates.includes(byBio)) candidates.push(byBio);
  }
  for (const previous of candidates) {
    if (previous.schoolId !== player.schoolId || previous.sportId !== player.sportId) continue;
    if (
      previous.rosterBioId &&
      player.rosterBioId &&
      String(previous.rosterBioId) !== String(player.rosterBioId)
    ) {
      continue;
    }
    return previous;
  }
  return null;
}

function upsertPlayer(ctx, input) {
  const { players, updated, previousPlayersUpdatedAt } = ctx;
  const currentSeason = CURRENT_SEASON[input.sportId];
  if (!currentSeason) return null;
  if (!isMacMemberForSport(input.schoolId, input.sportId)) return null;
  let player = input.bioId
    ? players.find(
        (row) =>
          row.schoolId === input.schoolId &&
          row.sportId === input.sportId &&
          row.rosterBioId === String(input.bioId),
      )
    : null;
  if (!player && input.matchName) {
    player = findPlayer(players, input.schoolId, input.sportId, input.matchName);
  }
  if (!player && input.name) player = findPlayer(players, input.schoolId, input.sportId, input.name);
  if (!player) {
    const id = `${input.schoolId}-${input.sportId}-${slugName(input.name)}`;
    if (players.some((row) => row.id === id)) return null;
    player = {
      id,
      schoolId: input.schoolId,
      sportId: input.sportId,
      name: input.name,
      ...(input.position ? { position: input.position } : {}),
      ...(input.year ? { year: input.year } : {}),
      ...(input.height ? { height: input.height } : {}),
      ...(input.weight ? { weight: input.weight } : {}),
      ...(input.hometown ? { hometown: input.hometown } : {}),
      ...(input.previousSchool ? { previousSchool: input.previousSchool } : {}),
      ...(input.imageUrl ? { imageUrl: input.imageUrl } : {}),
      ...(input.number ? { number: input.number } : {}),
      stats: {},
      seasonStats: [{ season: currentSeason, stats: {} }],
    };
    players.push(player);
  } else {
    for (const field of ["position", "year", "height", "weight", "hometown", "previousSchool", "imageUrl", "number"]) {
      if (!player[field] && input[field]) player[field] = input[field];
      if (field === "year" && !["FR", "SO", "JR", "SR", "GR"].includes(String(player.year ?? ""))) {
        if (input.year) player.year = input.year;
        else delete player.year;
      }
    }
  }
  const season = input.season || currentSeason;
  const incoming = season === currentSeason ? input.stats || {} : {};
  const history = season === currentSeason ? input.history || {} : { ...(input.history || {}), [season]: input.stats || {} };
  const { currentStats, historyMap } = mergeSeasonStats(player, currentSeason, incoming, history);
  const preserved = preserveSeasonStats({
    currentSeason,
    currentStats,
    history: historyMap,
    previousPlayer: findPreviousFor(player, ctx),
    updatedAt: updated,
    previousUpdatedAt: previousPlayersUpdatedAt,
  });
  player.stats = preserved.stats;
  player.seasonStats = preserved.seasonStats;
  return player;
}

function addTeamBlock(ctx, { schoolId, sportId, season, stats }) {
  if (!isMacMemberForSport(schoolId, sportId)) return;
  const clean = {};
  for (const [key, value] of Object.entries(stats || {})) {
    if (typeof value === "number" && Number.isFinite(value)) clean[key] = value;
  }
  if (Object.keys(clean).length === 0) return;
  const id = `${schoolId}-${sportId}-${season}`;
  const existing = ctx.teamStats.find((block) => block.id === id);
  if (existing) {
    existing.stats = { ...existing.stats, ...clean };
    existing.lastUpdated = ctx.updated;
    return;
  }
  ctx.teamStats.push({
    id,
    schoolId,
    sportId,
    season,
    stats: clean,
    lastUpdated: ctx.updated,
  });
}

/* ----------------------------------------------------------- gymnastics */

export async function importGymnastics(ctx) {
  const schools = Object.keys(GYMNASTICS_TEAM_IDS);
  const years = [
    { year: 2027, current: true },
    { year: 2026, current: false },
  ];
  let playersWithStats = 0;
  for (const schoolId of schools) {
    const teamId = GYMNASTICS_TEAM_IDS[schoolId];
    const dashboards = {};
    for (const { year } of years) {
      dashboards[year] = await fetchJsonUrl(
        `https://www.roadtonationals.com/api/women/dashboard/${year}/${teamId}`,
      );
    }
    const dashboard2026 = dashboards[2026];
    const dashboard2027 = dashboards[2027];
    if (dashboard2026) {
      const teamStats = summarizeTeamDashboard(dashboard2026);
      addTeamBlock(ctx, { schoolId, sportId: "gym", season: "2026", stats: teamStats });
    }
    if (dashboard2027) {
      const teamStats = summarizeTeamDashboard(dashboard2027);
      // Any real 2027 scores/rankings go to the current-season block; before the
      // first meet this returns {} and is intentionally skipped.
      addTeamBlock(ctx, { schoolId, sportId: "gym", season: "2027", stats: teamStats });
    }

    const roster2027 = parseRtnRoster(dashboard2027?.roster || []);
    const roster2026 = parseRtnRoster(dashboard2026?.roster || []);
    const rosterById = new Map();
    for (const entry of [...roster2026, ...roster2027]) {
      if (entry.sourceId) rosterById.set(entry.sourceId, entry);
    }

    const gymnastResults = await mapLimit(roster2026, 5, async (entry) => {
      if (!entry.sourceId) return { entry, stats: {} };
      const json = await fetchJsonUrl(
        `https://www.roadtonationals.com/api/women/gymnast/2026/${entry.sourceId}`,
      );
      return { entry, stats: summarizeGymnastMeets(json?.meets || []) };
    });

    const statsById = new Map();
    for (const { entry, stats } of gymnastResults) {
      if (entry.sourceId) statsById.set(entry.sourceId, stats);
      if (Object.keys(stats).length === 0) continue;
      const current = roster2027.find(
        (row) => row.sourceId === entry.sourceId || nameKey(row.name) === nameKey(entry.name),
      );
      const player = upsertPlayer(ctx, {
        schoolId,
        sportId: "gym",
        name: entry.name,
        matchName: current?.name || entry.name,
        season: "2026",
        stats,
        position: "Gymnastics",
        year: (current || entry).year,
        hometown: (current || entry).hometown,
      });
      if (player) playersWithStats += 1;
    }
    // Current roster athletes without a 2026 score still get a roster row.
    for (const entry of roster2027) {
      upsertPlayer(ctx, {
        schoolId,
        sportId: "gym",
        name: entry.name,
        position: entry.events ? `Gymnastics (${entry.events.trim()})` : "Gymnastics",
        year: entry.year,
        hometown: entry.hometown,
      });
    }
    console.log(
      `   gym ${schoolId.padEnd(16)} roster2027=${String(roster2027.length).padStart(2)} roster2026=${String(roster2026.length).padStart(2)} withScores=${String([...statsById.values()].filter((s) => Object.keys(s).length > 0).length).padStart(2)}`,
    );
  }
  console.log(`   gym 2026 historical gymnasts with scores: ${playersWithStats}`);
}

/* ------------------------------------------------------------- swimming */

export async function importSwimming(ctx) {
  if (ctx.skipSwimming) return;
  const schools = Object.keys(SWIMCLOUD_TEAM_IDS);
  let apiFailures = 0;
  const seasons = [
    { seasonId: 30, label: "2026-27", current: true },
    { seasonId: 29, label: "2025-26", current: false },
  ];
  let totalSwimmers = 0;
  for (const schoolId of schools) {
    const teamId = SWIMCLOUD_TEAM_IDS[schoolId];
    for (const season of seasons) {
      const tasks = [
        ...SWIM_EVENTS.map((event) => ({ kind: "individual", event })),
        ...SWIM_RELAY_EVENTS.map((event) => ({ kind: "relay", event })),
      ];
      const results = await mapLimit(tasks, 4, async ({ kind, event }) => {
        const url =
          `https://www.swimcloud.com/api/splashes/top_times/?team_id=${teamId}` +
          `&gender=F&season_id=${season.seasonId}&event=${encodeURIComponent(event.event)}` +
          `&dont_group=false&page=1`;
        const json = await fetchJsonUrl(url);
        if (!json) return { kind, event, json: null };
        await sleep(120);
        return { kind, event, json };
      });
      const missingResults = results.filter((row) => !row.json).length;
      if (missingResults === results.length) {
        apiFailures += 1;
        console.warn(`   ! swim ${schoolId.padEnd(16)} ${season.label}: SwimCloud API returned no data`);
        if (apiFailures >= 2) {
          console.warn("   ! swim: SwimCloud API unavailable; keeping previously imported swimming stats");
          return;
        }
        continue;
      }
      let entries = new Map();
      const relayStats = {};
      for (const { kind, event, json } of results) {
        if (!json) continue;
        if (kind === "individual") {
          const parsed = parseSwimcloudTopTimes(json, event);
          entries = mergeSwimcloudEntries(entries, parsed);
        } else {
          const parsed = parseSwimcloudRelayTopTimes(json, event);
          if (parsed?.stats) Object.assign(relayStats, parsed.stats);
        }
      }
      for (const entry of entries.values()) {
        if (!entry.name || Object.keys(entry.stats).length === 0) continue;
        totalSwimmers += 1;
        upsertPlayer(ctx, {
          schoolId,
          sportId: "wswim",
          name: entry.name,
          season: season.label,
          stats: entry.stats,
          position: "Swimming & Diving",
        });
      }
      if (Object.keys(relayStats).length > 0) {
        addTeamBlock(ctx, {
          schoolId,
          sportId: "wswim",
          season: season.label,
          stats: relayStats,
        });
      }
      console.log(
        `   swim ${schoolId.padEnd(16)} ${season.label} swimmers=${String(entries.size).padStart(2)} relays=${Object.keys(relayStats).length}`,
      );
    }
  }
  console.log(`   swim individual entries processed: ${totalSwimmers}`);
}

/* --------------------------------------------------- track & field / XC */

const TFRRS_SLUGS = {
  akron: "OH_college_{g}_Akron",
  ballstate: "IN_college_{g}_Ball_State",
  bowlinggreen: "OH_college_{g}_Bowling_Green",
  buffalo: "NY_college_{g}_Buffalo",
  centralmichigan: "MI_college_{g}_Central_Michigan",
  easternmichigan: "MI_college_{g}_Eastern_Michigan",
  kentstate: "OH_college_{g}_Kent_State",
  massachusetts: "MA_college_{g}_UMass_Amherst",
  miamioh: "OH_college_{g}_Miami_OH",
  ohio: "OH_college_{g}_Ohio_U",
  toledo: "OH_college_{g}_Toledo",
  westernmichigan: "MI_college_{g}_Western_Michigan",
};

const TFRRS_SCHOOL_NAMES = {
  akron: ["akron"],
  ballstate: ["ball state"],
  bowlinggreen: ["bowling green", "bowling green state"],
  buffalo: ["buffalo"],
  centralmichigan: ["central michigan"],
  easternmichigan: ["eastern michigan"],
  kentstate: ["kent state"],
  massachusetts: ["umass amherst", "umass", "massachusetts", "massachusetts amherst"],
  miamioh: ["miami oh", "miami (oh)", "miami (ohio)", "miami ohio", "miami"],
  ohio: ["ohio u", "ohio university", "ohio"],
  toledo: ["toledo"],
  westernmichigan: ["western michigan"],
};

function tfrrsSchoolId(teamName) {
  const key = nameKey(teamName);
  for (const [schoolId, names] of Object.entries(TFRRS_SCHOOL_NAMES)) {
    if (names.some((name) => key === nameKey(name))) return schoolId;
  }
  return null;
}

const XC_CHAMPIONSHIPS = [
  { year: 2026, url: "https://www.tfrrs.org/results/xc/28816/2026_MAC_Cross_Country_Championships" },
  { year: 2025, url: "https://www.tfrrs.org/results/xc/26951/2025_MAC_Cross_Country_Championships" },
];

function normalizeTfrrsYear(value) {
  const m = String(value ?? "").toUpperCase().trim().match(/^(FR|SO|JR|SR|GR)\b/);
  return m ? m[1] : undefined;
}

export async function importCrossCountry(ctx) {
  for (const championship of XC_CHAMPIONSHIPS) {
    const html = await fetchText(championship.url, { tfrrs: true });
    if (!html) {
      console.warn(`   ! xc ${championship.year}: championship results not readable`);
      continue;
    }
    const parsed = parseTfrrsXcResults(html);
    const season = String(championship.year);
    const teamStatsBySchool = new Map();
    const addTeamStat = (schoolId, key, value) => {
      if (!schoolId || value === undefined || value === null || !Number.isFinite(value)) return;
      if (!teamStatsBySchool.has(schoolId)) teamStatsBySchool.set(schoolId, {});
      teamStatsBySchool.get(schoolId)[key] = value;
    };
    for (const team of parsed.teams) {
      const schoolId = tfrrsSchoolId(team.teamName);
      if (!schoolId || !isMacMemberForSport(schoolId, "xc")) continue;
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
      addTeamBlock(ctx, { schoolId, sportId: "xc", season, stats });
    }

    let imported = 0;
    for (const row of parsed.individuals) {
      const schoolId = tfrrsSchoolId(row.teamName);
      if (!schoolId || !isMacMemberForSport(schoolId, "xc")) continue;
      const distanceKey = row.distanceMeters === 6000 ? "6k" : row.distanceMeters === 8000 ? "8k" : null;
      if (!distanceKey) continue;
      if (row.timeSeconds === undefined || row.timeSeconds === null) continue;
      const stats = {};
      if (row.place > 0) stats[`xc${distanceKey}Place`] = row.place;
      stats[`xc${distanceKey}Seconds`] = row.timeSeconds;
      if (row.score !== undefined) stats[`xc${distanceKey}Score`] = row.score;
      const position =
        row.gender === "women" ? "Women's Cross Country" : "Men's Cross Country";
      const player = upsertPlayer(ctx, {
        schoolId,
        sportId: "xc",
        name: row.name,
        season,
        stats,
        position,
        year: normalizeTfrrsYear(row.year),
      });
      if (player) imported += 1;
    }
    console.log(
      `   xc ${season} teams=${parsed.teams.length} individuals=${parsed.individuals.length} imported=${imported}`,
    );
  }

  // Rosters for every MAC cross country team, so athletes who did not run the
  // championship still appear without invented statistics.
  for (const [schoolId, slugTemplate] of Object.entries(TFRRS_SLUGS)) {
    for (const gender of ["m", "f"]) {
      const url = `https://www.tfrrs.org/teams/xc/${slugTemplate.replace("{g}", gender)}.html`;
      const html = await fetchText(url, { tfrrs: true });
      if (!html) continue;
      const parsed = parseTfrrsTeamPage(html);
      const position = gender === "f" ? "Women's Cross Country" : "Men's Cross Country";
      for (const athlete of parsed.roster) {
        upsertPlayer(ctx, {
          schoolId,
          sportId: "xc",
          name: athlete.name,
          matchName: athlete.name,
          position,
          year: normalizeTfrrsYear(athlete.year),
        });
      }
    }
  }
}

export async function importTrack(ctx) {
  let athletesWithMarks = 0;
  for (const [schoolId, slugTemplate] of Object.entries(TFRRS_SLUGS)) {
    for (const gender of ["m", "f"]) {
      if (!isMacMemberForSport(schoolId, "track")) continue;
      const url = `https://www.tfrrs.org/teams/tf/${slugTemplate.replace("{g}", gender)}.html`;
      const html = await fetchText(url, { tfrrs: true });
      if (!html) continue;
      const parsed = parseTfrrsTeamPage(html);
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
        });
      }
      if (!parsed.topQualifiersUrl) continue;
      const topHtml = await fetchText(parsed.topQualifiersUrl, { tfrrs: true });
      if (!topHtml) continue;
      const entries = parseTfrrsTopQualifiers(topHtml);
      let matched = 0;
      for (const entry of entries.values()) {
        if (!entry.name || Object.keys(entry.stats).length === 0) continue;
        const rosterEntry = entry.athleteId ? rosterNameById.get(entry.athleteId) : null;
        const player = upsertPlayer(ctx, {
          schoolId,
          sportId: "track",
          name: rosterEntry?.name || entry.name,
          matchName: rosterEntry?.name || entry.name,
          position,
          year: normalizeTfrrsYear(rosterEntry?.year || entry.year),
          stats: entry.stats,
        });
        if (player) matched += 1;
      }
      athletesWithMarks += matched;
      console.log(
        `   track ${schoolId.padEnd(16)} ${gender === "f" ? "women" : "men  "} roster=${String(parsed.roster.length).padStart(3)} marks=${String(matched).padStart(3)}`,
      );
    }
  }
  console.log(`   track athletes with current marks: ${athletesWithMarks}`);
}

/* ----------------------------------------------------------------- golf */

const GOLF_SCHOOL_TEAM_NAMES = {
  akron: ["akron"],
  ballstate: ["ball state"],
  bowlinggreen: ["bowling green", "bowling green state"],
  buffalo: ["buffalo"],
  centralmichigan: ["central michigan"],
  easternmichigan: ["eastern michigan"],
  kentstate: ["kent state"],
  massachusetts: ["umass", "massachusetts", "umass amherst"],
  miamioh: ["miami oh", "miami (oh)", "miami (ohio)", "miami ohio", "miami university"],
  ohio: ["ohio", "ohio university"],
  toledo: ["toledo"],
  westernmichigan: ["western michigan"],
};

function golfTeamMatchesSchool(teamName, schoolId) {
  const key = normalizeGolfName(teamName);
  const names = GOLF_SCHOOL_TEAM_NAMES[schoolId] || [];
  return names.some((name) => key === normalizeGolfName(name) || key === normalizeGolfName(name).replace(/ university$/, ""));
}

export async function importGolf(ctx) {
  for (const sportId of ["mgolf", "wgolf"]) {
    const path = sportId === "mgolf" ? "mens-golf" : "womens-golf";
    const pathFor = (host) =>
      host === "ohiobobcats.com"
        ? sportId === "mgolf"
          ? "mgolf"
          : "wgolf"
        : path;
    const season = "2026-27";
    for (const school of ctx.schools) {
      if (!isMacMemberForSport(school.id, sportId)) continue;
      let roster = new Map();
      try {
        roster = await ctx.fetchRosterFor(school.roster, sportId, season);
      } catch {
        roster = new Map();
      }
      // Add every roster athlete, even when the schedule has no results yet.
      for (const entry of roster.values()) {
        upsertPlayer(ctx, {
          schoolId: school.id,
          sportId,
          name: entry.name,
          position: entry.position || (sportId === "mgolf" ? "Men's Golf" : "Women's Golf"),
          year: entry.year,
          hometown: entry.hometown,
        });
      }
      const schedulePath = pathFor(school.roster);
      let scheduleHtml = await fetchText(`https://${school.roster}/sports/${schedulePath}/schedule`);
      if (!scheduleHtml || !/Golfstat|golfstat/i.test(scheduleHtml)) {
        const alt = await fetchText(`https://${school.roster}/sports/${schedulePath}/schedule/2026`);
        if (alt) scheduleHtml = alt;
      }
      if (!scheduleHtml) {
        console.log(`   ${sportId} ${school.id.padEnd(16)} roster=${String(roster.size).padStart(2)} schedule unreadable`);
        continue;
      }
      const events = parseSidearmGolfSchedule(scheduleHtml);
      const teamStats = summarizeGolfTeamSchedule(events);
      addTeamBlock(ctx, { schoolId: school.id, sportId, season, stats: teamStats });

      const tids = [];
      for (const event of events) {
        if (event.status !== "completed") continue;
        if (event.tid && !tids.includes(event.tid)) tids.push(event.tid);
      }
      const playerRows = [];
      for (const tid of tids.slice(0, 10)) {
        const leaderboardHtml = await fetchText(
          `https://results.golfstat.com/public/leaderboards/gsnav.cfm?pg=player&tid=${encodeURIComponent(tid)}`,
        );
        if (!leaderboardHtml) continue;
        const board = parseGolfstatLeaderboard(leaderboardHtml);
        for (const row of board.players) {
          if (row.total === null || !Number.isFinite(row.total)) continue;
          if (!golfTeamMatchesSchool(row.team, school.id)) continue;
          playerRows.push({
            ...row,
            eventId: tid,
            eventName: board.title || event.eventName || "",
          });
        }
      }
      let matchedPlayers = 0;
      if (playerRows.length > 0) {
        const summaries = summarizeGolfPlayers(playerRows);
        for (const [key, summary] of Object.entries(summaries)) {
          const stats = golfPlayerStatsToStatKeys(summary);
          if (Object.keys(stats).length === 0) continue;
          const rosterEntry = [...roster.values()].find(
            (entry) => normalizeGolfName(entry.name) === key,
          );
          const sourceRow = playerRows.find((row) => normalizeGolfName(row.name) === key);
          const displayName = rosterEntry?.name || sourceRow?.name;
          if (!displayName) continue;
          const player = upsertPlayer(ctx, {
            schoolId: school.id,
            sportId,
            name: displayName,
            matchName: displayName,
            stats,
            position: rosterEntry?.position || (sportId === "mgolf" ? "Men's Golf" : "Women's Golf"),
            year: rosterEntry?.year,
            hometown: rosterEntry?.hometown,
          });
          if (player) matchedPlayers += 1;
        }
      }
      console.log(
        `   ${sportId} ${school.id.padEnd(16)} roster=${String(roster.size).padStart(2)} events=${String(teamStats.golfEvents || 0).padStart(2)} tids=${tids.length} golfersWithStats=${matchedPlayers}`,
      );
    }
  }
}

function entryName(rosterEntry, fallback) {
  return rosterEntry?.name || fallback;
}

/* ---------------------------------------------------------------- rowing */

export async function importRowing(ctx) {
  for (const school of ctx.schools) {
    if (!isMacMemberForSport(school.id, "rowing")) continue;
    let roster = new Map();
    try {
      roster = await ctx.fetchRosterFor(school.roster, "rowing", "2026-27");
    } catch {
      roster = new Map();
    }
    for (const entry of roster.values()) {
      upsertPlayer(ctx, {
        schoolId: school.id,
        sportId: "rowing",
        name: entry.name,
        position: entry.position || "Rowing",
        year: entry.year,
        height: entry.height,
        hometown: entry.hometown,
      });
    }
    console.log(`   rowing ${school.id.padEnd(16)} roster=${roster.size}`);
  }
}


/* --------------------------------------------------------------- tennis */

const TENNIS_ARCHIVE = ["2026-27", "2025-26", "2024-25", "2023-24"];

export async function importTennis(ctx) {
  const tasks = [];
  for (const sportId of ["mten", "wten"]) {
    for (const school of ctx.schools) {
      if (!isMacMemberForSport(school.id, sportId)) continue;
      for (const season of TENNIS_ARCHIVE) {
        tasks.push({ sportId, school, season });
      }
    }
  }
  const results = await mapLimit(tasks, 4, async ({ sportId, school, season }) => {
    const path = sportId === "mten" ? "mens-tennis" : "womens-tennis";
    const html = await fetchText(`https://${school.roster}/sports/${path}/stats/${season}`);
    if (!html) return { sportId, school, season, entries: null };
    const entries = parseTennisSeason(html);
    await sleep(80);
    return { sportId, school, season, entries: entries.size > 0 ? entries : null };
  });
  let pages = 0;
  let matched = 0;
  for (const { sportId, school, season, entries } of results) {
    if (!entries) continue;
    pages += 1;
    for (const [key, entry] of entries.entries()) {
      if (!entry?.name || !entry.stats || Object.keys(entry.stats).length === 0) continue;
      const bioId = key.startsWith("bio:") ? key.slice(4) : undefined;
      const player = upsertPlayer(ctx, {
        schoolId: school.id,
        sportId,
        name: entry.name,
        bioId,
        season,
        stats: entry.stats,
        position: sportId === "mten" ? "Men's Tennis" : "Women's Tennis",
      });
      if (player) matched += 1;
    }
  }
  // Ensure every tennis affiliate/core school has its current roster even when
  // no cumulative stats page has been published yet.
  for (const sportId of ["mten", "wten"]) {
    for (const school of ctx.schools) {
      if (!isMacMemberForSport(school.id, sportId)) continue;
      let roster = new Map();
      try {
        roster = await ctx.fetchRosterFor(school.roster, sportId, "2026-27");
      } catch {
        roster = new Map();
      }
      for (const entry of roster.values()) {
        upsertPlayer(ctx, {
          schoolId: school.id,
          sportId,
          name: entry.name,
          position: entry.position || (sportId === "mten" ? "Men's Tennis" : "Women's Tennis"),
          year: entry.year,
          hometown: entry.hometown,
        });
      }
    }
  }
  console.log(`   tennis pages with stats=${pages} player-season matches=${matched}`);
}


/* ------------------------------------------------------ affiliate rosters */

/** Add affiliate-member rosters for their MAC sports (no invented stats). */
export async function importAffiliateRosters(ctx) {
  if (ctx.skipAffiliateRosters) return;
  let added = 0;
  for (const school of ctx.schools) {
    const sports = Array.isArray(school.sports) ? school.sports : [];
    for (const sportId of sports) {
      if (!isMacMemberForSport(school.id, sportId)) continue;
      let roster = new Map();
      try {
        roster = await ctx.fetchRosterFor(school.roster, sportId, CURRENT_SEASON[sportId] || "");
      } catch {
        roster = new Map();
      }
      if (roster.size === 0) continue;
      for (const entry of roster.values()) {
        upsertPlayer(ctx, {
          schoolId: school.id,
          sportId,
          name: entry.name,
          position: entry.position || sportId,
          year: entry.year,
          height: entry.height,
          weight: entry.weight,
          hometown: entry.hometown,
          previousSchool: entry.previousSchool,
          imageUrl: entry.imageUrl,
          number: entry.number,
        });
        added += 1;
      }
      console.log(`   affiliate ${sportId.padEnd(8)} ${school.id.padEnd(16)} roster=${roster.size}`);
    }
  }
  console.log(`   affiliate roster rows processed: ${added}`);
}

/** Run every supplemental importer and return a short summary. */
export async function importSupplementalSports(ctx) {
  console.log("\n== Supplemental MAC sports (SwimCloud, Road to Nationals, TFRRS, Golfstat)");
  const started = Date.now();
  if (!ctx.skipGymnastics) await importGymnastics(ctx);
  await importSwimming(ctx);
  if (!ctx.skipTrack) await importTrack(ctx);
  if (!ctx.skipCrossCountry) await importCrossCountry(ctx);
  if (!ctx.skipTennis) await importTennis(ctx);
  if (!ctx.skipGolf) await importGolf(ctx);
  if (!ctx.skipRowing) await importRowing(ctx);
  await importAffiliateRosters(ctx);
  console.log(`   supplemental imports finished in ${Math.round((Date.now() - started) / 1000)}s`);
}
