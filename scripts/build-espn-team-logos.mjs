#!/usr/bin/env node
/**
 * Rebuilds client/src/data/espnTeamLogos.ts from ESPN team lists.
 *
 *   npm run fetch:logos
 *
 * Sources
 *   - The ESPN college logo list gist (football), which also has older
 *     alternate names: saiemgilani/c6596f0e1c8b148daabc2b7f1e6f6add
 *   - The ESPN team list for each sport the app covers. Each team gives its
 *     school name, short name, abbreviation and primary logo URL.
 *
 * A name or abbreviation is kept only when the sources agree on one school:
 * every entry has the same logo, or the same team id, or exactly one school
 * has it as a main name. A conflicting key (for example an abbreviation two
 * schools use) is skipped, so the app falls back to the generic NCAA logo
 * instead of showing the wrong logo. Keys shorter than three letters are
 * skipped as well.
 *
 * The ESPN lists change slowly. Run this script when a school is missing a
 * logo or before a release, then check and build the app again.
 */
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const GIST_URL =
  "https://gist.githubusercontent.com/saiemgilani/c6596f0e1c8b148daabc2b7f1e6f6add/raw/logos.csv";
const ESPN_BASE = "https://site.web.api.espn.com/apis/site/v2/sports";
const BROWSER_UA =
  "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36";

const SPORTS = [
  "football/college-football",
  "basketball/mens-college-basketball",
  "basketball/womens-college-basketball",
  "baseball/college-baseball",
  "volleyball/womens-college-volleyball",
  "hockey/mens-college-hockey",
  "hockey/womens-college-hockey",
];

// Names the feeds use that ESPN spells in another way. The value is the ESPN
// school id; the URL is built from the id. These override the list.
const ALIASES = {
  cal: "25",
  semo: "2546",
  neworleans: "2443",
  liu: "2341",
  uic: "82",
  illinoischicago: "82",
  centenarycollegelouisiana: "2113",
  ualbany: "399",
  cornelluniversity: "172",
  fau: "2226",
  saintlouis: "139",
  asp: "2038",
  assumption: "2038",
  avila: "2048",
  bacone: "487",
  baker: "488",
  becker: "479",
  castletonstate: "293",
  centenaryla: "2113",
  citadel: "2643",
  faith: "3254",
  franklinpierce: "112334",
  kansaswesleyan: "547",
  longisland: "2341",
  longislanduniversity: "2341",
  midland: "565",
  mississippi: "2401",
  post: "126086",
  stmichaels: "127963",
  tar: "2627",
  tarletonst: "2627",
  tarletonstate: "2627",
  unionky: "2841",
  unny: "237",
  uwf: "2697",
  webber: "2691",
  wesley: "2846",
  westflorida: "2697",
};

function normalize(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** The school id in a logo URL, e.g. .../500/2633_ncw.png -> 2633. */
function logoId(url) {
  const match = url.match(/\/([A-Za-z0-9_-]+)\.png(?:\?|$)/);
  if (!match) return url;
  return match[1].replace(/[^0-9]/g, "") || match[1];
}

function httpsUrl(value) {
  return String(value || "").replace(/^http:\/\//i, "https://");
}

/** Small CSV parser: handles quoted fields with commas and escaped quotes. */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      row.push(field);
      field = "";
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
    } else {
      field += char;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.length > 0)) rows.push(row);
  }
  return rows;
}

async function fetchText(url) {
  const response = await fetch(url, {
    headers: { "User-Agent": BROWSER_UA, Accept: "*/*" },
  });
  if (!response.ok) throw new Error(`Request failed (${response.status}): ${url}`);
  return response.text();
}

async function fetchJson(url) {
  const response = await fetch(url, {
    headers: { "User-Agent": BROWSER_UA, Accept: "application/json" },
  });
  if (!response.ok) throw new Error(`Request failed (${response.status}): ${url}`);
  return response.json();
}

function addEntry(entries, id, url, name, primary) {
  const key = normalize(name);
  if (key.length < 3) return;
  entries.push({ key, id: String(id), url: httpsUrl(url), name, primary });
}

