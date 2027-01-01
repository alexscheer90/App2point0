/**
 * Dependency-free TFRRS HTML parsers for cross country and track & field.
 *
 * Verified against TFRRS pages on 2027-01-01. The site uses server-rendered
 * HTML:
 *   - Team pages: roster table rows link to `/athletes/<id>/...`; the first
 *     `top_qualifiers/...` link is the current performance list; sibling team
 *     links point to the same school's cross country and track teams.
 *   - Top qualifier pages: each event is a `.custom-table-title` heading (h3)
 *     followed by `.performance-list-row` rows. Columns carry
 *     `data-label` values ("Year", "Time"/"Mark", "Conv", "Meet", "Meet Date").
 *   - Cross country meet pages: each result table follows an h3 heading such as
 *     "Collegiate 6K - Women Team Results (6k)" or "Individual Results (8k)".
 *     Team tables have PL / Team / Total Time / Avg. Time / Score; individual
 *     tables have PL / NAME / YEAR / TEAM / Avg. Mile / TIME / SCORE.
 *
 * Only finite numeric values are returned. Missing, DNS, DNF, NM and foul
 * marks are never turned into zeroes.
 */

const TFRRS_ORIGIN = "https://www.tfrrs.org";

const NAMED_ENTITIES = {
  amp: "&",
  quot: '"',
  apos: "'",
  lt: "<",
  gt: ">",
  nbsp: " ",
  ndash: "\u2013",
  mdash: "\u2014",
  rsquo: "\u2019",
  lsquo: "\u2018",
  uarr: "\u2191",
  darr: "\u2193",
};

function decodeEntities(value) {
  return String(value ?? "")
    .replace(/&#x([0-9a-fA-F]+);/g, (_match, hex) => {
      try {
        return String.fromCodePoint(parseInt(hex, 16));
      } catch {
        return "";
      }
    })
    .replace(/&#(\d+);/g, (_match, code) => {
      try {
        return String.fromCodePoint(Number(code));
      } catch {
        return "";
      }
    })
    .replace(/&([a-zA-Z]+);/g, (match, name) => NAMED_ENTITIES[name] ?? match);
}

function stripTags(value) {
  return decodeEntities(String(value ?? "").replace(/<[^>]*>/g, " "));
}

