#!/usr/bin/env node
/**
 * Regenerates client/src/data/macRivalryHistory.ts.
 *
 *   npm run fetch:rivalries
 *
 * Source: each school's Sidearm sport season archive,
 * https://<host>/sports/<sport>/schedule/<year> (membership of the schedule
 * path to sport ids is in SPORT_PATHS; football is configured today). Every
 * season page embeds its whole schedule as __NUXT_DATA__, so each game carries
 * the date, both scores, the venue and whether the school was home, away or
 * neutral. The generated file records the sport id and source URL for every
 * archive series in `rivalryHistoryMeta`.
 *
 * Nothing is estimated. A season with no page, or a season in which the two
 * schools did not meet, simply has no row.
 *
 * The Michigan MAC Trophy only exists from 2005, so that three-way series is
 * collected from 2005 onwards even though the CMU-WMU series itself is older.
 *
 * Games played before a school's online archive begins, or missing from an
 * incomplete archive, come from SEED_GAMES below and from
 * scripts/rivalry-seeds.json, which records the published series results in
 * the UMass, Youngstown State and Marshall record books and Miami's official
 * opponent history. The 18 non-conference football rivalries use the same
 * archive rows, including the older Sidearm schedule pages at hornetsports.com.
 *
 * Pass --only=<rivalry-id> to refresh one rivalry and keep the other rows as
 * they are, e.g. node scripts/fetch-rivalry-history.mjs --only=flagship-cup
 * Every rivalry still keeps its verified all-time totals and source URLs in
 * macRivalries.ts; archive rows add the game-by-game results in the details.
 */

import { writeFile } from "node:fs/promises";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";

const OUT = path.resolve("client/src/data/macRivalryHistory.ts");
const CACHE_DIR = path.resolve("scripts/.rivalry-cache");
const SEED_FILE = path.resolve("scripts/rivalry-seeds.json");
const UMASS_RECORD_BOOK_URL = "https://umassathletics.com/documents/download/2026/6/18/2026_Football_RecordBook.pdf";
const YSU_RECORD_BOOK_URL = "https://ysusports.com/documents/download/2026/7/24/2026_YSU_Football_Record_Book.pdf";
const MARSHALL_RECORD_BOOK_URL = "https://herdzone.com/documents/download/2026/7/31/2026_Marshall_Football_Record_Book.pdf";
const MIAMI_CINCY_HISTORY_URL = "https://miamiredhawks.com/sports/football/opponent-history/university-of-cincinnati/32";
const CMU_EMU_HISTORY_URL = "https://cmuchippewas.com/sports/football/opponent-history/eastern-michigan/4";
const BALL_SAC_HISTORY_URL = "https://ballstatesports.com/sports/football/opponent-history/sacramento-state/317";
const CONCURRENCY = 6;
const LAST_SEASON = new Date().getFullYear();
const DEFAULT_SPORT_ID = "football";

/** Sidearm schedule path for each sport supported by this importer. */
const SPORT_PATHS = {
  football: "/sports/football/schedule",
};

function sportOf(rivalry) {
  return rivalry.sportId ?? DEFAULT_SPORT_ID;
}

function scheduleUrl(host, sportId) {
  const sportPath = SPORT_PATHS[sportId];
  if (!sportPath) throw new Error(`Unsupported sport for rivalry archive: ${sportId}`);
  return `https://${host}${sportPath}`;
}

const HOSTS = {
  ballstate: "ballstatesports.com",
  toledo: "utrockets.com",
  bowlinggreen: "bgsufalcons.com",
  miamioh: "miamiredhawks.com",
  akron: "gozips.com",
  centralmichigan: "cmuchippewas.com",
  westernmichigan: "wmubroncos.com",
  easternmichigan: "emueagles.com",
  kentstate: "kentstatesports.com",
  buffalo: "ubbulls.com",
  massachusetts: "umassathletics.com",
  marshall: "herdzone.com",
  sacramentostate: "hornetsports.com",
};

