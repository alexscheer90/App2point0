// Standalone supplemental refresh: adds the new non-revenue sport importers to
// the already verified generated files without re-fetching every NCAA feed.
// The full refresh (scripts/fetch-mac-stats.mjs) calls the same importer.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  parsePlayersFile,
  parseTeamStatsFile,
  validateGeneratedData,
} from "./lib/generatedDataValidation.mjs";
import { importSupplementalSports } from "./lib/supplementalStats.mjs";
import { buildStatsCoverage, formatStatsCoverageMarkdown } from "./lib/statsCoverage.mjs";
import { isMacMemberForSport } from "./lib/macSportMembership.mjs";
import { currentSeasonLabels, resolveReferenceDate } from "./lib/seasonCalendar.mjs";
import {
  applyRunToState,
  collectStatKeysBySport,
  createRunMetrics,
  formatDataHealthMarkdown,
  loadMonitoringState,
  saveMonitoringState,
} from "./lib/dataMonitoring.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT_TEAM_STATS = path.join(ROOT, "client/src/data/macTeamStats.ts");
const OUT_PLAYERS = path.join(ROOT, "server/data/macPlayers.ts");
const OUT_COVERAGE = path.join(ROOT, "docs/stats-coverage.md");

const SCHOOLS = [
  { id: "akron", roster: "gozips.com" },
  { id: "ballstate", roster: "ballstatesports.com" },
  { id: "bowlinggreen", roster: "bgsufalcons.com" },
  { id: "buffalo", roster: "ubbulls.com" },
  { id: "centralmichigan", roster: "cmuchippewas.com" },
  { id: "easternmichigan", roster: "emueagles.com" },
  { id: "kentstate", roster: "kentstatesports.com" },
  { id: "miamioh", roster: "miamiredhawks.com" },
  { id: "ohio", roster: "ohiobobcats.com" },
  { id: "toledo", roster: "utrockets.com" },
  { id: "westernmichigan", roster: "wmubroncos.com" },
  { id: "massachusetts", roster: "umassathletics.com" },
  { id: "sacramentostate", roster: "hornetsports.com", sports: ["football", "rowing"] },
  { id: "delaware", roster: "bluehens.com", sports: ["rowing", "fhockey"] },
  { id: "highpoint", roster: "highpointpanthers.com", sports: ["rowing"] },
  { id: "temple", roster: "owlsports.com", sports: ["rowing"] },
  { id: "drake", roster: "godrakebulldogs.com", sports: ["mten"] },
  { id: "omaha", roster: "omahamavs.com", sports: ["mten"] },
  { id: "uic", roster: "uicflames.com", sports: ["mten"] },
  { id: "appstate", roster: "appstatesports.com", sports: ["fhockey"] },
  { id: "bellarmine", roster: "athletics.bellarmine.edu", sports: ["fhockey"] },
  { id: "jmu", roster: "jmusports.com", sports: ["fhockey"] },
  { id: "longwood", roster: "longwoodlancers.com", sports: ["fhockey"] },
  { id: "bloomsburg", roster: "bloomsburgathletics.com", sports: ["wrestling"] },
  { id: "clarion", roster: "clariongoldeneagles.com", sports: ["wrestling"] },
  { id: "edinboro", roster: "gofightingscots.com", sports: ["wrestling"] },
  { id: "georgemason", roster: "gomason.com", sports: ["wrestling"] },
  { id: "lockhaven", roster: "lockhavenathletics.com", sports: ["wrestling"] },
  { id: "rider", roster: "gobroncs.com", sports: ["wrestling"] },
  { id: "siuedwardsville", roster: "siuecougars.com", sports: ["wrestling"] },
  { id: "detroitmercy", roster: "detroittitans.com", sports: ["wlax"] },
  { id: "robertmorris", roster: "rmucolonials.com", sports: ["wlax"] },
  { id: "youngstownstate", roster: "ysusports.com", sports: ["wlax"] },
];

