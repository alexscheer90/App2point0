#!/usr/bin/env node
/**
 * Refresh the MAC Hall of Fame data from the official conference site.
 *
 *   node scripts/fetch-mac-content.mjs
 *
 * Reads https://getsomemaction.com/hof.aspx for the full list of inductees.
 * Existing entries keep their summaries. A new inductee gets a short note
 * adapted from the first sentence of the official bio, with a link to that
 * bio; the note is not presented as original prose. The script never removes
 * an entry when the MAC site returns a shorter list, so a broken page cannot
 * erase history. Writes server/data/content/hallOfFame.json.
 */

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import * as cheerio from "cheerio";

const ROOT = path.resolve(import.meta.dirname, "..");
const FILE = path.join(ROOT, "server/data/content/hallOfFame.json");
const BASE = "https://getsomemaction.com";
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36";

async function getText(url) {
  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "text/html" },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}`);
  return response.text();
}

function clean(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

// Use the opening sentence of the official bio as an attributed short note.
// The full bio stays on the MAC site and is linked from every entry.
function firstSummary(text) {
  const cleanText = clean(text);
  if (!cleanText) return "";
  const sentenceEnd = cleanText.search(/[.!?](\s|$)/);
  let summary =
    sentenceEnd >= 0 ? cleanText.slice(0, sentenceEnd + 1) : cleanText;
  if (summary.length > 220) {
    summary = summary.slice(0, 217).replace(/\s+\S*$/, "") + "...";
  }
  return summary;
}

async function readBio(id, listedName) {
  const html = await getText(`${BASE}/hof.aspx?hof=${id}`);
  const $ = cheerio.load(html);
  const ogTitle = clean($('meta[property="og:title"]').attr("content"));
  const titleMatch = ogTitle.match(/^(.*?)\s*\((\d{4})\)\s*-\s*Hall of Fame/i);
  const name = titleMatch ? clean(titleMatch[1]) : listedName;
  const year = titleMatch ? Number(titleMatch[2]) : 0;

  const description = clean($('meta[name="description"]').attr("content"));
  const sportsMatch = description.match(/Sport\(s\):\s*(.+?)\s*-\s*Video Links/i);
  const sports = sportsMatch
    ? sportsMatch[1]
        .split(",")
        .map((value) => clean(value))
        .filter(Boolean)
    : [];

  // The bio starts with a bold heading such as
  // "Dee Abrahamson – Northern Illinois (softball/administration):".
  const htmlMatch = html.match(
    /<u>\s*<strong>(.*?)<\/strong>\s*<\/u>\s*(?:<br\s*\/?>)?\s*([\s\S]*?)(?:<br\s*\/?>|<p\b|<\/div>)/i,
  );
  const heading = htmlMatch ? clean(cheerio.load(htmlMatch[1]).text()) : "";
  const headingParts = heading.replace(/:$/, "").split(/\s+[–—]\s+|\s+-\s+/);
  let school = headingParts.length > 1 ? clean(headingParts[1]) : "";
  school = clean(school.replace(/\s*\([^)]*\)\s*$/, ""));
  if (!school) school = "Mid-American Conference";

  const bioText = htmlMatch ? clean(cheerio.load(htmlMatch[2]).text()) : "";
  let summary = firstSummary(bioText);
  if (!summary) {
    summary =
      year > 0
        ? `Class of ${year} inductee from ${school}.`
        : `MAC Hall of Fame inductee from ${school}.`;
  }

  return { id, name, year, school, sports, summary, url: `${BASE}/hof.aspx?hof=${id}` };
}

async function main() {
  const existing = JSON.parse(await readFile(FILE, "utf8"));
  const known = new Map(existing.members.map((member) => [member.id, member]));

  const html = await getText(`${BASE}/hof.aspx`);
  const $ = cheerio.load(html);
  const listed = new Map();
  $("li.sidearm-hall-of-fame-member a").each((_, element) => {
    const href = $(element).attr("href") ?? "";
    const match = href.match(/hof=(\d+)/);
    if (!match) return;
    const id = Number(match[1]);
    if (!listed.has(id)) {
      listed.set(id, clean($(element).text()));
    }
  });

  if (listed.size < 100) {
    throw new Error(`Official Hall of Fame page listed only ${listed.size} entries; keeping saved data.`);
  }

  let added = 0;
  const additions = [];
  for (const [id, listedName] of listed) {
    if (known.has(id)) continue;
    try {
      const member = await readBio(id, listedName);
      if (member.year > 0 && member.name) {
        additions.push(member);
        added += 1;
        console.log(`New inductee: ${member.name} (${member.year}, ${member.school})`);
      }
    } catch (error) {
      console.warn(`Could not read bio for ${listedName} (${id}): ${error.message}`);
    }
  }

  if (added === 0) {
    console.log(`Hall of Fame is up to date: ${existing.members.length} inductees.`);
    return;
  }

  const members = [...additions, ...existing.members].sort(
    (a, b) => b.year - a.year || a.name.localeCompare(b.name),
  );
  const updated = new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date());

  await writeFile(
    FILE,
    JSON.stringify({ ...existing, updated, members }, null, 2) + "\n",
  );
  console.log(`Added ${added} inductee(s); ${members.length} total. Updated ${updated}.`);
}

main().catch((error) => {
  console.error(`Hall of Fame refresh failed: ${error.message}`);
  process.exit(1);
});