// name on the opponent's schedule -> app school id
const OPPONENTS = {
  "ball st": "ballstate",
  "ball state": "ballstate",
  "bowling green": "bowlinggreen",
  "bowling green state": "bowlinggreen",
  "bowling green state university": "bowlinggreen",
  "kent state": "kentstate",
  "akron": "akron",
  "miami (oh)": "miamioh",
  "miami (ohio)": "miamioh",
  "miami": "miamioh",
  "ohio": "ohio",
  "toledo": "toledo",
  "central michigan": "centralmichigan",
  "western michigan": "westernmichigan",
  "eastern michigan": "easternmichigan",
  "buffalo": "buffalo",
  "university at buffalo": "buffalo",
  "massachusetts": "massachusetts",
  "massachusetts amherst": "massachusetts",
  "umass": "massachusetts",
  "boston college": "boston-college",
  "boston college eagles": "boston-college",
  "uconn": "connecticut",
  "connecticut": "connecticut",
  "cincinnati": "cincinnati",
  "youngstown state": "youngstownstate",
  "marshall": "marshall",
  "indiana state": "indiana-state",
  "northern illinois": "northernillinois",
  "niu": "northernillinois",
  "new hampshire": "new-hampshire",
  "maine": "maine",
  "rhode island": "rhode-island",
  "holy cross": "holy-cross",
  "uc davis": "uc-davis",
  "cal poly": "cal-poly",
  "sacramento state": "sacramentostate",
  "sacramento st": "sacramentostate",
};