const teamStatsSource = await readFile(OUT_TEAM_STATS, "utf8").catch(() => null);
const playersSource = await readFile(OUT_PLAYERS, "utf8").catch(() => null);
const teamStats = teamStatsSource ? parseTeamStatsFile(teamStatsSource) : [];
const players = playersSource ? parsePlayersFile(playersSource) : [];
if (players.length === 0) throw new Error("No existing generated players file to supplement.");
const previous = {
  teamStats: structuredClone(teamStats),
  players: structuredClone(players),
};
const previousIndex = { byId: new Map(), byBio: new Map() };
for (const player of previous.players) {
  previousIndex.byId.set(player.id, player);
  if (player.rosterBioId) {
    previousIndex.byBio.set(`${player.schoolId}|${player.sportId}|${player.rosterBioId}`, player);
  }
}
const previousPlayersUpdatedAt =
  /macPlayersUpdatedAt\s*=\s*"([^"]+)"/.exec(playersSource ?? "")?.[1] ?? null;
const updated = new Date().toISOString();

// Minimal Copy of fetchRoster sufficient for Sidearm roster pages of golf and
// rowing, using the same parsing helpers as the main script.
import { playersFromSidearmRoster } from "./lib/rosterParsing.mjs";
const PATHS = {
  mgolf: "mens-golf",
  wgolf: "womens-golf",
  rowing: "womens-rowing",
  wswim: "womens-swimming-and-diving",
  mten: "mens-tennis",
  wten: "womens-tennis",
  fhockey: "field-hockey",
  wrestling: "wrestling",
  wlax: "womens-lacrosse",
};
const OVERRIDES = {
  "ohiobobcats.com": { wswim: "wswim", mgolf: "mgolf", wgolf: "wgolf", rowing: "rowing" },
};
async function fetchRosterFor(host, sportId, season = "") {
  const sportPath = OVERRIDES[host]?.[sportId] || PATHS[sportId];
  if (!host || !sportPath) return new Map();
  const base = `https://${host}/sports/${sportPath}/roster`;
  const headers = {
    "User-Agent":
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
    Accept: "text/html,application/xhtml+xml",
  };
  const urls = [base];
  const year = Number(String(season).match(/\b(20\d{2})\b/)?.[1] ?? 0);
  if (year) urls.unshift(`${base}/${year}`);
  for (const url of urls) {
    try {
      const res = await fetch(url, { headers });
      if (!res.ok) continue;
      const html = await res.text();
      const list = playersFromSidearmRoster(html);
      if (list.length === 0) continue;
      return new Map(list.map((p) => [`${p.bioId || p.name}`, p]));
    } catch {
      // try next
    }
  }
  return new Map();
}

const dateArg = process.argv.find((arg) => arg.startsWith("--date="));
if (dateArg) process.env.SPORTS_REFERENCE_DATE = dateArg.slice("--date=".length);
const REFERENCE_DATE = resolveReferenceDate();
const REFERENCE_ISO = REFERENCE_DATE.toISOString().slice(0, 10);
const metrics = createRunMetrics(new Date().toISOString());
const skipAll = process.env.SKIP_CORE === "1";
const ctx = {
  players,
  teamStats,
  schools: SCHOOLS,
  previousIndex,
  updated,
  previousPlayersUpdatedAt,
  fetchRosterFor,
  referenceDate: REFERENCE_DATE,
  seasons: currentSeasonLabels(REFERENCE_DATE),
  metrics,
  forceHistory: process.env.FORCE_HISTORY === "1",
  skipGymnastics: skipAll || process.env.SKIP_GYMNASTICS === "1",
  skipSwimming: skipAll || process.env.SKIP_SWIMMING === "1",
  skipTrack: skipAll || process.env.SKIP_TRACK === "1",
  skipCrossCountry: skipAll || process.env.SKIP_XC === "1",
  skipGolf: process.env.SKIP_GOLF === "1",
  skipTennis: process.env.SKIP_TENNIS === "1",
  skipRowing: process.env.SKIP_ROWING === "1",
  skipWrestling: skipAll || process.env.SKIP_WRESTLING === "1",
  skipAffiliateRosters: process.env.SKIP_AFFILIATES === "1",
};
await importSupplementalSports(ctx);

