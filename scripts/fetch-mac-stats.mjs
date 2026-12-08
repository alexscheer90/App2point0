#!/usr/bin/env node
/**
 * Regenerates client/src/data/macTeamStats.ts and client/src/data/macPlayers.ts.
 *
 *   npm run fetch:stats
 *
 * Sources
 *   - NCAA (https://ncaa-api.henrygd.me, MIT): conference standings, team stat
 *     leaderboards, individual stat leaderboards for the current and past seasons.
 *   - Each school's own Sidearm athletics site: the current roster page, which is
 *     where jersey numbers, heights, weights, academic year, hometown, last school
 *     and headshots come from. Those fields are not published by the NCAA feeds.
 *
 * Career stats come from the previous seasons' NCAA individual leaderboards, so a
 * player only has a season listed when they appeared on that season's national
 * leaderboard. Nothing is estimated: a season with no data is simply absent.
 *
 * MAC membership for 2026: Northern Illinois has left and Sacramento State is a
 * football-only affiliate, so Sacramento State is only looked up for football.
 */

import { writeFile } from "node:fs/promises";
import path from "node:path";

const BASE = "https://ncaa-api.henrygd.me";
const REQUEST_GAP_MS = 240;
const ROSTER_GAP_MS = 350;
const OUT_TEAM_STATS = path.resolve("client/src/data/macTeamStats.ts");
const OUT_PLAYERS = path.resolve("client/src/data/macPlayers.ts");

// ncaa.com prints shortened school names; map them onto the app's school ids.
// `roster` is the school's athletics host, `sports` limits affiliate members to
// the sports they actually compete in the MAC.
const SCHOOLS = [
  { id: "akron", names: ["akron"], roster: "gozips.com" },
  { id: "ballstate", names: ["ball st", "ball state"], roster: "ballstatesports.com" },
  { id: "bowlinggreen", names: ["bowling green", "bowling green st"], roster: "bgsufalcons.com" },
  { id: "buffalo", names: ["buffalo"], roster: "ubbulls.com" },
  { id: "centralmichigan", names: ["central mich", "central michigan"], roster: "cmuchippewas.com" },
  { id: "easternmichigan", names: ["eastern mich", "eastern michigan"], roster: "emueagles.com" },
  { id: "kentstate", names: ["kent st", "kent state"], roster: "kentstatesports.com" },
  { id: "miamioh", names: ["miami (oh)", "miami (ohio)", "miami oh", "miami"], roster: "miamiredhawks.com" },
  { id: "ohio", names: ["ohio"], roster: "ohiobobcats.com" },
  { id: "toledo", names: ["toledo"], roster: "utrockets.com" },
  { id: "westernmichigan", names: ["western mich", "western michigan"], roster: "wmubroncos.com" },
  { id: "massachusetts", names: ["massachusetts", "umass"], roster: "umassathletics.com" },
  {
    id: "sacramentostate",
    names: ["sacramento st", "sacramento state"],
    roster: "hornetsports.com",
    sports: ["football"],
  },
];

const ROSTER_PATHS = {
  football: "football",
  mbball: "mens-basketball",
  wbball: "womens-basketball",
};