function cleanText(value) {
  return stripTags(value)
    .replace(/\u00a0/g, " ")
    .replace(/[\u2191\u2193]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanTitle(value) {
  return cleanText(value)
    .replace(/^TFRRS\s*\|\s*/i, "")
    .replace(/\s*-\s*Meet Results\s*$/i, "")
    .trim();
}

/** Normalize a name for matching: lowercase letters and digits only. */
function nameKey(value) {
  return cleanText(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

/** "Abuaun, Majid" -> "Majid Abuaun"; "Bryant , Khalil" -> "Khalil Bryant". */
function displayName(rosterName) {
  const raw = cleanText(rosterName);
  if (!raw) return "";
  if (!raw.includes(",")) return raw;
  const [last, ...rest] = raw.split(",");
  const first = rest.join(",").trim();
  return [first, last.trim()].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
}

function absoluteUrl(href) {
  const raw = decodeEntities(String(href ?? "")).trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith("//")) return `https:${raw}`;
  if (raw.startsWith("/")) return `${TFRRS_ORIGIN}${raw}`;
  return `${TFRRS_ORIGIN}/${raw}`;
}

function athleteIdFromHref(href) {
  const match = String(href ?? "").match(/\/athletes\/(\d+)(?:\/|[?#]|$)/i);
  return match ? match[1] : null;
}

function parseTimeToSeconds(raw) {
  const text = cleanText(raw).replace(/,/g, "");
  if (!text) return undefined;
  if (/^[0-9]+(?::[0-9]{1,2}){1,2}(?:\.[0-9]+)?$/.test(text)) {
    const parts = text.split(":").map(Number);
    if (parts.some((part) => !Number.isFinite(part))) return undefined;
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
  }
  if (/^[0-9]+(?:\.[0-9]+)?$/.test(text)) {
    const value = Number(text);
    return Number.isFinite(value) ? value : undefined;
  }
  return undefined;
}

function parseNumber(raw) {
  const text = cleanText(raw).replace(/,/g, "");
  const match = text.match(/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/);
  if (!match) return undefined;
  const value = Number(text);
  return Number.isFinite(value) ? value : undefined;
}

function parseMarkToMeters(raw) {
  const text = cleanText(raw).replace(/,/g, "");
  const metric = text.match(/([+-]?\d+(?:\.\d+)?)\s*m\b/i);
  if (metric) {
    const value = Number(metric[1]);
    return Number.isFinite(value) ? value : undefined;
  }
  // A plain number in a metric marks column is still a distance in metres.
  return parseNumber(text);
}

function parsePlace(raw) {
  const text = cleanText(raw);
  if (!text) return undefined;
  const match = text.match(/^T?\s*(\d+)/i);
  if (!match) return undefined;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : undefined;
}

function parseScore(raw) {
  const value = parseNumber(raw);
  return value !== undefined && value >= 0 ? value : undefined;
}

function tableRows(tableHtml) {
  const rows = [];
  const rowRegex = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  for (const match of String(tableHtml).matchAll(rowRegex)) {
    const cells = [];
    const cellRegex = /<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi;
    for (const cell of match[1].matchAll(cellRegex)) {
      cells.push(cleanText(cell[1]));
    }
    rows.push(cells);
  }
  return rows;
}

function tableHeader(tableHtml) {
  const head = String(tableHtml).match(/<thead\b[^>]*>([\s\S]*?)<\/thead>/i);
  const scope = head ? head[1] : tableHtml;
  const rows = tableRows(scope);
  return rows[0] ?? [];
}

function headerIndex(headers, matcher) {
  return headers.findIndex((header) => matcher(cleanText(header).toUpperCase()));
}

function parseDistanceMeters(text) {
  const match = String(text ?? "").match(/\b(\d+(?:\.\d+)?)\s*k(?:m)?\b/i);
  if (!match) return undefined;
  const value = Number(match[1]) * 1000;
  return Number.isFinite(value) ? value : undefined;
}

/* ------------------------------------------------------------------ team */

/**
 * Parse a TFRRS team page (track & field or cross country).
 *
 * @param {string} html Raw team page HTML.
 * @returns {{
 *   title: string,
 *   roster: Array<{ athleteId: string|null, name: string, rosterName: string, year: string, href: string|null }>,
 *   topQualifiersUrl: string|null,
 *   xcHref: string|null,
 *   tfHref: string|null
 * }}
 */
export function parseTfrrsTeamPage(html) {
  const text = String(html ?? "");
  const title = cleanTitle((text.match(/<title[^>]*>([\s\S]*?)<\/title>/i) ?? [])[1] ?? "");

  // Gender helps choose the same school's sibling team when both men's and
  // women's links are present on the page.
  const isWomen = /\bwomen'?s?\b/i.test(title);
  const isMen = /\bmen'?s?\b/i.test(title) && !isWomen;
  const genderMarker = isWomen ? "_f_" : isMen ? "_m_" : null;

  const teamLinks = [];
  for (const match of text.matchAll(/href="([^"]*\/teams\/(xc|tf)\/[^"]*)"/gi)) {
    const url = absoluteUrl(match[1]);
    if (url && !teamLinks.includes(url)) teamLinks.push(url);
  }
  const pickTeamLink = (kind) => {
    const candidates = teamLinks.filter((url) => new RegExp(`/teams/${kind}/`, "i").test(url));
    if (candidates.length === 0) return null;
    if (genderMarker) return candidates.find((url) => url.includes(genderMarker)) ?? null;
    return candidates[0];
  };

  let xcHref = pickTeamLink("xc");
  let tfHref = pickTeamLink("tf");

  // A team page does not link to itself, and the sibling link with the same
  // gender can be absent when a school sponsors only one of the two sports.
  // Derive the missing team URL from the matching-gender sibling; the file name
  // is the same for both teams (`..._m_Akron.html`, `..._f_Akron.html`).
  const selfKind = /\btrack\s*(?:&|and)\s*field\b/i.test(title)
    ? "tf"
    : /\bcross\s*country\b/i.test(title)
      ? "xc"
      : null;
  if (selfKind === "tf") {
    if (!tfHref && xcHref) tfHref = xcHref.replace("/teams/xc/", "/teams/tf/");
    if (!xcHref && tfHref) xcHref = tfHref.replace("/teams/tf/", "/teams/xc/");
  } else if (selfKind === "xc") {
    if (!xcHref && tfHref) xcHref = tfHref.replace("/teams/tf/", "/teams/xc/");
    if (!tfHref && xcHref) tfHref = xcHref.replace("/teams/xc/", "/teams/tf/");
  } else {
    if (!xcHref && tfHref) xcHref = tfHref.replace("/teams/tf/", "/teams/xc/");
    if (!tfHref && xcHref) tfHref = xcHref.replace("/teams/xc/", "/teams/tf/");
  }

  const topMatch = text.match(/href="([^"]*top_qualifiers\/[^"]*)"/i);
  const topQualifiersUrl = topMatch ? absoluteUrl(topMatch[1]) : null;

  const roster = [];
  for (const tableMatch of text.matchAll(/<table\b[\s\S]*?<\/table>/gi)) {
    const table = tableMatch[0];
    const rows = tableRows(table);
    if (rows.length === 0) continue;
    const headerIndexRow = rows.findIndex((row) =>
      row.some((cell) => /^name$/i.test(cell.trim())) && row.some((cell) => /^year$/i.test(cell.trim())),
    );
    if (headerIndexRow < 0) continue;
    const headers = rows[headerIndexRow].map((cell) => cell.trim().toUpperCase());
    const nameColumn = headers.findIndex((header) => header === "NAME");
    const yearColumn = headers.findIndex((header) => header === "YEAR");
    const links = [...table.matchAll(/<a\b[^>]*href="([^"]*\/athletes\/[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi)];
    if (links.length === 0) continue;

    for (const link of links) {
      const athleteId = athleteIdFromHref(link[1]);
      if (!athleteId) continue;
      const rosterName = cleanText(link[2]);
      if (!rosterName) continue;
      // Resolve the row's YEAR cell from the HTML row that holds this link.
      let year = "";
      for (const rowMatch of table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
        if (!rowMatch[1].includes(link[0].slice(0, Math.min(link[0].length, 80)))) continue;
        const cells = tableRows(`<tr>${rowMatch[1]}</tr>`)[0] ?? [];
        if (yearColumn >= 0 && cells[yearColumn] !== undefined) year = cells[yearColumn];
        if (!year && nameColumn >= 0) {
          const nextCell = cells[nameColumn + 1];
          if (nextCell && /^(FR|SO|JR|SR|GR|[A-Z]{2,3})/i.test(nextCell)) year = nextCell;
        }
        break;
      }
      roster.push({
        athleteId,
        name: displayName(rosterName),
        rosterName,
        year,
        href: absoluteUrl(link[1]),
      });
    }
    break;
  }

  // Meet-result links from the DATE / MEET table(s) on the team page.
  const meets = [];
  const seenMeets = new Set();
  for (const tableMatch of text.matchAll(/<table\b[\s\S]*?<\/table>/gi)) {
    const table = tableMatch[0];
    const rows = tableRows(table);
    if (rows.length === 0) continue;
    const headerIndexRow = rows.findIndex(
      (row) =>
        row.some((cell) => /^DATE$/i.test(cell.trim())) &&
        row.some((cell) => /^MEET$/i.test(cell.trim())),
    );
    if (headerIndexRow < 0) continue;
    const rowMatches = [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)];
    for (const rowMatch of rowMatches) {
      const row = rowMatch[1];
      const link = row.match(/href="([^"]*\/results\/(?:xc\/)?\d+\/[^"]*)"[^>]*>([\s\S]*?)<\/a>/i);
      if (!link) continue;
      const url = absoluteUrl(link[1]);
      if (!url || seenMeets.has(url)) continue;
      const cells = tableRows(`<tr>${row}</tr>`)[0] ?? [];
      const date = cells[0] ?? "";
      const name = cleanText(link[2]) || cells[1] || "";
      const kind = /\/results\/xc\//i.test(url) ? "xc" : "tf";
      seenMeets.add(url);
      meets.push({
        date,
        name,
        url,
        kind,
        discipline: classifyTfrrsDiscipline(name, date, url),
      });
    }
  }

  return { title, roster, topQualifiersUrl, xcHref, tfHref, meets };
}

/**
 * Classify a TFRRS meet as indoor track, outdoor track or cross country.
 * Cross country URLs/names are definitive; indoor/outdoor use the meet name
 * and, when absent, the month of the meet date.
 */
export function classifyTfrrsDiscipline(name, dateOrText = "", url = "") {
  const text = `${name ?? ""} ${dateOrText ?? ""}`;
  if (/\/results\/xc\//i.test(url) || /cross\s*country|xc\b/i.test(text)) return "cross_country";
  if (/\bindoor\b|\bindoors\b/i.test(text)) return "indoor";
  if (/\boutdoor\b|\boutdoors\b/i.test(text)) return "outdoor";
  const monthMatch = String(dateOrText ?? "").match(
    /\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?\s+\d/i,
  );
  if (monthMatch) {
    const month = MONTHS_FOR_DISCIPLINE.get(monthMatch[1].toLowerCase().replace(/\.$/, ""));
    if (month) return month <= 3 || month === 12 ? "indoor" : month >= 4 && month <= 7 ? "outdoor" : "cross_country";
  }
  return "track";
}

const MONTHS_FOR_DISCIPLINE = new Map([
  ["january", 1], ["february", 2], ["march", 3], ["april", 4], ["may", 5], ["june", 6],
  ["july", 7], ["august", 8], ["september", 9], ["october", 10], ["november", 11], ["december", 12],
  ["jan", 1], ["feb", 2], ["mar", 3], ["apr", 4], ["jun", 6], ["jul", 7], ["aug", 8],
  ["sep", 9], ["sept", 9], ["oct", 10], ["nov", 11], ["dec", 12],
]);

export function tfrrsTrackEventKey(heading) {
  const cleaned = cleanText(heading).replace(/^(mens?|women'?s?)\s+/i, "");
  return eventKeyForHeading(cleaned);
}

export function tfrrsMarkValue(key, raw) {
  return eventValueFor(key, raw);
}

export function betterTfrrsValue(key, previous, next) {
  return betterValue(key, previous, next);
}

/**
 * Parse a TFRRS track meet page: returns the meet title/date and the event
 * result links (Compiled links are ignored).
 */
export function parseTfrrsMeetPage(html) {
  const text = String(html ?? "");
  const title = cleanTitle((text.match(/<title[^>]*>([\s\S]*?)<\/title>/i) ?? [])[1] ?? "");
  const meetDate = parseMeetDate(text, title);
  const events = [];
  const seen = new Set();
  for (const match of text.matchAll(/href="([^"]*\/results\/\d+\/(\d+)\/[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const name = cleanText(match[3]);
    if (!name || /^compiled$/i.test(name)) continue;
    const url = absoluteUrl(match[1]);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    events.push({ name, url });
  }
  return { title, meetDate, discipline: classifyTfrrsDiscipline(title, meetDate), events };
}

/**
 * Parse a single TFRRS track event result page. Returns every competing row
 * with all time/mark cells after the team column so the caller can choose the
 * best mark for the athlete.
 */
export function parseTfrrsEventResults(html) {
  const rows = [];
  const text = String(html ?? "");
  const title = cleanTitle((text.match(/<title[^>]*>([\s\S]*?)<\/title>/i) ?? [])[1] ?? "");
  for (const tableMatch of text.matchAll(/<table\b[\s\S]*?<\/table>/gi)) {
    const table = tableMatch[0];
    const headMatch = table.match(/<thead\b[^>]*>([\s\S]*?)<\/thead>/i);
    const headers = tableRows(headMatch ? headMatch[1] : table)[0] || [];
    const upper = headers.map((header) => cleanText(header).toUpperCase());
    const nameIdx = upper.findIndex((h) => h === "NAME");
    const teamIdx = upper.findIndex((h) => h === "TEAM");
    const placeIdx = upper.findIndex((h) => h === "PL");
    const yearIdx = upper.findIndex((h) => h === "YEAR" || h.includes("YEAR"));
    if (nameIdx < 0 || teamIdx < 0) continue;
    const bodyMatch = table.match(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i);
    const body = bodyMatch ? bodyMatch[1] : table;
    for (const rowMatch of body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const rowHtml = rowMatch[1];
      const cellMatches = [...rowHtml.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)];
      if (cellMatches.length === 0) continue;
      const cells = cellMatches.map((cell) => cleanText(cell[1]));
      const nameHtml = cellMatches[nameIdx]?.[1] ?? "";
      const anchor = nameHtml.match(/<a\b[^>]*href="([^"]*\/athletes\/[^"]*)"[^>]*>([\s\S]*?)<\/a>/i);
      const rosterName = cleanText(anchor ? anchor[2] : cells[nameIdx]);
      if (!rosterName) continue;
      const teamName = cells[teamIdx] || "";
      const marks = [];
      for (let i = teamIdx + 1; i < cells.length; i += 1) {
        const value = cleanText(cells[i]);
        if (!value) continue;
        if (/^(DNS|DNF|NM|FOUL|DQ|NT)$/i.test(value)) continue;
        if (!/^[+\-]?\d/.test(value)) continue;
        marks.push(value);
      }
      if (marks.length === 0) continue;
      rows.push({
        place: parsePlace(cells[placeIdx >= 0 ? placeIdx : 0]),
        name: displayName(rosterName),
        rosterName,
        athleteId: anchor ? athleteIdFromHref(anchor[1]) : null,
        year: yearIdx >= 0 ? cells[yearIdx] || "" : "",
        teamName,
        marks,
        mark: marks[0],
      });
    }
  }
  return { title, rows };
}

/**
 * Parse the season <option> list on a TFRRS team page.
 *
 * @param {string} html Raw team page HTML.
 * @returns {Array<{ value: string, label: string }>}
 */
export function parseTfrrsSeasonOptions(html) {
  const options = [];
  const regex = /<option\b([^>]*)>([\s\S]*?)<\/option>/gi;
  for (const match of String(html ?? "").matchAll(regex)) {
    const valueMatch = match[1].match(/\bvalue\s*=\s*["']([^"']*)["']/i);
    const value = valueMatch ? valueMatch[1].trim() : "";
    const label = cleanText(match[2]);
    if (!value || !label || !/^\d+$/.test(value)) continue;
    options.push({ value, label });
  }
  return options;
}

/* --------------------------------------------------------- top qualifiers */

const TRACK_EVENT_KEYS = new Map([
  ["60meters", "track60mSeconds"],
  ["60m", "track60mSeconds"],
  ["60meterdash", "track60mSeconds"],
  ["60hurdles", "track60mHurdlesSeconds"],
  ["60mhurdles", "track60mHurdlesSeconds"],
  ["60mh", "track60mHurdlesSeconds"],
  ["60meterhurdles", "track60mHurdlesSeconds"],
  ["100meters", "track100mSeconds"],
  ["100m", "track100mSeconds"],
  ["200meters", "track200mSeconds"],
  ["200m", "track200mSeconds"],
  ["400meters", "track400mSeconds"],
  ["400m", "track400mSeconds"],
  ["800meters", "track800mSeconds"],
  ["800m", "track800mSeconds"],
  ["1000meters", "track1000mSeconds"],
  ["1000m", "track1000mSeconds"],
  ["1500meters", "track1500mSeconds"],
  ["1500m", "track1500mSeconds"],
  ["mile", "trackMileSeconds"],
  ["milerun", "trackMileSeconds"],
  ["3000meters", "track3000mSeconds"],
  ["3000m", "track3000mSeconds"],
  ["3000msteeplechase", "track3000mSteeplechaseSeconds"],
  ["5000meters", "track5000mSeconds"],
  ["5000m", "track5000mSeconds"],
  ["10000meters", "track10000mSeconds"],
  ["10000m", "track10000mSeconds"],
  ["highjump", "trackHighJumpMeters"],
  ["polevault", "trackPoleVaultMeters"],
  ["longjump", "trackLongJumpMeters"],
  ["triplejump", "trackTripleJumpMeters"],
  ["shotput", "trackShotPutMeters"],
  ["weightthrow", "trackWeightThrowMeters"],
  ["discus", "trackDiscusThrowMeters"],
  ["discusthrow", "trackDiscusThrowMeters"],
  ["hammer", "trackHammerThrowMeters"],
  ["hammerthrow", "trackHammerThrowMeters"],
  ["javelin", "trackJavelinThrowMeters"],
  ["javelinthrow", "trackJavelinThrowMeters"],
  ["heptathlon", "trackHeptathlonPoints"],
  ["pentathlon", "trackPentathlonPoints"],
  ["decathlon", "trackDecathlonPoints"],
]);

function eventKeyForHeading(heading) {
  let text = cleanText(heading);
  // Remove a nested "Top" link label and parenthetical notes like "(Indoors)".
  text = text.replace(/\bTop\b\s*[↑↓]?/g, " ").replace(/\([^)]*\)/g, " ");
  const compact = text.toLowerCase().replace(/[^a-z0-9]+/g, "");
  if (TRACK_EVENT_KEYS.has(compact)) return TRACK_EVENT_KEYS.get(compact);
  // Common wording variants that are not exact map keys.
  if (/^60(m|meters?)?(hurdles?|h)$/.test(compact)) return "track60mHurdlesSeconds";
  if (/^60(m|meters?)?(dash)?$/.test(compact)) return "track60mSeconds";
  if (/^mile/.test(compact)) return "trackMileSeconds";
  if (/^(highjump|polevault|longjump|triplejump|shotput|weightthrow|discus|hammer|javelin)/.test(compact)) {
    return TRACK_EVENT_KEYS.get(compact.replace(/throw$/, "").replace(/^discus$/, "discus")) ??
      TRACK_EVENT_KEYS.get(compact);
  }
  for (const [name, key] of TRACK_EVENT_KEYS) {
    if (compact.startsWith(name) && compact.length <= name.length + 8) return key;
  }
  return null;
}

function eventValueFor(key, raw) {
  if (!key) return undefined;
  if (key.endsWith("Seconds")) return parseTimeToSeconds(raw);
  if (key.endsWith("Meters")) return parseMarkToMeters(raw);
  if (key.endsWith("Points")) {
    const text = cleanText(raw).replace(/,/g, "");
    return parseNumber(text);
  }
  return parseNumber(raw);
}

function betterValue(key, previous, next) {
  if (previous === undefined) return next;
  if (next === undefined) return previous;
  return key.endsWith("Seconds") ? Math.min(previous, next) : Math.max(previous, next);
}

/** Parse one `.performance-list-row` row from the top qualifier page. */
function parsePerformanceRow(rowHtml) {
  const columns = new Map();
  const columnRegex = /<div\b[^>]*class="([^"]*\bcol-[a-z-]+\b[^"]*)"[^>]*data-label="([^"]*)"[^>]*>([\s\S]*?)<\/div>/gi;
  for (const match of String(rowHtml).matchAll(columnRegex)) {
    const label = cleanText(match[2]).toLowerCase();
    // The first cell with a label wins for duplicate labels; for Mark/Time we
    // prefer the metric mark/time column over any converted column.
    if (!columns.has(label)) columns.set(label, match[3]);
  }
  // Some pages list attributes in the opposite order.
  if (columns.size === 0) {
    const altRegex = /<div\b[^>]*data-label="([^"]*)"[^>]*class="([^"]*\bcol-[a-z-]+\b[^"]*)"[^>]*>([\s\S]*?)<\/div>/gi;
    for (const match of String(rowHtml).matchAll(altRegex)) {
      const label = cleanText(match[1]).toLowerCase();
      if (!columns.has(label)) columns.set(label, match[3]);
    }
  }

  const athleteCell = columns.get("athlete") ?? "";
  const athleteLink = athleteCell.match(/<a\b[^>]*href="([^"]*\/athletes\/[^"]*)"[^>]*>([\s\S]*?)<\/a>/i);
  const rosterName = cleanText(athleteLink ? athleteLink[2] : stripTags(athleteCell));
  if (!rosterName) return null;
  const athleteId = athleteLink ? athleteIdFromHref(athleteLink[1]) : null;

  const rawMark =
    columns.get("time") ??
    columns.get("mark") ??
    columns.get("points") ??
    columns.get("result") ??
    "";
  return {
    athleteId,
    name: displayName(rosterName),
    rosterName,
    year: cleanText(columns.get("year") ?? ""),
    mark: cleanText(stripTags(rawMark)),
  };
}

/**
 * Parse a TFRRS top qualifiers / performance list page.
 *
 * @param {string} html Raw top qualifier page HTML.
 * @returns {Map<string, { athleteId: string|null, name: string, rosterName: string, year: string, stats: Record<string, number> }>}
 */
export function parseTfrrsTopQualifiers(html) {
  const text = String(html ?? "");
  const athletes = new Map();

  // Each event block begins with a custom-table-title heading. Split on the
  // title wrapper so rows cannot leak into the next event.
  const blocks = text.split(/<div\b[^>]*class="custom-table-title[^"]*"[^>]*>/i).slice(1);
  for (const block of blocks) {
    const headingMatch = block.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/i);
    if (!headingMatch) continue;
    const heading = cleanText(headingMatch[1]);
    const statKey = eventKeyForHeading(heading);
    if (!statKey) continue;

    // A performance row contains nested column divs, so a non-greedy row regex
    // would stop at the first column. Slice from each row start to the next
    // row start (or the end of the event block) instead.
    const rowStarts = [...block.matchAll(/<div\b[^>]*class="[^"]*\bperformance-list-row\b[^"]*"[^>]*>/gi)];
    for (let i = 0; i < rowStarts.length; i += 1) {
      const start = rowStarts[i].index;
      const end = i + 1 < rowStarts.length ? rowStarts[i + 1].index : block.length;
      const candidate = parsePerformanceRow(block.slice(start, end));
      if (!candidate) continue;
      const value = eventValueFor(statKey, candidate.mark);
      if (value === undefined || !Number.isFinite(value)) continue;
      const key = candidate.athleteId ? candidate.athleteId : `name:${nameKey(candidate.rosterName)}`;
      let entry = athletes.get(key);
      if (!entry) {
        entry = {
          athleteId: candidate.athleteId ?? null,
          name: candidate.name,
          rosterName: candidate.rosterName,
          year: candidate.year,
          stats: {},
        };
        athletes.set(key, entry);
      }
      if (!entry.year && candidate.year) entry.year = candidate.year;
      if (!entry.name && candidate.name) entry.name = candidate.name;
      entry.stats[statKey] = betterValue(statKey, entry.stats[statKey], value);
    }
  }

  return athletes;
}

/* -------------------------------------------------------- cross country */

const MONTHS = new Map([
  ["january", 1],
  ["february", 2],
  ["march", 3],
  ["april", 4],
  ["may", 5],
  ["june", 6],
  ["july", 7],
  ["august", 8],
  ["september", 9],
  ["october", 10],
  ["november", 11],
  ["december", 12],
  ["jan", 1],
  ["feb", 2],
  ["mar", 3],
  ["apr", 4],
  ["jun", 6],
  ["jul", 7],
  ["aug", 8],
  ["sep", 9],
  ["sept", 9],
  ["oct", 10],
  ["nov", 11],
  ["dec", 12],
]);

function parseMeetDate(html, title) {
  const plain = cleanText(String(html ?? "").replace(/<script\b[\s\S]*?<\/script>/gi, " ").replace(/<style\b[\s\S]*?<\/style>/gi, " "));
  const titleIndex = title ? plain.indexOf(title) : -1;
  const scope = titleIndex >= 0 ? plain.slice(titleIndex, titleIndex + 500) : plain;
  const match = scope.match(
    /\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?\s+(\d{1,2}),?\s+(\d{4})\b/i,
  );
  if (!match) return null;
  const month = MONTHS.get(match[1].toLowerCase().replace(/\.$/, ""));
  const day = Number(match[2]);
  const year = Number(match[3]);
  if (!month || !Number.isFinite(day) || !Number.isFinite(year)) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function cleanSectionHeading(raw) {
  return cleanText(raw)
    .replace(/\bTop\b\s*[↑↓]?/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Parse a TFRRS cross country meet results page.
 *
 * @param {string} html Raw meet results HTML.
 * @returns {{
 *   title: string,
 *   meetDate: string|null,
 *   teams: Array<{ place: number, teamName: string, totalTimeSeconds?: number, avgTimeSeconds?: number, score?: number, gender?: string, distanceMeters?: number }>,
 *   individuals: Array<{ place: number, name: string, rosterName: string, year: string, teamName: string, timeSeconds: number, score?: number, distanceMeters: number, gender: string }>
 * }}
 */
export function parseTfrrsXcResults(html) {
  const text = String(html ?? "");
  const title = cleanTitle((text.match(/<title[^>]*>([\s\S]*?)<\/title>/i) ?? [])[1] ?? "");
  const meetDate = parseMeetDate(text, title);

  const teams = [];
  const individuals = [];

  // The heading immediately before each table describes the race and whether
  // the table is a team or individual result.
  const tableMatches = [...text.matchAll(/<table\b[\s\S]*?<\/table>/gi)];
  for (const tableMatch of tableMatches) {
    const table = tableMatch[0];
    const before = text.slice(Math.max(0, tableMatch.index - 2500), tableMatch.index);
    const headings = [...before.matchAll(/<h3\b[^>]*>([\s\S]*?)<\/h3>/gi)];
    const heading = headings.length > 0 ? cleanSectionHeading(headings[headings.length - 1][1]) : "";
    const headers = tableHeader(table).map((header) => cleanText(header).toUpperCase());
    if (headers.length === 0) continue;

    const isIndividual =
      headers.some((header) => header === "NAME") &&
      (headers.some((header) => header === "TEAM") || headers.some((header) => header === "TIME"));
    const isTeam =
      !isIndividual &&
      (headers.some((header) => header === "TEAM") &&
        (headers.some((header) => header === "TOTAL TIME") || headers.some((header) => header === "SCORE")));

    if (!isIndividual && !isTeam) {
      // Fall back to the section heading when the header wording differs.
      if (!/individual results/i.test(heading) && !/team results/i.test(heading)) continue;
    }

    const individual = isIndividual || /individual results/i.test(heading);
    const distanceMeters =
      parseDistanceMeters(heading) || (individual || isTeam ? undefined : undefined);
    const gender = /\bwomen\b/i.test(heading)
      ? "women"
      : /\bmen\b/i.test(heading)
        ? "men"
        : distanceMeters === 6000
          ? "women"
          : distanceMeters === 8000
            ? "men"
            : "unknown";

    const idx = {
      place: headerIndex(headers, (header) => header === "PL" || header === "PLACE"),
      name: headerIndex(headers, (header) => header === "NAME"),
      team: headerIndex(headers, (header) => header === "TEAM"),
      year: headerIndex(headers, (header) => header === "YEAR"),
      totalTime: headerIndex(headers, (header) => header === "TOTAL TIME"),
      avgTime: headerIndex(headers, (header) => header === "AVG. TIME" || header === "AVG TIME"),
      avgMile: headerIndex(headers, (header) => header === "AVG. MILE"),
      time: headerIndex(headers, (header) => header === "TIME"),
      score: headerIndex(headers, (header) => header === "SCORE"),
    };

    const bodyMatch = table.match(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i);
    const body = bodyMatch ? bodyMatch[1] : table;
    const rows = [...body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)];
    for (const rowMatch of rows) {
      const rowHtml = rowMatch[1];
      const cells = [];
      const cellRegex = /<td\b[^>]*>([\s\S]*?)<\/td>/gi;
      for (const cell of rowHtml.matchAll(cellRegex)) {
        cells.push({ text: cleanText(cell[1]), html: cell[1] });
      }
      if (cells.length === 0) continue;

      const cellText = (index) => (index >= 0 && index < cells.length ? cells[index].text : "");
      const place = parsePlace(cellText(idx.place >= 0 ? idx.place : 0));

      if (individual) {
        const teamName = cellText(idx.team);
        const nameCell = idx.name >= 0 ? cells[idx.name] : cells[1];
        const anchor = nameCell?.html?.match(/<a\b[^>]*href="([^"]*\/athletes\/[^"]*)"[^>]*>([\s\S]*?)<\/a>/i);
        const rosterName = cleanText(anchor ? anchor[2] : nameCell?.text ?? "");
        const name = displayName(rosterName);
        const timeRaw = cellText(idx.time >= 0 ? idx.time : 6);
        const timeSeconds = parseTimeToSeconds(timeRaw);
        if (!name || place === undefined || timeSeconds === undefined) continue;
        const score = parseScore(cellText(idx.score >= 0 ? idx.score : 7));
        individuals.push({
          place,
          name,
          rosterName,
          athleteId: anchor ? athleteIdFromHref(anchor[1]) : null,
          year: cellText(idx.year >= 0 ? idx.year : 2),
          teamName,
          timeSeconds,
          ...(score !== undefined ? { score } : {}),
          distanceMeters: distanceMeters ?? (gender === "women" ? 6000 : 8000),
          gender,
        });
        continue;
      }

      if (isTeam) {
        const teamCell = idx.team >= 0 ? cells[idx.team] : cells[1];
        const teamAnchor = teamCell?.html?.match(/<a\b[^>]*>([\s\S]*?)<\/a>/i);
        const teamName = cleanText(teamAnchor ? teamAnchor[1] : teamCell?.text ?? "");
        if (!teamName) continue;
        const totalTimeSeconds = parseTimeToSeconds(cellText(idx.totalTime >= 0 ? idx.totalTime : 2));
        const avgTimeSeconds = parseTimeToSeconds(cellText(idx.avgTime >= 0 ? idx.avgTime : 3));
        const score = parseScore(cellText(idx.score >= 0 ? idx.score : 4));
        teams.push({
          place: place ?? 0,
          teamName,
          ...(totalTimeSeconds !== undefined ? { totalTimeSeconds } : {}),
          ...(avgTimeSeconds !== undefined ? { avgTimeSeconds } : {}),
          ...(score !== undefined ? { score } : {}),
          gender,
          ...(distanceMeters !== undefined ? { distanceMeters } : {}),
        });
      }
    }
  }

  return { title, meetDate, teams, individuals };
}