const RIVALRIES = [
  {
    id: "anniversary-award",
    sportId: "football",
    teams: ["bowlinggreen", "kentstate"],
    hosts: ["bowlinggreen", "kentstate"],
    from: 1920,
  },
  {
    id: "battle-of-i75",
    sportId: "football",
    teams: ["toledo", "bowlinggreen"],
    // Bowling Green's archive fills seasons where Toledo's page omits the game
    // (2016, for example), so both sides are read.
    hosts: ["toledo", "bowlinggreen"],
    from: 1919,
  },
  {
    id: "battle-of-the-bricks",
    sportId: "football",
    teams: ["miamioh", "ohio"],
    host: "miamioh",
    from: 1908,
  },
  {
    // Flagship Cup. UMass's online archive starts in 1996 and Buffalo's in
    // 2010, so earlier seasons and the pre-1996 meetings come from SEED_GAMES.
    // UMass is read first because its rows carry the game location.
    id: "flagship-cup",
    sportId: "football",
    teams: ["buffalo", "massachusetts"],
    hosts: ["massachusetts", "buffalo"],
    from: 1964,
    hostFrom: { massachusetts: 1996, buffalo: 2010 },
  },
  {
    id: "wagon-wheel",
    sportId: "football",
    teams: ["akron", "kentstate"],
    hosts: ["akron", "kentstate"],
    from: 1923,
  },
  {
    // Red Bird Rivalry. The Bronze Stalk belongs to Ball State-Northern
    // Illinois, and Northern Illinois is not one of the app's schools.
    id: "red-bird-rivalry",
    sportId: "football",
    teams: ["ballstate", "miamioh"],
    hosts: ["ballstate", "miamioh"],
    from: 1931,
  },
  {
    id: "victory-cannon",
    sportId: "football",
    teams: ["centralmichigan", "westernmichigan"],
    host: "centralmichigan",
    from: 1907,
  },
  {
    id: "michigan-mac",
    sportId: "football",
    teams: ["centralmichigan", "westernmichigan", "easternmichigan"],
    hosts: ["centralmichigan", "westernmichigan", "easternmichigan"],
    from: 2005,
  },
  {
    // CMU-Eastern Michigan predates CMU's online archive. All 104 meetings
    // come from CMU's official opponent history in scripts/rivalry-seeds.json;
    // the recent archive seasons supply source metadata and cross-checks.
    id: "central-michigan-eastern-michigan",
    sportId: "football",
    teams: ["centralmichigan", "easternmichigan"],
    host: "centralmichigan",
    from: 1902,
    hostFrom: { centralmichigan: 2005 },
    seedSourceUrl: CMU_EMU_HISTORY_URL,
  },
  {
    // Ball State's 2026 schedule archive omits the Sacramento State game, so
    // the first meeting comes from Ball State's official opponent history.
    id: "ball-sac-rivalry",
    sportId: "football",
    teams: ["ballstate", "sacramentostate"],
    host: "ballstate",
    from: 2026,
    seedSourceUrl: BALL_SAC_HISTORY_URL,
  },
  // Non-conference football rivalries. Games missing from an online archive
  // come from scripts/rivalry-seeds.json. sameSeasonMeetings lists seasons
  // with two real meetings, where deduplication must use the game date.
  {
    id: "battle-for-the-bay-state",
    sportId: "football",
    teams: ["massachusetts", "boston-college"],
    host: "massachusetts",
    from: 1901,
    hostFrom: { massachusetts: 1996 },
    seedSourceUrl: UMASS_RECORD_BOOK_URL,
  },
  {
    id: "minuteman-musket",
    sportId: "football",
    teams: ["massachusetts", "connecticut"],
    host: "massachusetts",
    from: 1897,
    hostFrom: { massachusetts: 1996 },
    seedSourceUrl: UMASS_RECORD_BOOK_URL,
    sameSeasonMeetings: ["1998"],
  },
  {
    id: "victory-bell",
    sportId: "football",
    teams: ["miamioh", "cincinnati"],
    host: "miamioh",
    from: 1888,
    seedSourceUrl: MIAMI_CINCY_HISTORY_URL,
    sameSeasonMeetings: ["1893", "1897"],
  },
  {
    id: "akron-youngstown-state",
    sportId: "football",
    teams: ["akron", "youngstownstate"],
    host: "akron",
    from: 1940,
    seedSourceUrl: YSU_RECORD_BOOK_URL,
  },
  {
    id: "kent-state-youngstown-state",
    sportId: "football",
    teams: ["kentstate", "youngstownstate"],
    host: "kentstate",
    from: 1947,
    seedSourceUrl: YSU_RECORD_BOOK_URL,
  },
  {
    id: "bowling-green-marshall",
    sportId: "football",
    teams: ["bowlinggreen", "marshall"],
    // Marshall's archive has gaps in the 1960s and 1970s; Bowling Green's
    // archive fills them. The record book seeds settle conflicting dates.
    hosts: ["bowlinggreen", "marshall"],
    from: 1954,
    seedSourceUrl: MARSHALL_RECORD_BOOK_URL,
  },
  {
    id: "ball-state-indiana-state",
    sportId: "football",
    teams: ["ballstate", "indiana-state"],
    host: "ballstate",
    from: 1924,
  },
  {
    id: "ball-state-northern-illinois",
    sportId: "football",
    teams: ["ballstate", "northernillinois"],
    host: "ballstate",
    from: 1941,
  },
  {
    id: "miami-marshall",
    sportId: "football",
    teams: ["miamioh", "marshall"],
    // Miami's archive starts in 1888 and has every season of this series.
    hosts: ["miamioh", "marshall"],
    from: 1905,
  },
  {
    id: "ohio-marshall",
    sportId: "football",
    teams: ["ohio", "marshall"],
    host: "marshall",
    from: 1905,
    seedSourceUrl: MARSHALL_RECORD_BOOK_URL,
  },
  {
    id: "toledo-marshall",
    sportId: "football",
    teams: ["toledo", "marshall"],
    // Toledo's archive fills the seasons missing from Marshall's page.
    hosts: ["toledo", "marshall"],
    from: 1938,
    seedSourceUrl: MARSHALL_RECORD_BOOK_URL,
  },
  {
    id: "western-michigan-marshall",
    sportId: "football",
    teams: ["westernmichigan", "marshall"],
    host: "marshall",
    from: 1954,
    seedSourceUrl: MARSHALL_RECORD_BOOK_URL,
    sameSeasonMeetings: ["1999", "2000"],
  },
  {
    id: "umass-new-hampshire",
    sportId: "football",
    teams: ["massachusetts", "new-hampshire"],
    host: "massachusetts",
    from: 1897,
    hostFrom: { massachusetts: 1996 },
    seedSourceUrl: UMASS_RECORD_BOOK_URL,
    sameSeasonMeetings: ["2006"],
  },
  {
    id: "umass-maine",
    sportId: "football",
    teams: ["massachusetts", "maine"],
    host: "massachusetts",
    from: 1909,
    hostFrom: { massachusetts: 1996 },
    seedSourceUrl: UMASS_RECORD_BOOK_URL,
    sameSeasonMeetings: ["1945"],
  },
  {
    id: "umass-rhode-island",
    sportId: "football",
    teams: ["massachusetts", "rhode-island"],
    host: "massachusetts",
    from: 1903,
    hostFrom: { massachusetts: 1996 },
    seedSourceUrl: UMASS_RECORD_BOOK_URL,
  },
  {
    id: "umass-holy-cross",
    sportId: "football",
    teams: ["massachusetts", "holy-cross"],
    host: "massachusetts",
    from: 1897,
    hostFrom: { massachusetts: 1996 },
    seedSourceUrl: UMASS_RECORD_BOOK_URL,
  },
  {
    id: "causeway-classic",
    sportId: "football",
    teams: ["sacramentostate", "uc-davis"],
    host: "sacramentostate",
    from: 1954,
    sameSeasonMeetings: ["1988"],
  },
  {
    id: "sacramento-state-cal-poly",
    sportId: "football",
    teams: ["sacramentostate", "cal-poly"],
    host: "sacramentostate",
    from: 1967,
  },
];