const SPORTS = [
  {
    api: "football/fbs",
    sportId: "football",
    season: "2026",
    // Earlier seasons are looked up for career stats; the archive uses the season year.
    pastSeasons: ["2025", "2024", "2023"],
    teamStats: [
      { id: "27", key: "scoringOffense" },
      { id: "28", key: "scoringDefense" },
      { id: "21", key: "totalOffense" },
      { id: "22", key: "totalDefense" },
      { id: "23", key: "rushingOffense" },
      { id: "24", key: "rushingDefense" },
      { id: "25", key: "passingOffense" },
      { id: "695", key: "passingDefense" },
      { id: "29", key: "turnoverMargin" },
      { id: "466", key: "sacks" },
      { id: "467", key: "tacklesForLoss" },
      // ncaa.com reports these two as ratios (.434); scale them to 0-100 so the
      // stats card shows "43.4%" instead of "0.4%".
      { id: "699", key: "thirdDownPercentage", scale: 100 },
      { id: "703", key: "redZonePercentage", scale: 100 },
      { id: "98", key: "netPunting" },
    ],
    players: [
      { id: "454", key: "passingYardsPerGame" },
      { id: "7", key: "rushingYardsPerGame" },
      { id: "13", key: "receivingYardsPerGame" },
      { id: "34", key: "totalTackles" },
      { id: "36", key: "sacks" },
      { id: "14", key: "interceptionsPerGame" },
    ],
  },
  {
    api: "basketball-men/d1",
    sportId: "mbball",
    season: "2026-27",
    pastSeasons: ["2025", "2024", "2023"],
    teamStats: [
      { id: "145", key: "scoringOffense" },
      { id: "146", key: "scoringDefense" },
      { id: "147", key: "scoringMargin" },
      { id: "148", key: "fieldGoalPercentage" },
      { id: "149", key: "fieldGoalPercentageDefense" },
      { id: "152", key: "threePointPercentage" },
      { id: "518", key: "threePointPercentageDefense" },
      { id: "150", key: "freeThrowPercentage" },
      { id: "932", key: "reboundsPerGame" },
      { id: "151", key: "reboundMargin" },
      { id: "216", key: "assistsPerGame" },
      { id: "217", key: "turnoversPerGame" },
      { id: "215", key: "stealsPerGame" },
      { id: "214", key: "blocksPerGame" },
      { id: "474", key: "assistTurnoverRatio" },
    ],
    players: [
      { id: "136", key: "pointsPerGame" },
      { id: "137", key: "reboundsPerGame" },
      { id: "140", key: "assistsPerGame" },
      { id: "139", key: "stealsPerGame" },
      { id: "138", key: "blocksPerGame" },
    ],
  },
  {
    api: "basketball-women/d1",
    sportId: "wbball",
    season: "2026-27",
    pastSeasons: ["2025", "2024", "2023"],
    teamStats: [
      { id: "111", key: "scoringOffense" },
      { id: "112", key: "scoringDefense" },
      { id: "113", key: "scoringMargin" },
      { id: "114", key: "fieldGoalPercentage" },
      { id: "115", key: "fieldGoalPercentageDefense" },
      { id: "118", key: "threePointPercentage" },
      { id: "517", key: "threePointPercentageDefense" },
      { id: "116", key: "freeThrowPercentage" },
      { id: "1015", key: "reboundsPerGame" },
      { id: "117", key: "reboundMargin" },
      { id: "220", key: "assistsPerGame" },
      { id: "289", key: "turnoversPerGame" },
      { id: "219", key: "stealsPerGame" },
      { id: "218", key: "blocksPerGame" },
      { id: "472", key: "assistTurnoverRatio" },
    ],
    players: [
      { id: "102", key: "pointsPerGame" },
      { id: "103", key: "reboundsPerGame" },
      { id: "106", key: "assistsPerGame" },
      { id: "105", key: "stealsPerGame" },
      { id: "104", key: "blocksPerGame" },
    ],
  },
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function getJson(route) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const res = await fetch(BASE + route, { headers: { "User-Agent": "mobile-maction-stats" } });
    if (res.ok) {
      await sleep(REQUEST_GAP_MS);
      return res.json();
    }
    if (res.status === 404) {
      await sleep(REQUEST_GAP_MS);
      return null;
    }
    // 429 / 5xx: back off and retry.
    await sleep(800 * (attempt + 1));
  }
  throw new Error(`Failed to fetch ${route}`);
}

async function getText(url) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
      },
    });
    if (res.ok) {
      await sleep(ROSTER_GAP_MS);
      return res.text();
    }
    if (res.status === 404) {
      await sleep(ROSTER_GAP_MS);
      return null;
    }
    await sleep(900 * (attempt + 1));
  }
  return null;
}

