/**
 * Wrestling statistics PDF parsing.
 *
 * Sidearm wrestling pages usually have no cumulative HTML table. Instead each
 * school links a stats PDF from its wrestling navigation: Buffalo, Central
 * Michigan, Kent State and Ohio publish one. The sheets have different
 * layouts, so each known layout maps its columns by the x position of the
 * text runs; blank cells are common and must not shift later columns.
 *
 * Only counts printed by the source are kept. A missing or "-" cell stays
 * absent; a printed 0 is kept as 0. Unknown layouts return no entries, which
 * keeps the previously verified numbers in the fetch pipeline.
 */

import {
  extractPdfPages,
  groupPdfLines,
  lineCells,
  lineCompactText,
  lineText,
} from "./pdfTextExtraction.mjs";
import { personKey } from "./sidearmStatsParsing.mjs";

const PREFIX = "wrestling";

function parseRecord(raw) {
  const match = String(raw ?? "")
    .replace(/\u00a0/g, " ")
    .trim()
    .match(/^(\d+)\s*[-\u2013]\s*(\d+)$/);
  if (!match) return null;
  return { wins: Number(match[1]), losses: Number(match[2]) };
}

function parseCount(raw) {
  const text = String(raw ?? "").trim();
  if (!/^\d+$/.test(text)) return undefined;
  return Number(text);
}

function addRecord(stats, label, record) {
  if (!record) return;
  stats[`${PREFIX}${label}Wins`] = record.wins;
  stats[`${PREFIX}${label}Losses`] = record.losses;
  if (label === "Overall" && record.wins + record.losses > 0) {
    stats[`${PREFIX}WinPercentage`] = Number(
      ((record.wins / (record.wins + record.losses)) * 100).toFixed(1),
    );
  }
}

function addCount(stats, label, raw) {
  const value = parseCount(raw);
  if (value !== undefined) stats[`${PREFIX}${label}`] = value;
}

