/**
 * Tennis cumulative statistics parsing for school Sidearm pages.
 *
 * Tennis pages publish win-loss records as HTML tables. Newer pages also ship
 * the same rows in their Nuxt payload under overallIndividualStats ->
 * individualStats -> singles / doubles; older pages (for example Western
 * Michigan) only have the tables. A player can appear on several rows (one per
 * lineup position), so records are summed per athlete, like the page's Total
 * row. Team totals and percentage rows are never players.
 *
 * Only full-season tables are used (those with Overall, Dual, Tour and Conf
 * columns). Conference-only tables and doubles-pair tables are skipped.
 */

import { decodeHtmlEntities } from "./rosterParsing.mjs";
import { parseNuxtPayload, resolvePayload, personKey } from "./sidearmStatsParsing.mjs";

const FOOTER_NAMES = new Set(["total", "totals", "percentage", "team", "opponents"]);

function parseRecord(raw) {
  const text = String(raw ?? "")
    .replace(/\u00a0/g, " ")
    .trim();
  const match = text.match(/^(\d+)\s*[-\u2013]\s*(\d+)$/);
  if (!match) return null;
  return { wins: Number(match[1]), losses: Number(match[2]) };
}

function addRecord(records, category, segment, record) {
  if (!record) return;
  const group = records[category] || (records[category] = {});
  const existing = group[segment] || (group[segment] = { wins: 0, losses: 0 });
  existing.wins += record.wins;
  existing.losses += record.losses;
}

function newAccumulator() {
  return { name: "", bioId: undefined, number: undefined, records: {} };
}

function finishEntry(accumulator) {
  const stats = {};
  for (const category of ["singles", "doubles"]) {
    const segments = accumulator.records[category];
    if (!segments) continue;
    const hasAny = Object.values(segments).some((record) => record.wins + record.losses > 0);
    if (!hasAny) continue;
    for (const [segment, suffix] of [
      ["overall", "Overall"],
      ["dual", "Dual"],
      ["tour", "Tournament"],
      ["conf", "Conference"],
    ]) {
      const record = segments[segment];
      if (!record) continue;
      const total = record.wins + record.losses;
      if (total === 0 && segment !== "overall") continue;
      stats[`${category}${suffix}Wins`] = record.wins;
      stats[`${category}${suffix}Losses`] = record.losses;
      if (segment === "overall" && total > 0) {
        stats[`${category}WinPercentage`] = Number(((record.wins / total) * 100).toFixed(1));
      }
    }
  }
  if (Object.keys(stats).length === 0) return null;
  // Cumulative tennis pages carry old Sidearm roster bio ids that can differ
  // from the current roster page, so emit the name and stats only. Roster
  // matching uses the full name; a conflicting id must not block it.
  return { name: accumulator.name, stats };
}

function entriesFromAccumulators(accumulators) {
  const entries = new Map();
  for (const [key, accumulator] of accumulators) {
    const entry = finishEntry(accumulator);
    if (!entry) continue;
    const existing = entries.get(key);
    if (existing) {
      Object.assign(existing.stats, entry.stats);
      if (!existing.bioId && entry.bioId) existing.bioId = entry.bioId;
      if (!existing.number && entry.number) existing.number = entry.number;
    } else {
      entries.set(key, entry);
    }
  }
  return entries;
}

function parseTennisNuxt(html) {
  const array = parseNuxtPayload(html);
  if (!array) return new Map();
  const holder = array.find(
    (entry) =>
      entry && typeof entry === "object" && !Array.isArray(entry) && "overallIndividualStats" in entry,
  );
  if (!holder) return new Map();
  const overall = resolvePayload(array, holder.overallIndividualStats);
  const individual = overall && typeof overall === "object" ? overall.individualStats : null;
  if (!individual || typeof individual !== "object") return new Map();

  const accumulators = new Map();
  let rowsSeen = 0;
  for (const category of ["singles", "doubles"]) {
    const rows = Array.isArray(individual[category]) ? individual[category] : [];
    for (const row of rows) {
      if (!row || typeof row !== "object" || row.isAFooterStat) continue;
      const name = String(row.playerName || "").trim();
      if (!name || FOOTER_NAMES.has(name.toLowerCase())) continue;
      const bioId =
        row.playerRosterBioId && String(row.playerRosterBioId).trim() !== "-1"
          ? String(row.playerRosterBioId).trim()
          : undefined;
      const key = bioId ? `bio:${bioId}` : `name:${personKey(name)}`;
      let accumulator = accumulators.get(key);
      if (!accumulator) {
        accumulator = newAccumulator();
        accumulator.name = name;
        accumulator.bioId = bioId;
        accumulator.number = row.playerUniform ? String(row.playerUniform).trim() || undefined : undefined;
        accumulators.set(key, accumulator);
      }
      rowsSeen += 1;
      for (const segment of ["overall", "dual", "tour", "conf"]) {
        addRecord(accumulator.records, category, segment, parseRecord(row[segment]));
      }
    }
  }
  return rowsSeen > 0 ? entriesFromAccumulators(accumulators) : new Map();
}

function tableRows(tableHtml) {
  return [...tableHtml.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((row) =>
    [...row[1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((cell) =>
      decodeHtmlEntities(cell[1].replace(/<[^>]+>/g, " "))
        .replace(/\u00a0/g, " ")
        .replace(/\s+/g, " ")
        .trim(),
    ),
  );
}

function parseTennisTables(html) {
  const accumulators = new Map();
  for (const tableMatch of String(html).matchAll(/<table[\s\S]*?<\/table>/gi)) {
    const rows = tableRows(tableMatch[0]);
    if (rows.length === 0) continue;
    const headerIndex = rows.findIndex((row) => {
      const normalized = row.map((cell) => cell.toLowerCase());
      const first = normalized[0] || "";
      if (first !== "singles" && first !== "doubles") return false;
      if (!normalized.includes("overall")) return false;
      return normalized.includes("dual") && normalized.includes("tour") && normalized.includes("conf");
    });
    if (headerIndex < 0) continue;
    const header = rows[headerIndex].map((cell) => cell.toLowerCase());
    const category = header[0] === "singles" ? "singles" : "doubles";
    const columns = {
      overall: header.indexOf("overall"),
      dual: header.indexOf("dual"),
      tour: header.indexOf("tour"),
      conf: header.indexOf("conf"),
    };

    for (const row of rows.slice(headerIndex + 1)) {
      if (row.length < 2) continue;
      const name = row[0];
      const lowered = name.toLowerCase();
      if (!name || FOOTER_NAMES.has(lowered) || lowered === "nat'l" || lowered === "natl") continue;
      const key = `name:${personKey(name)}`;
      let accumulator = accumulators.get(key);
      if (!accumulator) {
        accumulator = newAccumulator();
        accumulator.name = name;
        accumulators.set(key, accumulator);
      }
      for (const [segment, column] of Object.entries(columns)) {
        if (column < 0) continue;
        addRecord(accumulator.records, category, segment, parseRecord(row[column]));
      }
    }
  }
  return entriesFromAccumulators(accumulators);
}

/** Parse one tennis cumulative stats page into player entries. */
export function parseTennisSeason(html) {
  const nuxt = parseTennisNuxt(html);
  if (nuxt.size > 0) return nuxt;
  return parseTennisTables(html);
}
