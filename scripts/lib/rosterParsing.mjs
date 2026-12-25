/**
 * Sidearm roster parsing shared by scripts/fetch-mac-stats.mjs and the
 * regression checks in scripts/verify-roster-ingestion.ts.
 *
 * School roster pages carry three kinds of people cards: athletes, coaches and
 * support staff. Only athletes are players. Staff cards use the same card
 * layout as athletes, so they must be rejected by the link to their bio page
 * (`/roster/coaches/...` or `/roster/staff/...`), not by the card layout.
 */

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

/** Any bio link that points to a coach or staff member, not an athlete. */
const STAFF_BIO_LINK = /\/roster\/(?:coaches|staff)(?:\/|["'?#]|$)/i;

/** Turn HTML entities from school roster pages back into plain text. */
export function decodeHtmlEntities(value) {
  const named = {
    amp: "&",
    quot: '"',
    apos: "'",
    lt: "<",
    gt: ">",
    nbsp: " ",
    rsquo: "\u2019",
    lsquo: "\u2018",
    ldquo: "\u201c",
    rdquo: "\u201d",
    ndash: "\u2013",
    mdash: "\u2014",
  };
  return String(value || "")
    .replace(/&#x([0-9a-fA-F]+);/g, (_match, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_match, code) => String.fromCodePoint(Number(code)))
    .replace(/&([a-zA-Z]+);/g, (match, name) => named[name] ?? match);
}

export function normalizeName(name) {
  return decodeHtmlEntities(name)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[.'\u2019,]/g, "")
    // Keep what is inside the brackets: "Miami (OH)" must not collide with
    // "Miami (FL)", and ncaa.com prints MAC Miami as "Miami (OH)".
    .replace(/[()]/g, " ")
    .replace(/[^a-z ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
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

export function toClass(raw) {
  if (!raw) return undefined;
  const key = String(raw).toLowerCase().replace(/\./g, "").replace(/\s+/g, " ").trim();
  return CLASS_MAP[key];
}

export function stripTags(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " | ")
    .replace(/&nbsp;|&amp;|&quot;|&#39;|&apos;|&#x27;|&lt;|&gt;/g, (entity) => ENTITIES[entity])
    .replace(/\s*\|\s*(\|\s*)+/g, " | ")
    .replace(/[ \t]+/g, " ")
    .trim();
}

/** `6' 3''` / `6-3` -> `6-3`, `5'10"` -> `5-10`. */
export function normalizeHeight(raw) {
  if (!raw) return undefined;
  const text = String(raw).replace(/[^0-9'-]/g, "").trim();
  const feetInches = text.match(/^(\d)\s*['-]\s*(\d{1,2})/);
  if (feetInches) return `${feetInches[1]}-${feetInches[2]}`;
  return text || undefined;
}

export function normalizeWeight(raw) {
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

function cleanText(value) {
  if (value === undefined) return undefined;
  return decodeHtmlEntities(value).replace(/\s+/g, " ").trim() || undefined;
}

/**
 * True when a roster card belongs to a coach or staff member. Next-gen pages
 * link every card to its bio page, and staff/coach bio pages live under
 * `/roster/coaches/` or `/roster/staff/`.
 */
export function isStaffCard(chunk) {
  return STAFF_BIO_LINK.test(chunk);
}

/**
 * True for Team IMPACT honorary team members. They are paired with a team
 * through the Team IMPACT program and are not varsity student-athletes, so
 * they do not belong in player rosters or statistics.
 */
export function isTeamImpactMember(name, position) {
  return /\(\s*team impact\s*\)/i.test(String(name || "")) || /team impact/i.test(String(position || ""));
}

export function parseNextGenRoster(html) {
  const players = [];
  const chunks = html.split('data-test-id="s-person-card-list__root"').slice(1);
  for (const chunk of chunks) {
    // Coach and staff cards share the roster layout. Skip them so a page that
    // has flipped to next season (players not posted yet) adds no staff names.
    if (isStaffCard(chunk)) continue;
    const label = chunk.match(/aria-label="([^"]+?)(?: jersey number \d+)? full bio"/);
    const text = stripTags(chunk);
    const name = cleanText(label?.[1]?.trim() || readLabel(text, "Name"));
    if (!name) continue;
    const position = cleanText(readLabel(text, "Position"));
    if (isTeamImpactMember(name, position)) continue;

    // Prefer the uncropped school image behind Sidearm's resize proxy.
    const crop = chunk.match(/images\.sidearmdev\.com\/crop\?url=([^&"]+)/);
    const original = chunk.match(/src="(https?:\/\/[^"]+\.(?:jpg|jpeg|png|webp))"/i);
    const imageUrl = imageFromSidearmUrl(crop?.[1]) || original?.[1];

    // The bio link ends with Sidearm's stable numeric roster id; the stats
    // pages publish the same id, so it is the strongest athlete match key.
    const bioId = chunk.match(/\/roster\/[a-z0-9-]+\/(\d+)\b/i)?.[1];

    players.push({
      name,
      bioId,
      number: cleanText(readLabel(text, "Jersey Number")),
      position,
      year: toClass(cleanText(readLabel(text, "Academic Year"))),
      height: normalizeHeight(cleanText(readLabel(text, "Height"))),
      weight: normalizeWeight(cleanText(readLabel(text, "Weight"))),
      hometown: cleanText(readLabel(text, "Hometown")),
      previousSchool: cleanText(readLabel(text, "Last School")),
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

export function parseLegacyRoster(html) {
  const players = [];
  const seen = new Set();
  // The bio link slug must not be "coaches" or "staff"; those rows are team
  // staff, not athletes.
  const linkPattern =
    /href="\/sports\/[a-z0-9-]+\/roster\/(?!coaches\/|staff\/)[a-z0-9-]+\/(\d+)"[^>]*?aria-label="([^"]+?) - View Full Bio"/g;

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

    // The card lists the long position name followed by the short code; take
    // the last value so a compact page never borrows the previous row's code.
    const positions = classValues(before, "sidearm-roster-player-position-long-short");
    const position = positions.length ? positions[positions.length - 1] : undefined;
    if (isTeamImpactMember(cleanText(rawName.trim()), position)) continue;
    const images = before.match(/(?:data-src|src)="([^"]*\/images\/[^"]+\.(?:jpg|jpeg|png|webp))"/i);

    players.push({
      name: cleanText(rawName.trim()),
      bioId: id,
      number: above("sidearm-roster-player-jersey-number"),
      position: position ? decodeHtmlEntities(position) : undefined,
      year: toClass(below("sidearm-roster-player-academic-year")),
      height: normalizeHeight(above("sidearm-roster-player-height")),
      weight: normalizeWeight(above("sidearm-roster-player-weight")),
      hometown: below("sidearm-roster-player-hometown")
        ? decodeHtmlEntities(below("sidearm-roster-player-hometown"))
        : undefined,
      previousSchool:
        decodeHtmlEntities(
          below("sidearm-roster-player-previous-school") || below("sidearm-roster-player-highschool") || "",
        ) || undefined,
      imageUrl: images?.[1],
    });
  }
  return players;
}

export function playersFromSidearmRoster(html) {
  return html.includes("s-person-card-list__root")
    ? parseNextGenRoster(html)
    : parseLegacyRoster(html);
}
