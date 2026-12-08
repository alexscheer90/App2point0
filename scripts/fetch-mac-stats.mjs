#!/usr/bin/env node
/**
 * Regenerates client/src/data/macTeamStats.ts and client/src/data/macPlayers.ts
 * from ncaa.com data, served as JSON by https://ncaa-api.henrygd.me (MIT).
 *
 *   npm run fetch:stats
 *
 * What is real here:
 *   - Conference and overall records come from ncaa.com conference standings.
 *   - Team stat values come from ncaa.com team stat leaderboards for the current season.
 *   - Players come from ncaa.com individual stat leaderboards (name, school, class,
 *     position, height, and the stat value that put them on the list).
 *
 * What this cannot give us: jersey numbers, weights, hometowns and bios are not part
 * of these leaderboards, so those fields stay empty rather than being made up.
 *
 * The public API allows 5 requests/second, so every request is spaced out.
 */

import { writeFile } from "node:fs/promises";
import path from "node:path";

const BASE = "https://ncaa-api.henrygd.me";
const REQUEST_GAP_MS = 240;
const OUT_TEAM_STATS = path.resolve("client/src/data/macTeamStats.ts");
const OUT_PLAYERS = path.resolve("client/src/data/macPlayers.ts");

// ncaa.com prints shortened school names; map them onto the app's school ids.
const SCHOOLS = [
  { id: "akron", names: ["akron"] },
  { id: "ballstate", names: ["ball st", "ball state"] },
  { id: "bowlinggreen", names: ["bowling green", "bowling green st"] },
  { id: "buffalo", names: ["buffalo"] },
  { id: "centralmichigan", names: ["central mich", "central michigan"] },
  { id: "easternmichigan", names: ["eastern mich", "eastern michigan"] },
  { id: "kentstate", names: ["kent st", "kent state"] },
  { id: "miamioh", names: ["miami (oh)", "miami (ohio)", "miami oh", "miami"] },
  { id: "northernillinois", names: ["northern ill", "northern illinois"] },
  { id: "ohio", names: ["ohio"] },
  { id: "toledo", names: ["toledo"] },
  { id: "westernmichigan", names: ["western mich", "western michigan"] },
  { id: "massachusetts", names: ["massachusetts", "umass"] },
];

const SPORTS = [
  {
    api: "football/fbs",
    sportId: "football",
    season: "2026",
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

function normalizeName(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/\(.*?\)/g, " ")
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
  "r-fr": "FR",
  so: "SO",
  "r-so": "SO",
  jr: "JR",
  "r-jr": "JR",
  sr: "SR",
  "r-sr": "SR",
  gr: "GR",
  "r-gr": "GR",
};

function toClass(raw) {
  if (!raw) return undefined;
  const key = String(raw).toLowerCase().replace(/\./g, "").trim();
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
        if (!schoolId) continue;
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

    // players, from the individual leaderboards
    const playerMap = new Map(); // `${schoolId}:${name}` -> player
    for (const category of sport.players) {
      const rows = await fetchEveryPage(`/stats/${sport.api}/current/individual/${category.id}`, 12);
      let matched = 0;
      for (const row of rows) {
        const schoolId = schoolIdFor(row.Team);
        if (!schoolId || !row.Name) continue;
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
        player.stats[category.key] = value;
        playerMap.set(key, player);
      }
      console.log(`   players ${category.key.padEnd(25)} rows=${String(rows.length).padStart(4)} MAC=${matched}`);
    }
    players.push(...[...playerMap.values()]);
  }

  teamStats.sort((a, b) => a.schoolId.localeCompare(b.schoolId) || a.sportId.localeCompare(b.sportId));
  players.sort((a, b) => a.schoolId.localeCompare(b.schoolId) || a.name.localeCompare(b.name));

  const header = (what) =>
    `// AUTO-GENERATED by scripts/fetch-mac-stats.mjs - do not edit by hand.\n` +
    `// Source: ncaa.com via https://ncaa-api.henrygd.me (MIT).\n` +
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