let FILE_SEEDS = {};
try {
  FILE_SEEDS = JSON.parse(await readFile(SEED_FILE, "utf8"));
} catch {
  FILE_SEEDS = {};
}

/**
 * Meetings played before the schools' online schedule archives reach. Taken
 * from the schools' published all-time series records (UMass and Buffalo
 * athletics) and cross-checked with Winsipedia.
 */
const SEED_GAMES = {
  "flagship-cup": [
    { season: "1995", date: "1995-10-14", homeTeamId: "buffalo", awayTeamId: "massachusetts", homeScore: 9, awayScore: 33, location: "Buffalo, N.Y." },
    { season: "1970", date: "1970-10-03", homeTeamId: "buffalo", awayTeamId: "massachusetts", homeScore: 16, awayScore: 13, location: "Buffalo, N.Y." },
    { season: "1969", date: "1969-09-27", homeTeamId: "massachusetts", awayTeamId: "buffalo", homeScore: 6, awayScore: 16, location: "Amherst, Mass." },
    { season: "1968", date: "1968-09-28", homeTeamId: "buffalo", awayTeamId: "massachusetts", homeScore: 23, awayScore: 0, location: "Buffalo, N.Y." },
    { season: "1965", date: "1965-10-02", homeTeamId: "massachusetts", awayTeamId: "buffalo", homeScore: 6, awayScore: 18, location: "Amherst, Mass." },
    { season: "1964", date: "1964-10-03", homeTeamId: "buffalo", awayTeamId: "massachusetts", homeScore: 22, awayScore: 24, location: "Buffalo, N.Y." },
  ],
};

function hostList(rivalry) {
  return rivalry.hosts ?? [rivalry.host];
}

function hostKey(sportId, host) {
  return `${sportId}:${host}`;
}

/**
 * Every sport/host/season any rivalry needs, so nothing is fetched twice and
 * two sports on the same host never share a cache entry.
 */
function seasonsByHost(rivalries) {
  const wanted = new Map();
  for (const rivalry of rivalries) {
    const sportId = sportOf(rivalry);
    scheduleUrl(HOSTS[hostList(rivalry)[0]], sportId);
    for (const host of hostList(rivalry)) {
      const key = hostKey(sportId, host);
      let entry = wanted.get(key);
      if (!entry) {
        entry = { sportId, host, years: new Set() };
        wanted.set(key, entry);
      }
      const start = rivalry.hostFrom?.[host] ?? rivalry.from;
      for (let year = start; year <= LAST_SEASON; year += 1) entry.years.add(year);
    }
  }
  return wanted;
}