function normalizeWrestlerName(raw) {
  return String(raw ?? "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isValidWrestlerName(name) {
  if (!name || name.length > 48) return false;
  if (!/^[A-Za-z][A-Za-z' .\u2019-]*$/.test(name)) return false;
  if (
    /\b(record|tournament|wrestler|schedule|results|date|opponent|overall|national|rankings|last|updated|university|wrestling|finishes)\b/i.test(
      name,
    )
  ) {
    return false;
  }
  return name.split(/\s+/).filter(Boolean).length >= 2;
}

function mapCells(cells, anchors, tolerance) {
  const mapped = new Array(anchors.length).fill("");
  for (const cell of cells) {
    let best = -1;
    let bestDistance = Infinity;
    for (let i = 0; i < anchors.length; i += 1) {
      const distance = Math.abs(cell.x - anchors[i]);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = i;
      }
    }
    if (best >= 0 && bestDistance <= tolerance) {
      mapped[best] = mapped[best] ? `${mapped[best]} ${cell.text}` : cell.text;
    }
  }
  return mapped;
}

function addEntry(entries, name, stats) {
  if (Object.keys(stats).length === 0) return;
  const key = `name:${personKey(name)}`;
  if (!entries.has(key)) entries.set(key, { name, stats });
}

function detectFormat(lines) {
  for (let index = 0; index < lines.length; index += 1) {
    const compact = lineCompactText(lines[index]);
    if (/Wrestler\s*W-L/i.test(compact) && /Falls/i.test(compact) && /N\(2\)/i.test(compact)) {
      return { format: "buffalo", headerIndex: index };
    }
    if (/Wt\.?\s*Wrestler\s*Season/i.test(compact) && /Falls\s*TF\s*MD\s*SV/i.test(compact)) {
      return { format: "ohio", headerIndex: index };
    }
    if (/Name\s*WT\s*Record/i.test(compact) && /Dual/i.test(compact) && /Tourney/i.test(compact)) {
      return { format: "kentstate", headerIndex: index };
    }
    if (/Name\s*WT\s*Rank/i.test(compact) && /Wins\s*Fall\s*TF\s*MD/i.test(compact)) {
      return { format: "cmu", headerIndex: index };
    }
  }
  return null;
}

/** Buffalo: Wrestler, Overall W-L, Dual W-L, MAC Dual W-L, Falls ... Career W-L. */
function parseBuffalo(lines, headerIndex) {
  const entries = new Map();
  const headerCells = lineCells(lines[headerIndex]);
  const anchors = headerCells.map((cell) => cell.x);
  if (anchors.length !== 14) return entries;

  for (let index = headerIndex + 1; index < lines.length; index += 1) {
    const line = lines[index];
    const compact = lineCompactText(line);
    if (
      /^Date/i.test(compact) ||
      /^Opponent/i.test(compact) ||
      /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/i.test(compact)
    ) {
      break;
    }
    const cells = lineCells(line);
    if (cells.length < 3) continue;
    const mapped = mapCells(cells, anchors, 18);
    const name = normalizeWrestlerName(mapped[0]);
    if (!isValidWrestlerName(name)) break;
    const stats = {};
    addRecord(stats, "Overall", parseRecord(mapped[1]));
    addRecord(stats, "Dual", parseRecord(mapped[2]));
    addRecord(stats, "Conference", parseRecord(mapped[3]));
    addCount(stats, "Falls", mapped[4]);
    addCount(stats, "TechnicalFalls", mapped[5]);
    addCount(stats, "Takedowns", mapped[6]);
    addCount(stats, "NearFall2", mapped[7]);
    addCount(stats, "NearFall3", mapped[8]);
    addCount(stats, "NearFall4", mapped[9]);
    addCount(stats, "Reversals", mapped[10]);
    addCount(stats, "Escapes", mapped[11]);
    addCount(stats, "RidingTime", mapped[12]);
    const career = parseRecord(mapped[13]);
    if (career) {
      stats[`${PREFIX}CareerWins`] = career.wins;
      stats[`${PREFIX}CareerLosses`] = career.losses;
    }
    addEntry(entries, name, stats);
  }
  return entries;
}

/** Kent State: Name, WT, Record, Dual, MAC, Tourney. */
function parseKentState(lines, headerIndex) {
  const entries = new Map();
  const headerCells = lineCells(lines[headerIndex]);
  const anchors = headerCells.map((cell) => cell.x);
  if (anchors.length !== 6) return entries;

  for (let index = headerIndex + 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (/WRESTLER\s*WIN/i.test(lineCompactText(line))) break;
    const cells = lineCells(line);
    if (cells.length < 3) continue;
    const mapped = mapCells(cells, anchors, 16);
    const name = normalizeWrestlerName(mapped[0]);
    if (!isValidWrestlerName(name)) break;
    if (!/^\d{2,3}$/.test(String(mapped[1]).trim())) break;
    const stats = {};
    addRecord(stats, "Overall", parseRecord(mapped[2]));
    addRecord(stats, "Dual", parseRecord(mapped[3]));
    addRecord(stats, "Conference", parseRecord(mapped[4]));
    addRecord(stats, "Tournament", parseRecord(mapped[5]));
    addEntry(entries, name, stats);
  }
  return entries;
}

/**
 * Central Michigan: Name, WT, NCAA Rank*, MAC Rank, Overall Record, Dual
 * Record, MAC Record, Trn. Record, Bonus Wins, Fall, TF, MD. The two header
 * lines provide the 12 column anchors; blank rank/count cells leave gaps.
 */
function parseCentralMichigan(lines, headerIndex) {
  const entries = new Map();
  const rawAnchors = [];
  if (headerIndex > 0) {
    rawAnchors.push(...lineCells(lines[headerIndex - 1]).map((cell) => cell.x));
  }
  rawAnchors.push(...lineCells(lines[headerIndex]).map((cell) => cell.x));
  rawAnchors.sort((a, b) => a - b);
  const anchors = [];
  for (const x of rawAnchors) {
    if (anchors.length === 0 || x - anchors[anchors.length - 1] > 8) anchors.push(x);
  }
  if (anchors.length !== 12) return entries;

  for (let index = headerIndex + 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (/National\s*rankings/i.test(lineCompactText(line))) break;
    const cells = lineCells(line);
    if (cells.length < 3) continue;
    const mapped = mapCells(cells, anchors, 20);
    const name = normalizeWrestlerName(mapped[0]);
    if (!isValidWrestlerName(name)) break;
    if (!/^\d{2,3}$/.test(String(mapped[1]).trim())) break;
    const stats = {};
    addRecord(stats, "Overall", parseRecord(mapped[4]));
    addRecord(stats, "Dual", parseRecord(mapped[5]));
    addRecord(stats, "Conference", parseRecord(mapped[6]));
    addRecord(stats, "Tournament", parseRecord(mapped[7]));
    addCount(stats, "BonusWins", mapped[8]);
    addCount(stats, "Falls", mapped[9]);
    addCount(stats, "TechnicalFalls", mapped[10]);
    addCount(stats, "MajorDecisions", mapped[11]);
    addEntry(entries, name, stats);
  }
  return entries;
}

/**
 * Ohio: Wt., Wrestler, Season W-L, Dual W-L, MAC W-L, Falls, TF, MD, SV,
 * then placement columns. The header prints "Season", "Dual" and "MAC" in
 * one text run, so the three record columns are anchored from the x positions
 * of the data cells between the Season header and the Falls header.
 */
function parseOhio(lines, headerIndex) {
  const entries = new Map();
  const headerCells = lineCells(lines[headerIndex]);
  const findCell = (test) => headerCells.find((cell) => test(cell.text.toLowerCase()));
  const wtCell = findCell((text) => text.startsWith("wt"));
  const nameCell = findCell((text) => text.includes("wrestler"));
  const seasonCell = findCell((text) => text.includes("season"));
  const fallsCell = findCell((text) => text === "falls");
  const tfCell = findCell((text) => text === "tf");
  const mdCell = findCell((text) => text === "md");
  const svCell = findCell((text) => text === "sv");
  if (!wtCell || !nameCell || !seasonCell || !fallsCell || !tfCell || !mdCell || !svCell) {
    return entries;
  }

  const seedAnchors = [wtCell.x, nameCell.x];
  const candidates = [];
  for (let index = headerIndex + 1; index < lines.length; index += 1) {
    const line = lines[index];
    const compact = lineCompactText(line);
    if (/^(st|nd|rd|th)\b/i.test(compact)) continue;
    const cells = lineCells(line);
    if (cells.length < 2) continue;
    const seed = mapCells(cells, seedAnchors, 15);
    const weight = String(seed[0]).trim();
    const name = normalizeWrestlerName(seed[1]);
    if (!/^\d{2,3}$/.test(weight) || !isValidWrestlerName(name)) {
      if (candidates.length > 0) break;
      continue;
    }
    candidates.push({ cells, weight, name });
  }

  // Cluster the record cells between Season and Falls into Season, Dual, MAC.
  const positions = [];
  for (const row of candidates) {
    for (const cell of row.cells) {
      if (cell.x > seasonCell.x - 15 && cell.x < fallsCell.x - 8) positions.push(cell.x);
    }
  }
  positions.sort((a, b) => a - b);
  const clusters = [];
  for (const x of positions) {
    const last = clusters[clusters.length - 1];
    if (!last || x - last.max > 15) {
      clusters.push({ min: x, max: x, sum: x, count: 1 });
    } else {
      last.max = x;
      last.sum += x;
      last.count += 1;
    }
  }
  if (clusters.length < 3) return entries;
  const anchors = [
    wtCell.x,
    nameCell.x,
    clusters[0].sum / clusters[0].count,
    clusters[1].sum / clusters[1].count,
    clusters[2].sum / clusters[2].count,
    fallsCell.x,
    tfCell.x,
    mdCell.x,
    svCell.x,
  ];

  for (const row of candidates) {
    const mapped = mapCells(row.cells, anchors, 16);
    const name = normalizeWrestlerName(mapped[1]) || row.name;
    const stats = {};
    addRecord(stats, "Overall", parseRecord(mapped[2]));
    addRecord(stats, "Dual", parseRecord(mapped[3]));
    addRecord(stats, "Conference", parseRecord(mapped[4]));
    addCount(stats, "Falls", mapped[5]);
    addCount(stats, "TechnicalFalls", mapped[6]);
    addCount(stats, "MajorDecisions", mapped[7]);
    addCount(stats, "SuddenVictoryWins", mapped[8]);
    addEntry(entries, name, stats);
  }
  return entries;
}

/** Detect a season label such as "2026-27" in a PDF file name. */
export function wrestlingSeasonFromFileName(href) {
  let fileName = String(href ?? "").split(/[?#]/)[0].split("/").pop() ?? "";
  try {
    fileName = decodeURIComponent(fileName);
  } catch {
    // Keep the raw name.
  }
  const fourDigit = fileName.match(/(20\d{2})[-_](\d{2})(?!\d)/);
  if (fourDigit) return `${fourDigit[1]}-${fourDigit[2]}`;
  const twoDigit = fileName.match(/(?<!\d)(\d{2})[-_](\d{2})(?!\d)/);
  if (twoDigit && Number(twoDigit[2]) === Number(twoDigit[1]) + 1) {
    return `20${twoDigit[1]}-${twoDigit[2]}`;
  }
  return null;
}

/** Detect a season label such as "2025-26" in extracted PDF text. */
export function wrestlingSeasonFromText(text) {
  for (const match of String(text ?? "").matchAll(/(20\d{2})\s*[-\u2013]\s*(\d{2}|20\d{2})(?!\d)/g)) {
    const start = Number(match[1]);
    const endRaw = match[2];
    const end =
      endRaw.length === 4
        ? Number(endRaw)
        : Math.floor(start / 100) * 100 + Number(endRaw) + (Number(endRaw) < start % 100 ? 100 : 0);
    if (end === start + 1) return `${start}-${String(end).slice(-2)}`;
  }
  return null;
}

function collectLines(buffer) {
  const lines = [];
  for (const page of extractPdfPages(buffer)) {
    for (const line of groupPdfLines(page.items)) {
      if (line.items.some((item) => item.text.trim())) lines.push(line);
    }
  }
  return lines;
}

/**
 * Parse one wrestling stats PDF. Returns the detected layout, player entries
 * keyed by name, and the page text (for season detection when the file name
 * has no season).
 */
export function parseWrestlingPdf(buffer) {
  const lines = collectLines(buffer);
  const text = lines.map((line) => lineText(line)).join("\n");
  const detected = detectFormat(lines);
  if (!detected) {
    return { format: null, entries: new Map(), text, season: wrestlingSeasonFromText(text) };
  }
  let entries;
  switch (detected.format) {
    case "buffalo":
      entries = parseBuffalo(lines, detected.headerIndex);
      break;
    case "kentstate":
      entries = parseKentState(lines, detected.headerIndex);
      break;
    case "cmu":
      entries = parseCentralMichigan(lines, detected.headerIndex);
      break;
    case "ohio":
      entries = parseOhio(lines, detected.headerIndex);
      break;
    default:
      entries = new Map();
  }
  return { format: detected.format, entries, text, season: wrestlingSeasonFromText(text) };
}