teamStats.sort((a, b) => a.schoolId.localeCompare(b.schoolId) || a.sportId.localeCompare(b.sportId));
players.sort((a, b) => a.schoolId.localeCompare(b.schoolId) || a.name.localeCompare(b.name));

const statStamps = [];
for (const player of players) {
  for (const line of player.seasonStats || []) {
    if (typeof line.updatedAt === "string" && line.updatedAt) statStamps.push(line.updatedAt);
  }
}
statStamps.sort();
const playersUpdatedAt = statStamps[statStamps.length - 1] || previousPlayersUpdatedAt || updated;
const playersRefreshedAt = updated;

const header = (what) =>
  `// @ts-nocheck\n` +
  `// AUTO-GENERATED by scripts/fetch-mac-stats.mjs - do not edit by hand.\n` +
  `// Sources: each school's Sidearm roster and cumulative stats pages, MAC standings, and ncaa.com via https://ncaa-api.henrygd.me (MIT), plus SwimCloud, Road to Nationals, TFRRS and Golfstat for non-revenue sports.\n` +
  `// ${what}\n` +
  `// Regenerate with: npm run fetch:stats\n\n`;

const teamStatsContent =
  header(`${teamStats.length} team stat blocks, generated ${updated}.`) +
  `import { TeamStat } from "@shared/schema";\n\n` +
  `export const macTeamStats: TeamStat[] = ${JSON.stringify(teamStats, null, 2)};\n`;
const playersContent =
  header(
    `${players.length} players from the school rosters and cumulative stats pages; last data update ${playersUpdatedAt}, refresh run ${playersRefreshedAt}.`,
  ) +
  `import { Player } from "@shared/schema";\n\n` +
  `export const macPlayersUpdatedAt = ${JSON.stringify(playersUpdatedAt)};\n` +
  `export const macPlayersRefreshedAt = ${JSON.stringify(playersRefreshedAt)};\n\n` +
  `export const macPlayers = ${JSON.stringify(players, null, 2)} as unknown as Player[];\n`;

const validation = validateGeneratedData({ teamStats, players, previous });
for (const warning of validation.warnings) console.warn(`   ! ${warning}`);
if (!validation.ok) {
  console.error(`Validation failed (${validation.errors.length} errors):`);
  for (const error of validation.errors.slice(0, 40)) console.error(` - ${error}`);
  process.exit(1);
}
console.log(
  `Validation passed: ${teamStats.length} team blocks, ${players.length} players, ` +
    `${validation.counts.playersWithCurrentStats} current stats, ${validation.counts.playersWithAnyStats} any stats.`,
);
const coverage = buildStatsCoverage(players, { updatedAt: playersUpdatedAt });
await writeFile(OUT_TEAM_STATS, teamStatsContent);
await writeFile(OUT_PLAYERS, playersContent);
await writeFile(OUT_COVERAGE, formatStatsCoverageMarkdown(coverage));
console.log("Wrote generated data and docs/stats-coverage.md.");

if (process.env.SKIP_MONITORING !== "1") {
  const runAt = new Date().toISOString();
  metrics.finishedAt = runAt;
  const statePath = process.env.DATA_REFRESH_STATUS_PATH;
  const state = await loadMonitoringState(statePath);
  const next = applyRunToState(state, {
    runAt,
    referenceDate: REFERENCE_ISO,
    metrics,
    coverage,
    statKeysBySport: collectStatKeysBySport(players),
    workflow: "supplemental",
    dueSports: Object.keys(metrics.sports),
    ok: true,
  });
  await saveMonitoringState(next, statePath);
  await writeFile(
    path.resolve("docs/data-refresh-status.md"),
    formatDataHealthMarkdown(next),
  );
  console.log("Updated internal refresh monitoring.");
}
if (process.env.REFRESH_SUMMARY_PATH) {
  await writeFile(
    process.env.REFRESH_SUMMARY_PATH,
    `${JSON.stringify({ metrics, coverage, referenceDate: REFERENCE_ISO, counts: ctx._counts || {} }, null, 2)}\n`,
  );
}