async function loadGist(entries) {
  const csv = await fetchText(GIST_URL);
  const rows = parseCsv(csv);
  const header = (rows.shift() || []).map((cell) => cell.trim().toLowerCase());
  const col = (name) => header.indexOf(name);
  const idCol = col("id");
  const logoCol = col("logo");
  const nameCols = ["school", "abbreviation", "alt_name1", "alt_name2", "alt_name3"]
    .map(col)
    .filter((index) => index >= 0);

  for (const row of rows) {
    const id = (row[idCol] || "").trim();
    const logo = (row[logoCol] || "").trim();
    if (!id || !logo) continue;
    for (const index of nameCols) {
      const name = (row[index] || "").trim();
      if (name) addEntry(entries, id, logo, name, header[index] === "school");
    }
  }
}

async function loadEspn(entries, sportPath) {
  const payload = await fetchJson(`${ESPN_BASE}/${sportPath}/teams?limit=1000`);
  const teams =
    payload?.sports?.flatMap((sport) =>
      (sport?.leagues ?? []).flatMap((league) => league?.teams ?? []),
    ) ?? [];

  for (const entry of teams) {
    const team = entry?.team;
    if (!team) continue;
    const logo =
      (team.logos ?? []).find(
        (item) => Array.isArray(item?.rel) && item.rel.includes("default"),
      )?.href ?? team.logos?.[0]?.href;
    if (!logo) continue;
    const id = String(team.id ?? "");
    addEntry(entries, id, logo, team.location, true);
    addEntry(entries, id, logo, team.shortDisplayName, false);
    addEntry(entries, id, logo, team.abbreviation, false);
  }
}

function buildMap(entries) {
  const groups = new Map();
  for (const entry of entries) {
    const list = groups.get(entry.key) ?? [];
    list.push(entry);
    groups.set(entry.key, list);
  }

  const map = new Map();
  for (const [key, items] of groups) {
    const ids = new Set(items.map((item) => item.id));
    const logos = new Set(items.map((item) => logoId(item.url)));
    const primaryIds = new Set(items.filter((item) => item.primary).map((item) => item.id));
    const primaryLogos = new Set(
      items.filter((item) => item.primary).map((item) => logoId(item.url)),
    );

    const oneSchool =
      ids.size === 1 || logos.size === 1 || primaryIds.size === 1 || primaryLogos.size === 1;
    if (!oneSchool) continue;

    // Prefer a plain https logo URL; otherwise take the first one seen.
    const url = items.find((item) => /^https:\/\/a\.espncdn\.com\//.test(item.url))?.url ?? items[0].url;
    map.set(key, url);
  }

  for (const [key, id] of Object.entries(ALIASES)) {
    map.set(key, `https://a.espncdn.com/i/teamlogos/ncaa/500/${id}.png`);
  }
  return map;
}

async function main() {
  const entries = [];
  console.log("Reading the ESPN college logo list...");
  await loadGist(entries);
  for (const sportPath of SPORTS) {
    console.log(`Reading ESPN team list: ${sportPath}`);
    await loadEspn(entries, sportPath);
  }

  const map = buildMap(entries);
  const keys = Array.from(map.keys()).sort();
  const lines = [
    "// AUTO-GENERATED from ESPN team data: the ESPN college logo list (gist:",
    "// saiemgilani/c6596f0e1c8b148daabc2b7f1e6f6add) plus the ESPN team lists for",
    "// football, basketball, baseball, volleyball and hockey, with a few aliases.",
    "// Maps a normalized school name or abbreviation to an ESPN logo URL. Used as a",
    "// fallback when the game feed has no logo and the local library has none.",
    "//",
    "// Refresh with: npm run fetch:logos",
    "",
    "export const espnTeamLogos: Record<string, string> = {",
    ...keys.map((key) => `  ${JSON.stringify(key)}: ${JSON.stringify(map.get(key))},`),
    "};",
    "",
  ];

  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const outFile = path.join(root, "client", "src", "data", "espnTeamLogos.ts");
  await writeFile(outFile, lines.join("\n"), "utf8");
  console.log(`Wrote ${keys.length} logo entries to ${path.relative(root, outFile)}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