function normalizeName(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/[.'\u2019,]/g, "")
    // Keep what is inside the brackets: "Miami (OH)" must not collide with
    // "Miami (FL)", and ncaa.com prints MAC Miami as "Miami (OH)".
    .replace(/[()]/g, " ")
    .replace(/[^a-z ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const NAME_TO_SCHOOL = new Map();
for (const school of SCHOOLS) {
  for (const alias of school.names) NAME_TO_SCHOOL.set(normalizeName(alias), school.id);
}

function schoolIdFor(rawName) {
  return NAME_TO_SCHOOL.get(normalizeName(rawName)) || null;
}

/** Sacramento State only competes in MAC football. */
function schoolPlaysSport(schoolId, sportId) {
  const school = SCHOOLS.find((entry) => entry.id === schoolId);
  if (!school) return false;
  return school.sports ? school.sports.includes(sportId) : true;
}

const IGNORED_COLUMNS = new Set(["Rank", "Team", "School", "Cl", "Position", "Height", "Name", "G", "GM", "GP"]);

/** The headline number for a stat row is the last numeric column after Rank/Team/G. */
function headlineValue(row) {
  const keys = Object.keys(row);
  for (let i = keys.length - 1; i >= 0; i -= 1) {
    const key = keys[i];
    if (IGNORED_COLUMNS.has(key)) continue;
    const raw = String(row[key]).replace(/[%,]/g, "").trim();
    if (raw === "" || raw === "-") continue;
    const value = Number(raw);
    if (Number.isFinite(value)) return value;
  }
  return undefined;
}

function toNumber(raw) {
  if (raw === undefined || raw === null) return undefined;
  const value = Number(String(raw).replace(/[%,]/g, "").trim());
  return Number.isFinite(value) ? value : undefined;
}

const CLASS_MAP = {
  fr: "FR",
  freshman: "FR",
  "redshirt freshman": "FR",
  "r-fr": "FR",
  so: "SO",
  sophomore: "SO",
  "redshirt sophomore": "SO",
  "r-so": "SO",
  jr: "JR",
  junior: "JR",
  "redshirt junior": "JR",
  "r-jr": "JR",
  sr: "SR",
  senior: "SR",
  "redshirt senior": "SR",
  "r-sr": "SR",
  gr: "GR",
  graduate: "GR",
  "graduate student": "GR",
  "5th": "GR",
  "5th yr": "GR",
};

function toClass(raw) {
  if (!raw) return undefined;
  const key = String(raw).toLowerCase().replace(/\./g, "").replace(/\s+/g, " ").trim();
  return CLASS_MAP[key];
}

/**
 * Leaderboards are paginated 50 rows per page. Team lists are short, but the
 * national individual lists can run 20+ pages, so cap them and treat a failed
 * page as the end of the list rather than losing the whole run.
 */
async function fetchEveryPage(route, maxPages = 10) {
  const first = await getJson(route);
  if (!first?.data) return [];
  const rows = [...first.data];
  const pages = Math.min(first.pages || 1, maxPages);
  for (let page = 2; page <= pages; page += 1) {
    try {
      const next = await getJson(`${route}?page=${page}`);
      if (next?.data) rows.push(...next.data);
    } catch (error) {
      console.warn(`   ! stopped at page ${page} of ${route}: ${error.message}`);
      break;
    }
  }
  return rows;
}

async function fetchStandings(api) {
  const json = await getJson(`/standings/${api}`);
  if (!json?.data) return new Map();
  const conference = json.data.find((entry) => /mid-?american|\bMAC\b/i.test(entry.conference || ""));
  if (!conference) return new Map();

  const records = new Map();
  for (const row of conference.standings || []) {
    const schoolId = schoolIdFor(row.School);
    if (!schoolId) continue;
    const record = {
      conferenceWins: toNumber(row["Conference W"]),
      conferenceLosses: toNumber(row["Conference L"]),
      wins: toNumber(row["Overall W"]),
      losses: toNumber(row["Overall L"]),
    };
    const pointsFor = toNumber(row["Overall PF"]);
    const pointsAgainst = toNumber(row["Overall PA"]);
    if (pointsFor !== undefined) record.pointsFor = pointsFor;
    if (pointsAgainst !== undefined) record.pointsAgainst = pointsAgainst;
    records.set(schoolId, record);
  }
  return records;
}

/* ------------------------------------------------------------------ rosters */

const ENTITIES = {
  "&nbsp;": " ",
  "&amp;": "&",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&#x27;": "'",
  "&lt;": "<",
  "&gt;": ">",
};

function stripTags(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " | ")
    .replace(/&nbsp;|&amp;|&quot;|&#39;|&apos;|&#x27;|&lt;|&gt;/g, (entity) => ENTITIES[entity])
    .replace(/\s*\|\s*(\|\s*)+/g, " | ")
    .replace(/[ \t]+/g, " ")
    .trim();
}

/** `6' 3''` / `6-3` -> `6-3`, `5'10"` -> `5-10`. */
function normalizeHeight(raw) {
  if (!raw) return undefined;
  const text = String(raw).replace(/[^0-9'-]/g, "").trim();
  const feetInches = text.match(/^(\d)\s*['-]\s*(\d{1,2})/);
  if (feetInches) return `${feetInches[1]}-${feetInches[2]}`;
  return text || undefined;
}

function normalizeWeight(raw) {
  if (!raw) return undefined;
  const match = String(raw).match(/(\d{2,3})/);
  return match ? match[1] : undefined;
}

function imageFromSidearmUrl(encoded) {
  if (!encoded) return undefined;
  try {
    return decodeURIComponent(encoded);
  } catch {
    return undefined;
  }
}

/** Field/value pairs from a tag-stripped next-gen Sidearm roster card. */
function readLabel(text, label) {
  const match = text.match(new RegExp(`${label}\\s*\\|\\s*([^|]+?)\\s*(?=\\||$)`));
  return match ? match[1].trim() : undefined;
}

function parseNextGenRoster(html) {
  const players = [];
  const chunks = html.split('data-test-id="s-person-card-list__root"').slice(1);
  for (const chunk of chunks) {
    const label = chunk.match(/aria-label="([^"]+?)(?: jersey number \d+)? full bio"/);
    const text = stripTags(chunk);
    const name = label?.[1]?.trim() || readLabel(text, "Name");
    if (!name) continue;

    // Prefer the uncropped school image behind Sidearm's resize proxy.
    const crop = chunk.match(/images\.sidearmdev\.com\/crop\?url=([^&"]+)/);
    const original = chunk.match(/src="(https?:\/\/[^"]+\.(?:jpg|jpeg|png|webp))"/i);
    const imageUrl = imageFromSidearmUrl(crop?.[1]) || original?.[1];

    players.push({
      name,
      number: readLabel(text, "Jersey Number"),
      position: readLabel(text, "Position"),
      year: toClass(readLabel(text, "Academic Year")),
      height: normalizeHeight(readLabel(text, "Height")),
      weight: normalizeWeight(readLabel(text, "Weight")),
      hometown: readLabel(text, "Hometown"),
      previousSchool: readLabel(text, "Last School"),
      imageUrl,
    });
  }
  return players;
}

/** Older Sidearm roster markup still used by some affiliate schools. */
function classValues(chunk, cls) {
  const pattern = new RegExp(`class="[^"]*\\b${cls}\\b[^"]*"[^>]*>\\s*([^<]*)<`, "g");
  return [...chunk.matchAll(pattern)].map((match) => match[1].trim()).filter(Boolean);
}

function parseLegacyRoster(html) {
  const players = [];
  const seen = new Set();
  const linkPattern = /href="\/sports\/[a-z0-9-]+\/roster\/[a-z0-9-]+\/(\d+)"[^>]*?aria-label="([^"]+?) - View Full Bio"/g;

  for (const match of html.matchAll(linkPattern)) {
    const [, id, rawName] = match;
    if (seen.has(id)) continue;
    seen.add(id);

    // Heights, weights, jersey and position sit above the name link for a row;
    // academic year, hometown and last school sit below it.
    const before = html.slice(Math.max(0, match.index - 2400), match.index);
    const after = html.slice(match.index, match.index + 2600);
    const above = (cls) => {
      const values = classValues(before, cls);
      return values.length ? values[values.length - 1] : undefined;
    };
    const below = (cls) => {
      const values = classValues(after, cls);
      return values.length ? values[0] : undefined;
    };

    const positions = classValues(before, "sidearm-roster-player-position-long-short");
    const position = positions.find((value) => value.length <= 4) || positions[positions.length - 1];
    const images = before.match(/(?:data-src|src)="([^"]*\/images\/[^"]+\.(?:jpg|jpeg|png|webp))"/i);

    players.push({
      name: rawName.trim(),
      number: above("sidearm-roster-player-jersey-number"),
      position,
      year: toClass(below("sidearm-roster-player-academic-year")),
      height: normalizeHeight(above("sidearm-roster-player-height")),
      weight: normalizeWeight(above("sidearm-roster-player-weight")),
      hometown: below("sidearm-roster-player-hometown"),
      previousSchool:
        below("sidearm-roster-player-previous-school") || below("sidearm-roster-player-highschool"),
      imageUrl: images?.[1],
    });
  }
  return players;
}

async function fetchRoster(host, sportId) {
  const sportPath = ROSTER_PATHS[sportId];
  if (!host || !sportPath) return new Map();
  const html = await getText(`https://${host}/sports/${sportPath}/roster`);
  if (!html) return new Map();

  const raw = html.includes("s-person-card-list__root")
    ? parseNextGenRoster(html)
    : parseLegacyRoster(html);

  const byName = new Map();
  for (const player of raw) {
    const key = normalizeName(player.name);
    if (!key) continue;
    // Legacy markup links headshots with site-relative paths.
    if (player.imageUrl && player.imageUrl.startsWith("/")) {
      player.imageUrl = `https://${host}${player.imageUrl}`;
    }
    byName.set(key, player);
  }
  return byName;
}

/** Exact name first, then a unique last-name match (nicknames, initials). */
function findRosterEntry(roster, name) {
  const key = normalizeName(name);
  if (roster.has(key)) return roster.get(key);

  const lastName = key.split(" ").pop();
  if (!lastName) return undefined;
  const matches = [...roster.values()].filter((entry) => normalizeName(entry.name).split(" ").pop() === lastName);
  if (matches.length === 1) return matches[0];
  return undefined;
}

function rosterField(value) {
  if (value === undefined || value === null) return undefined;
  const text = String(value).trim();
  return text ? text : undefined;
}

function pickRosterFields(entry) {
  if (!entry) return {};
  const fields = {
    number: rosterField(entry.number),
    position: rosterField(entry.position),
    year: entry.year,
    height: rosterField(entry.height),
    weight: rosterField(entry.weight),
    hometown: rosterField(entry.hometown),
    previousSchool: rosterField(entry.previousSchool),
    imageUrl: rosterField(entry.imageUrl),
  };
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));
}

/* --------------------------------------------------------------------- main */

async function main() {
  const teamStats = [];
  const players = [];
  const updated = new Date().toISOString();

  for (const sport of SPORTS) {
    console.log(`\n== ${sport.sportId} (${sport.api})`);

    const records = await fetchStandings(sport.api);
    console.log(`   standings rows for MAC schools: ${records.size}`);

    // team stats, one leaderboard per category
    const bySchool = new Map();
    for (const category of sport.teamStats) {
      const rows = await fetchEveryPage(`/stats/${sport.api}/current/team/${category.id}`, 10);
      let matched = 0;
      for (const row of rows) {
        const schoolId = schoolIdFor(row.Team || row.School);
        if (!schoolId || !schoolPlaysSport(schoolId, sport.sportId)) continue;
        let value = headlineValue(row);
        if (value === undefined) continue;
        if (category.scale && value <= 1) value = Number((value * category.scale).toFixed(1));
        matched += 1;
        if (!bySchool.has(schoolId)) bySchool.set(schoolId, {});
        bySchool.get(schoolId)[category.key] = value;
      }
      console.log(`   team ${category.key.padEnd(28)} rows=${String(rows.length).padStart(4)} MAC=${matched}`);
    }

    for (const school of SCHOOLS) {
      if (!schoolPlaysSport(school.id, sport.sportId)) continue;
      const stats = { ...(records.get(school.id) || {}), ...(bySchool.get(school.id) || {}) };
      const wins = stats.wins;
      const losses = stats.losses;
      if (wins !== undefined && losses !== undefined && wins + losses > 0) {
        stats.winPercentage = Number(((wins / (wins + losses)) * 100).toFixed(1));
      }
      const numericKeys = Object.keys(stats).filter((key) => Number.isFinite(stats[key]));
      if (numericKeys.length === 0) continue;
      teamStats.push({
        id: `${school.id}-${sport.sportId}-${sport.season}`,
        schoolId: school.id,
        sportId: sport.sportId,
        season: sport.season,
        stats,
        lastUpdated: updated,
      });
    }

    // players, from the current individual leaderboards
    const currentRows = new Map(); // category id -> rows
    const playerMap = new Map(); // `${schoolId}:${name}` -> player
    for (const category of sport.players) {
      const rows = await fetchEveryPage(`/stats/${sport.api}/current/individual/${category.id}`, 12);
      currentRows.set(category.id, rows);
      let matched = 0;
      for (const row of rows) {
        const schoolId = schoolIdFor(row.Team);
        if (!schoolId || !row.Name || !schoolPlaysSport(schoolId, sport.sportId)) continue;
        const value = headlineValue(row);
        if (value === undefined) continue;
        matched += 1;
        const key = `${schoolId}:${row.Name}`;
        const player =
          playerMap.get(key) ||
          {
            id: `${schoolId}-${sport.sportId}-${row.Name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`,
            schoolId,
            sportId: sport.sportId,
            name: row.Name,
            position: row.Position || undefined,
            year: toClass(row.Cl),
            height: row.Height || undefined,
            stats: {},
          };
        if (!player.position && row.Position) player.position = row.Position;
        if (!player.year && toClass(row.Cl)) player.year = toClass(row.Cl);
        if (!player.height && row.Height) player.height = row.Height;
        player.stats[category.key] = value;
        playerMap.set(key, player);
      }
      console.log(`   players ${category.key.padEnd(25)} rows=${String(rows.length).padStart(4)} MAC=${matched}`);
    }

    // career numbers: the same leaderboards for earlier seasons
    const seasonHistory = new Map(); // `${schoolId}:${name}` -> { season: {key: value} }
    for (const season of sport.pastSeasons || []) {
      for (const category of sport.players) {
        let rows;
        try {
          // Earlier seasons are only used for the players we already track, so read
          // deeper into each national list to find them.
          rows = await fetchEveryPage(`/stats/${sport.api}/${season}/individual/${category.id}`, 12);
        } catch (error) {
          console.warn(`   ! ${season} ${category.key}: ${error.message}`);
          continue;
        }
        let matched = 0;
        for (const row of rows) {
          const schoolId = schoolIdFor(row.Team);
          if (!schoolId || !row.Name || !schoolPlaysSport(schoolId, sport.sportId)) continue;
          const key = `${schoolId}:${row.Name}`;
          if (!playerMap.has(key)) continue; // only current players get a career view
          const value = headlineValue(row);
          if (value === undefined) continue;
          matched += 1;
          if (!seasonHistory.has(key)) seasonHistory.set(key, {});
          const seasons = seasonHistory.get(key);
          if (!seasons[season]) seasons[season] = {};
          seasons[season][category.key] = value;
        }
        console.log(`   ${season} ${category.key.padEnd(25)} rows=${String(rows.length).padStart(4)} MAC=${matched}`);
      }
    }

    // rosters, for the fields the NCAA feeds do not publish
    const rosters = new Map();
    for (const school of SCHOOLS) {
      if (!schoolPlaysSport(school.id, sport.sportId)) continue;
      try {
        rosters.set(school.id, await fetchRoster(school.roster, sport.sportId));
      } catch (error) {
        console.warn(`   ! roster ${school.id}: ${error.message}`);
        rosters.set(school.id, new Map());
      }
    }

    for (const player of playerMap.values()) {
      const roster = rosters.get(player.schoolId) || new Map();
      Object.assign(player, pickRosterFields(findRosterEntry(roster, player.name)));

      const history = seasonHistory.get(`${player.schoolId}:${player.name}`) || {};
      const seasonStats = [{ season: sport.season, stats: { ...player.stats } }];
      for (const season of Object.keys(history).sort().reverse()) {
        seasonStats.push({ season, stats: history[season] });
      }
      player.seasonStats = seasonStats;
    }

    let rosterHits = 0;
    for (const player of playerMap.values()) {
      if (player.number || player.height || player.imageUrl) rosterHits += 1;
    }
    console.log(`   roster details for ${rosterHits}/${playerMap.size} players`);

    players.push(...playerMap.values());
  }

  teamStats.sort((a, b) => a.schoolId.localeCompare(b.schoolId) || a.sportId.localeCompare(b.sportId));
  players.sort((a, b) => a.schoolId.localeCompare(b.schoolId) || a.name.localeCompare(b.name));

  const header = (what) =>
    `// AUTO-GENERATED by scripts/fetch-mac-stats.mjs - do not edit by hand.\n` +
    `// Sources: ncaa.com via https://ncaa-api.henrygd.me (MIT) and each school's Sidearm roster.\n` +
    `// ${what}\n` +
    `// Regenerate with: npm run fetch:stats\n\n`;

  await writeFile(
    OUT_TEAM_STATS,
    header(`${teamStats.length} team stat blocks, generated ${updated}.`) +
      `import { TeamStat } from "@shared/schema";\n\n` +
      `export const macTeamStats: TeamStat[] = ${JSON.stringify(teamStats, null, 2)};\n`
  );

  await writeFile(
    OUT_PLAYERS,
    header(`${players.length} players from season leaderboards, generated ${updated}.`) +
      `import { Player } from "@shared/schema";\n\n` +
      `export const macPlayers: Player[] = ${JSON.stringify(players, null, 2)};\n`
  );

  console.log(`\nWrote ${teamStats.length} team stat blocks and ${players.length} players.`);
  console.log(`  ${OUT_TEAM_STATS}`);
  console.log(`  ${OUT_PLAYERS}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