function parseNuxtPayload(html) {
  const match = String(html || "").match(/id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!match) return null;
  try {
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}

/** Nuxt serializes state as a flat array in which integers index other entries. */
function resolvePayload(array, value, depth = 0) {
  if (depth > 14) return undefined;
  if (typeof value === "number" && Number.isInteger(value) && value >= 0 && value < array.length) {
    const target = array[value];
    if (Array.isArray(target)) return target.map((entry) => resolvePayload(array, entry, depth + 1));
    if (target && typeof target === "object") {
      const resolved = {};
      for (const [key, entry] of Object.entries(target)) {
        resolved[key] = resolvePayload(array, entry, depth + 1);
      }
      return resolved;
    }
    return target;
  }
  return value;
}

/**
 * Sidearm sites name the same opponent differently ("Toledo", "University of
 * Toledo", "Miami University (OH)"), so reduce each spelling to the form the
 * lookup table uses before matching.
 */
function normalizeOpponentName(raw) {
  let name = String(raw || "").toLowerCase().replace(/\./g, "").trim();
  name = name.replace(/^university of /, "").replace(/^the /, "");
  if (name === "miami university (oh)" || name === "miami university oh") name = "miami (oh)";
  else if (name === "miami university") name = "miami (oh)";
  name = name.replace(/ university$/, "");
  return name.replace(/\s+/g, " ").trim();
}

const MONTHS = {
  Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6,
  Jul: 7, Aug: 8, Sep: 9, Sept: 9, Oct: 10, Nov: 11, Dec: 12,
};

function stripTags(raw) {
  return String(raw || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Old Sidearm schedule page, used by schools that have not moved to Nuxt. */
function parseLegacyScheduleGames(html, hostSchoolId, year) {
  const blocks = String(html || "").split(/(?=<li class="sidearm-schedule-game )/).slice(1);
  const games = [];
  for (const block of blocks) {
    const classMatch = block.match(/^<li class="([^"]*)"/);
    if (!classMatch) continue;
    const className = classMatch[1];
    const dateMatch = block.match(/opponent-date[^>]*>\s*<span>([A-Z][a-z]{2,3})\.?\s+(\d+)/);
    const nameMatch = block.match(/opponent-name[^>]*>([\s\S]*?)<\/div>/);
    if (!dateMatch || !nameMatch) continue;
    const opponentRaw = stripTags(nameMatch[1]).replace(/^#\d+\s*/, "");
    const opponentName = normalizeOpponentName(opponentRaw);
    const opponentId = OPPONENTS[opponentName];
    if (!opponentId || opponentId === hostSchoolId) continue;
    const resultMatch = block.match(/sidearm-schedule-game-result[^>]*>([\s\S]*?)<\/div>/);
    if (!resultMatch) continue;
    const scoreMatch = stripTags(resultMatch[1]).match(/\b([WLT])\s*,?\s*(\d+)\s*[-–]\s*(\d+)\b/);
    if (!scoreMatch) continue;
    const month = MONTHS[dateMatch[1]];
    if (!month) continue;
    const date = `${year}-${String(month).padStart(2, "0")}-${String(Number(dateMatch[2])).padStart(2, "0")}`;
    const neutral = /sidearm-schedule-neutral/.test(className);
    const away = /sidearm-schedule-away-game/.test(className);
    const homeSide = neutral ? false : !away;
    const teamScore = Number(scoreMatch[2]);
    const opponentScore = Number(scoreMatch[3]);
    const locationMatch = block.match(/sidearm-schedule-game-location[^>]*>\s*(?:<span>([\s\S]*?)<\/span>)?/);
    const location = locationMatch && locationMatch[1] ? stripTags(locationMatch[1]) : undefined;
    games.push({
      season: String(year),
      date,
      homeTeamId: homeSide ? hostSchoolId : opponentId,
      awayTeamId: homeSide ? opponentId : hostSchoolId,
      homeScore: homeSide ? teamScore : opponentScore,
      awayScore: homeSide ? opponentScore : teamScore,
      location: location || undefined,
      neutral,
    });
  }
  return games;
}

function score(raw) {
  if (raw === null || raw === undefined) return undefined;
  const text = String(raw).trim();
  if (!/^\d+$/.test(text)) return undefined;
  return Number(text);
}

/** One season's games from one school's perspective. */
function parseSeasonGames(html, hostSchoolId) {
  const payload = parseNuxtPayload(html);
  if (!payload) return [];
  const games = [];
  payload.forEach((entry, index) => {
    if (!entry || typeof entry !== "object" || entry.opponent === undefined || !entry.date) return;
    const game = resolvePayload(payload, index);
    if (!game || !game.opponent?.title || !game.date) return;
    const opponentName = normalizeOpponentName(game.opponent.title);
    // Miami (FL) is a different school from Miami (OH), even when a page shows
    // it as plain "Miami".
    if (/^miami\b/.test(opponentName) && /\((fl|fla|florida)\)/.test(opponentName)) return;
    // A bare "Miami" is Miami (OH) only when the opponent link points at the
    // RedHawks site; otherwise it is Miami (FL) and belongs to no MAC series.
    if (opponentName === "miami") {
      const site = String(game.opponent.website ?? "").toLowerCase();
      if (!site.includes("miamiredhawks")) return;
    }
    const opponentId = OPPONENTS[opponentName];
    if (!opponentId || opponentId === hostSchoolId) return;
    const teamScore = score(game.result?.team_score);
    const opponentScore = score(game.result?.opponent_score);
    // Skip future or canceled games that have no final score yet.
    if (teamScore === undefined || opponentScore === undefined) return;
    const indicator = String(game.location_indicator || "").toUpperCase();
    const neutral = indicator === "N";
    const hostHome = neutral ? false : indicator !== "A";
    games.push({
      season: String(game.date).slice(0, 4),
      date: String(game.date).slice(0, 10),
      homeTeamId: hostHome ? hostSchoolId : opponentId,
      awayTeamId: hostHome ? opponentId : hostSchoolId,
      homeScore: hostHome ? teamScore : opponentScore,
      awayScore: hostHome ? opponentScore : teamScore,
      location: typeof game.location === "string" ? game.location : undefined,
      neutral,
    });
  });
  return games;
}

async function fetchSeason(host, year, sportId) {
  const hostId = Object.keys(HOSTS).find((id) => HOSTS[id] === host);
  if (!hostId) throw new Error(`Unknown host ${host}`);
  const baseUrl = scheduleUrl(host, sportId);
  await mkdir(CACHE_DIR, { recursive: true });
  const cachePath = path.join(CACHE_DIR, `${host}-${sportId}-${year}.json`);
  try {
    const cached = await readFile(cachePath, "utf8");
    return JSON.parse(cached);
  } catch {
    /* not cached yet */
  }
  let html = null;
  for (let attempt = 0; attempt < 3 && html === null; attempt += 1) {
    try {
      const response = await fetch(`${baseUrl}/${year}`, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; MAC-app-data/1.0)" },
        signal: AbortSignal.timeout(25000),
      });
      if (response.ok) html = await response.text();
      else if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
    } catch {
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
    }
  }
  const games = html === null
    ? []
    : parseNuxtPayload(html)
      ? parseSeasonGames(html, hostId)
      : parseLegacyScheduleGames(html, hostId, year);
  await writeFile(cachePath, JSON.stringify(games));
  return games;
}

async function fetchAll(rivalries) {
  const wanted = seasonsByHost(rivalries);
  const jobs = [];
  for (const [key, entry] of wanted) {
    for (const year of entry.years) jobs.push({ key, sportId: entry.sportId, host: entry.host, year });
  }
  jobs.sort((a, b) => b.year - a.year);

  let done = 0;
  const results = new Map(); // "sport:host" -> games[]
  for (const key of wanted.keys()) results.set(key, []);

  const total = jobs.length;
  const workers = Array.from({ length: CONCURRENCY }, async () => {
    while (jobs.length) {
      const job = jobs.shift();
      const games = await fetchSeason(HOSTS[job.host], job.year, job.sportId);
      results.get(job.key).push(...games);
      done += 1;
      if (done % 40 === 0) process.stdout.write(`  ${done}/${total} seasons\n`);
    }
  });
  await Promise.all(workers);
  return results;
}

function buildHistory(results, rivalries) {
  const history = {};
  for (const rivalry of rivalries) {
    const seen = new Set();
    const rows = [];
    const multiSeasons = new Set((rivalry.sameSeasonMeetings ?? []).map(String));
    const add = (game) => {
      if (Number(game.season) < rivalry.from) return;
      if (!rivalry.teams.includes(game.homeTeamId) || !rivalry.teams.includes(game.awayTeamId)) return;
      // Unplayed, future or canceled games have no place in a results archive.
      if (game.homeScore === undefined || game.awayScore === undefined) return;
      const pair = [game.homeTeamId, game.awayTeamId].sort().join("|");
      // Normally one meeting per season; a few series have real doubleheaders
      // (UMass and UConn played twice in 1998), where the date distinguishes them.
      const key = multiSeasons.has(String(game.season))
        ? `${game.date ?? game.season}|${pair}`
        : `${game.season}|${pair}`;
      if (seen.has(key)) return;
      seen.add(key);
      rows.push(game);
    };
    for (const game of [...(SEED_GAMES[rivalry.id] ?? []), ...(FILE_SEEDS[rivalry.id] ?? [])]) add(game);
    const sportId = sportOf(rivalry);
    for (const host of hostList(rivalry)) {
      for (const game of results.get(hostKey(sportId, host)) ?? []) add(game);
    }
    rows.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    history[rivalry.id] = rows;
  }
  return history;
}

function renderBlocks(history) {
  const blocks = new Map();
  for (const [id, rows] of Object.entries(history)) {
    const block = [`  "${id}": [`];
    for (const row of rows) {
      const parts = [
        `season: "${row.season}"`,
        `date: "${row.date}"`,
        `homeTeamId: "${row.homeTeamId}"`,
        `awayTeamId: "${row.awayTeamId}"`,
      ];
      if (row.homeScore !== undefined) parts.push(`homeScore: ${row.homeScore}`);
      if (row.awayScore !== undefined) parts.push(`awayScore: ${row.awayScore}`);
      if (row.location) parts.push(`location: ${JSON.stringify(row.location)}`);
      if (row.neutral) parts.push("neutral: true");
      if (row.winnerTeamId) parts.push(`winnerTeamId: ${JSON.stringify(row.winnerTeamId)}`);
      if (row.note) parts.push(`note: ${JSON.stringify(row.note)}`);
      block.push(`    { ${parts.join(", ")} },`);
    }
    block.push("  ],");
    blocks.set(id, block);
  }
  return blocks;
}

function renderMeta(rivalries) {
  const uniqueSort = (values) => [...new Set(values)].sort();
  const lines = [
    "/** Sport and source archive for a generated game-history series. */",
    "export interface RivalryHistoryMeta {",
    "  sportId: string;",
    "  sourceUrls: string[];",
    "}",
    "",
    "export const rivalryHistoryMeta: Record<string, RivalryHistoryMeta> = {",
  ];
  for (const rivalry of rivalries) {
    const sportId = sportOf(rivalry);
    const sourceUrls = uniqueSort([
      ...hostList(rivalry).map((host) => `${scheduleUrl(HOSTS[host], sportId)}/`),
      ...(rivalry.seedSourceUrl ? [rivalry.seedSourceUrl] : []),
    ]);
    lines.push(`  "${rivalry.id}": {`);
    lines.push(`    sportId: "${sportId}",`);
    lines.push("    sourceUrls: [");
    for (const url of sourceUrls) lines.push(`      "${url}",`);
    lines.push("    ],");
    lines.push("  },");
  }
  lines.push("};");
  return lines;
}

function render(history, rivalries) {
  const lines = [
    "// AUTO-GENERATED by scripts/fetch-rivalry-history.mjs — do not edit by hand.",
    "//",
    "// One row per meeting, newest first, taken from each school's Sidearm sport",
    "// season archive. Football is the configured sport today",
    "// (/sports/football/schedule/<year>); sportId and archive source URLs are",
    "// stored in rivalryHistoryMeta below. Scores, dates and venues are as",
    "// published; a season with no data has no row. Games from before a school's",
    "// online archive starts come from the seeded series records in the script",
    "// and scripts/rivalry-seeds.json (published record-book and opponent-history rows).",
    "// Every rivalry's verified all-time total and source URLs live in macRivalries.ts.",
    "",
    "/** One meeting between two schools. */",
    "export interface RivalryGame {",
    "  /** Season the game belongs to, e.g. \"2026\". */",
    "  season: string;",
    "  /** Game date, YYYY-MM-DD. */",
    "  date: string;",
    "  homeTeamId: string;",
    "  awayTeamId: string;",
    "  homeScore?: number;",
    "  awayScore?: number;",
    "  /** City and state as published, or the stadium name for older games. */",
    "  location?: string;",
    "  /** True when the game was played at a neutral site. */",
    "  neutral?: boolean;",
    "  /** Official winner when a forfeit overrides the on-field score. */",
    "  winnerTeamId?: string;",
    "  /** Short note for an unusual result, e.g. a forfeit. */",
    "  note?: string;",
    "}",
    "",
    "export const macRivalryHistory: Record<string, RivalryGame[]> = {",
  ];
  for (const block of renderBlocks(history).values()) lines.push(...block);
  lines.push("};");
  lines.push("");
  lines.push(...renderMeta(rivalries));
  lines.push("");
  return lines.join("\n");
}

/**
 * Replace the given rivalry blocks inside the existing generated file and keep
 * every other row exactly as it is. Used with --only=.
 */
function mergeIntoExisting(existing, history, rivalries) {
  const pending = renderBlocks(history);
  const metaLines = renderMeta(rivalries);
  const lines = existing.split("\n");
  const out = [];
  let metaWritten = false;
  let i = 0;
  while (i < lines.length) {
    // Drop any existing metadata interface copies; renderMeta writes one fresh
    // comment + interface + map.
    if (lines[i].startsWith("/** Sport and source archive for a generated game-history series. */")) {
      let next = i;
      while (next < lines.length && !lines[next].startsWith("export const rivalryHistoryMeta")) next += 1;
      if (next < lines.length) {
        i = next;
        continue;
      }
    }
    // Replace the metadata map with the complete configured map. The importer
    // always knows every rivalry, even during a --only refresh.
    if (lines[i].startsWith("export const rivalryHistoryMeta")) {
      let end = i + 1;
      while (end < lines.length && lines[end] !== "};") end += 1;
      out.push(...metaLines);
      metaWritten = true;
      i = end < lines.length ? end + 1 : lines.length;
      continue;
    }
    const start = lines[i].match(/^  "([^"]+)": \[$/);
    if (start) {
      let end = i + 1;
      while (end < lines.length && lines[end] !== "  ],") end += 1;
      if (end < lines.length) {
        const id = start[1];
        if (pending.has(id)) {
          out.push(...pending.get(id));
          pending.delete(id);
        } else {
          out.push(...lines.slice(i, end + 1));
        }
        i = end + 1;
        continue;
      }
    }
    if (lines[i] === "};" && !metaWritten && i + 1 >= lines.length) {
      out.push(...lines.slice(i));
      out.push("", ...metaLines, "");
      pending.clear();
      metaWritten = true;
      break;
    }
    if (lines[i] === "};" && pending.size > 0) {
      for (const block of pending.values()) out.push(...block);
      pending.clear();
    }
    out.push(lines[i]);
    i += 1;
  }
  if (pending.size > 0) {
    throw new Error(`Could not add ${[...pending.keys()].join(", ")} to ${OUT}`);
  }
  if (!metaWritten) throw new Error("Could not update rivalryHistoryMeta");
  return out.join("\n");
}

function requestedRivalries() {
  const flag = process.argv.slice(2).find((arg) => arg.startsWith("--only="));
  if (!flag) return { rivalries: RIVALRIES, only: false };
  const wanted = flag
    .slice("--only=".length)
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  const rivalries = RIVALRIES.filter((rivalry) => wanted.includes(rivalry.id));
  const missing = wanted.filter((id) => !rivalries.some((rivalry) => rivalry.id === id));
  if (missing.length > 0 || rivalries.length === 0) {
    throw new Error(`Unknown --only rivalry id: ${missing.join(", ") || "(none)"}`);
  }
  return { rivalries, only: true };
}

async function main() {
  const { rivalries, only } = requestedRivalries();
  console.log("Fetching rivalry seasons from the school archives…");
  const results = await fetchAll(rivalries);
  const history = buildHistory(results, rivalries);
  for (const [id, rows] of Object.entries(history)) {
    console.log(`  ${id}: ${rows.length} meetings (${rows.at(-1)?.season ?? "?"}–${rows[0]?.season ?? "?"})`);
  }
  if (only) {
    const existing = await readFile(OUT, "utf8");
    await writeFile(OUT, mergeIntoExisting(existing, history, RIVALRIES));
  } else {
    await writeFile(OUT, render(history, RIVALRIES));
  }
  console.log(`Wrote ${OUT}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
