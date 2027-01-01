/**
 * Rowing regatta parsing helpers.
 *
 * Schools publish rowing schedules and occasional results/recaps on Sidearm
 * pages, but there is no reliable conference-wide boat-by-boat race feed.
 * These helpers only read published schedule/result tables. Missing boat
 * results stay missing; no times or boat assignments are invented.
 */

function decodeEntities(value) {
  return String(value ?? "")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;|&#x27;/g, "'")
    .replace(/&quot;|&#34;/g, '"')
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function clean(value) {
  return decodeEntities(String(value ?? "").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

/** Candidate recap/result links from an official rowing schedule page. */
export function parseRowingScheduleLinks(html, baseUrl = "https://example.com") {
  const text = String(html ?? "");
  const links = [];
  const seen = new Set();
  for (const match of text.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = decodeEntities(match[1]).trim();
    const label = clean(match[2]);
    if (!href || href.startsWith("#") || href.startsWith("mailto:")) continue;
    if (!/(recap|result|regatta|race|finish|day-?\d|news\/)/i.test(`${href} ${label}`)) continue;
    if (/(roster|schedule|tickets|sport-navigation|facebook|twitter|instagram)/i.test(href)) continue;
    let url;
    try {
      url = new URL(href, baseUrl).toString();
    } catch {
      continue;
    }
    if (seen.has(url)) continue;
    seen.add(url);
    links.push({ url, label });
    if (links.length >= 8) break;
  }
  return links;
}

function parseTimeToSeconds(raw) {
  const text = clean(raw);
  if (!text) return undefined;
  if (/^\d+:\d{1,2}(?::\d{1,2})?(?:\.\d+)?$/.test(text)) {
    const parts = text.split(":").map(Number);
    let value = 0;
    for (const part of parts) value = value * 60 + part;
    return Number.isFinite(value) ? value : undefined;
  }
  const seconds = Number(text);
  return Number.isFinite(seconds) ? seconds : undefined;
}

/**
 * Parse boat-by-boat result tables published on a school recap page.
 * Recognizes tables with a boat/event column, a place column and a time column.
 */
export function parseRowingRegattaResults(html) {
  const text = String(html ?? "");
  const titleMatch = text.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = clean(titleMatch ? titleMatch[1] : "");
  const rows = [];
  for (const tableMatch of text.matchAll(/<table\b[\s\S]*?<\/table>/gi)) {
    const table = tableMatch[0];
    const headMatch = table.match(/<thead\b[^>]*>([\s\S]*?)<\/thead>/i);
    const headRows = [...(headMatch ? headMatch[1] : table).matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)];
    const headers = headRows.length
      ? [...headRows[0][1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((cell) => clean(cell[1]).toUpperCase())
      : [];
    const boatIdx = headers.findIndex((h) => /\b(BOAT|CREW|SHELL|EVENT)\b/.test(h));
    const placeIdx = headers.findIndex((h) => /\b(PLACE|PL|FINISH|RANK)\b/.test(h));
    const timeIdx = headers.findIndex((h) => /\b(TIME|TIME\/PL|RESULT)\b/.test(h));
    if (boatIdx < 0 || placeIdx < 0 || timeIdx < 0) continue;
    const bodyMatch = table.match(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i);
    const body = bodyMatch ? bodyMatch[1] : table;
    for (const rowMatch of body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const cells = [...rowMatch[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((cell) => clean(cell[1]));
      if (cells.length <= Math.max(boatIdx, placeIdx, timeIdx)) continue;
      const boat = cells[boatIdx];
      const placeMatch = cells[placeIdx].match(/\b(\d+)(?:st|nd|rd|th)?\b/i);
      const place = placeMatch ? Number(placeMatch[1]) : undefined;
      const timeSeconds = parseTimeToSeconds(cells[timeIdx]);
      if (!boat || !Number.isFinite(place) || place <= 0) continue;
      rows.push({
        boat,
        ...(Number.isFinite(place) ? { place } : {}),
        ...(timeSeconds !== undefined ? { timeSeconds } : {}),
      });
    }
  }
  return { title, rows };
}

/** Aggregate published boat results into team stat keys; empty when none. */
export function summarizeRowingRegattaResults(results) {
  const rows = Array.isArray(results) ? results.filter((row) => row && Number.isFinite(row.place)) : [];
  if (rows.length === 0) return {};
  return {
    rowingBoatResults: rows.length,
    rowingBoatWins: rows.filter((row) => row.place === 1).length,
    rowingPodiumFinishes: rows.filter((row) => row.place <= 3).length,
    rowingBestFinish: Math.min(...rows.map((row) => row.place)),
  };
}
