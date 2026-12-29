/**
 * National media news for the MAC.
 *
 * The app reads a small set of national outlet feeds. Not every story from
 * those outlets is about the MAC, so each story must match a MAC keyword
 * before it is kept. The keyword list covers the conference, every MAC school
 * and a few unique team nicknames. Short place names such as "Buffalo" or
 * "Toledo" only count when the same story carries a sport word.
 */

export const NATIONAL_NEWS_SOURCE_ID = "national";

export interface NationalNewsOutlet {
  id: string;
  /** Name shown on cards and in the source line. */
  name: string;
  /** Exact outlet names that Google News puts in its <source> tag. */
  googleNames: string[];
  /** Public RSS feeds the server reads directly. Empty when the outlet blocks reads. */
  feedUrls: string[];
}

/**
 * The national outlets for the National Media feed. ESPN and AP block direct
 * server reads, so Google News supplies their stories. CBS Sports, Yahoo
 * Sports and Athlon Sports also publish public RSS feeds that the server reads.
 */
export const NATIONAL_NEWS_OUTLETS: NationalNewsOutlet[] = [
  {
    id: "espn",
    name: "ESPN",
    googleNames: ["ESPN", "ESPN.com"],
    feedUrls: [],
  },
  {
    id: "ap",
    name: "AP News",
    googleNames: ["AP News", "Associated Press", "AP"],
    feedUrls: [],
  },
  {
    id: "cbs",
    name: "CBS Sports",
    googleNames: ["CBS Sports", "CBSSports.com"],
    feedUrls: [
      "https://www.cbssports.com/rss/headlines/college-football/",
      "https://www.cbssports.com/rss/headlines/college-basketball/",
    ],
  },
  {
    id: "yahoo",
    name: "Yahoo Sports",
    googleNames: ["Yahoo Sports", "Yahoo! Sports"],
    feedUrls: ["https://sports.yahoo.com/college-football/rss/"],
  },
  {
    id: "athlon",
    name: "Athlon Sports",
    googleNames: ["Athlon Sports", "AthlonSports.com"],
    feedUrls: ["https://athlonsports.com/rss"],
  },
  {
    id: "footballscoop",
    name: "FootballScoop",
    googleNames: ["FootballScoop.com", "FootballScoop"],
    feedUrls: ["https://footballscoop.com/rss"],
  },
  {
    id: "247sports",
    name: "247Sports",
    googleNames: ["247Sports", "247Sports.com"],
    feedUrls: [],
  },
  {
    id: "on3",
    name: "On3",
    googleNames: ["On3", "On3.com"],
    feedUrls: [],
  },
];

/** Fixed Google News searches. The server never takes a search from a request. */
export const NATIONAL_NEWS_GOOGLE_QUERIES: string[] = [
  '"Mid-American Conference" OR "MAC football" OR "MAC basketball" OR "MACtion" OR "MAC championship" OR "MAC tournament" OR "All-MAC" OR "Ball State" OR "Bowling Green" OR "Central Michigan" OR "Eastern Michigan" OR "Western Michigan" OR "Kent State" OR "Akron" OR "Toledo" OR "UMass" OR "Miami (OH)"',
  '("Mid-American Conference" OR "MAC football" OR "MAC basketball" OR "MAC championship" OR "MAC tournament") (site:espn.com OR site:apnews.com)',
  // Coaching hires, staff changes, transfers and recruiting for MAC schools.
  '("Ball State" OR "Bowling Green" OR "Central Michigan" OR "Eastern Michigan" OR "Western Michigan" OR "Kent State" OR "Akron" OR "Toledo" OR "UMass" OR "Miami (OH)") (site:footballscoop.com OR site:on3.com OR site:247sports.com) (coach OR coaches OR coordinator OR hire OR hires OR hiring OR staff OR portal OR transfer OR recruit OR recruits OR recruiting)',
];

export const NATIONAL_NEWS_MAX_ITEMS = 100;
/** Stories older than this are left out. National outlets write about the MAC now and then. */
export const NATIONAL_NEWS_MAX_AGE_DAYS = 60;

/** The outlet that uses one Google News <source> name, if it is on our list. */
export function outletForGoogleSource(sourceName: string): NationalNewsOutlet | undefined {
  const key = decodeEntities(String(sourceName ?? "")).trim().toLowerCase();
  if (!key) return undefined;
  return NATIONAL_NEWS_OUTLETS.find((outlet) =>
    outlet.googleNames.some((name) => name.toLowerCase() === key),
  );
}

const CONFERENCE_RULES: RegExp[] = [
  /\bmid[-\s]american(?:\s+conference)?\b/i,
  /\bmaction\b/i,
  /\ball[-\s]mac\b/i,
  /\bmac\s+(?:football|basketball|baseball|softball|volleyball|soccer|wrestling|gymnastics|field hockey|lacrosse|swimming|track(?:\s+and\s+field)?)\b/i,
  /\bmac\s+(?:championship|championships|tournament|title|titles|media\s+days?|east|west|coach(?:es)?\s+of\s+the\s+year|player\s+of\s+the\s+year|freshman\s+of\s+the\s+year|defensive\s+player\s+of\s+the\s+year|offensive\s+player\s+of\s+the\s+year|preseason|postseason|regular\s+season|standings|schedule|member|members|schools?|programs?)\b/i,
];

interface SchoolRule {
  schoolId: string;
  /** Phrases that always mean this MAC school. */
  always: RegExp[];
  /** Place names that only count when the story also has a sport word. */
  withSport?: RegExp[];
  /** Phrases that look close but are not this MAC school. */
  exclude?: RegExp;
}

const SCHOOL_RULES: SchoolRule[] = [
  {
    schoolId: "akron",
    always: [/\bakron\b/i, /\bzips\b/i],
  },
  {
    schoolId: "ballstate",
    always: [/\bball\s+state\b/i, /\bball\s+st\.?\b/i],
  },
  {
    schoolId: "bowlinggreen",
    always: [/\bbgsu\b/i],
    withSport: [/\bbowling\s+green\b/i],
  },
  {
    schoolId: "buffalo",
    always: [/\bbuffalo\s+(?:bulls|football|basketball|hoops|athletics|coach(?:es)?)\b/i],
    withSport: [/\bbuffalo\b/i],
    exclude: /\bbuffalo\s+(?:bills|sabres|braves|bandits)\b/i,
  },
  {
    schoolId: "centralmichigan",
    always: [/\bcentral\s+michigan\b/i, /\bchippewas\b/i],
  },
  {
    schoolId: "easternmichigan",
    always: [/\beastern\s+michigan\b/i],
  },
  {
    schoolId: "kentstate",
    always: [/\bkent\s+state\b/i, /\bgolden\s+flashes\b/i],
  },
  {
    schoolId: "miamioh",
    always: [
      /\bmiami\s*\(\s*oh(?:io)?\s*\)/i,
      /\bmiami\s+of\s+ohio\b/i,
      /\bmiami\s+university\b/i,
      /\bmiami\s+redhawks?\b/i,
    ],
  },
  {
    schoolId: "ohio",
    always: [
      /\bohio\s+university\b/i,
      /\bohio\s+bobcats?\b/i,
      /\bohio\s+(?:football|basketball|hoops|baseball|softball|volleyball|wrestling|coach(?:es)?|athletics|mac)\b/i,
    ],
  },
  {
    schoolId: "toledo",
    always: [
      /\btoledo\s+rockets?\b/i,
      /\btoledo\s+(?:football|basketball|hoops|athletics|coach(?:es)?|mac)\b/i,
    ],
    withSport: [/\btoledo\b/i],
    exclude: /\btoledo\s+blade\b/i,
  },
  {
    schoolId: "massachusetts",
    always: [
      /\bumass\b/i,
      /\bminutemen\b/i,
      /\buniversity\s+of\s+massachusetts\b/i,
      /\bmassachusetts\s+(?:football|basketball|athletics|minutemen|mac)\b/i,
    ],
  },
  {
    schoolId: "westernmichigan",
    always: [
      /\bwestern\s+michigan\b/i,
      /\bwmu\s+(?:broncos|football|basketball|athletics)\b/i,
    ],
  },
];

/** Strong sport words needed beside short place names such as Buffalo or Toledo. */
const SPORT_CONTEXT =
  /\b(?:football|basketball|hoops|baseball|softball|volleyball|soccer|wrestling|hockey|coach|coaches|coaching|coordinator|coordinators|staff|quarterback|linebacker|roster|recruit(?:s|ing)?|transfer(?:s|red)?|portal|bowl|ncaa|march\s+madness|mac|mid[-\s]american|conference|season|schedule|hire|hires|hired|hiring|fires?|fired|firing|contract|signing|commits?|committed|draft|tournament|championship|athletics|athletic)\b/i;

const SPORT_PATTERNS: { sport: string; pattern: RegExp }[] = [
  {
    sport: "Football",
    pattern:
      /\b(?:football|gridiron|quarterback|running\s+back|wide\s+receiver|tight\s+end|linebacker|cornerback|heisman|bowl(?:\s+game)?)\b/i,
  },
  { sport: "Basketball", pattern: /\b(?:basketball|hoops|march\s+madness|point\s+guard|power\s+forward)\b/i },
  { sport: "Baseball", pattern: /\bbaseball\b/i },
  { sport: "Softball", pattern: /\bsoftball\b/i },
  { sport: "Volleyball", pattern: /\bvolleyball\b/i },
  { sport: "Soccer", pattern: /\bsoccer\b/i },
  { sport: "Wrestling", pattern: /\bwrestling\b/i },
  { sport: "Hockey", pattern: /\b(?:ice\s+hockey|hockey)\b/i },
];

export interface MacKeywordMatch {
  matched: boolean;
  /** MAC school id when the story names one school. Otherwise the feed uses "national". */
  schoolId?: string;
  /** Sport label when the story names one, for the app's sport filter. */
  sport?: string;
}

function detectSport(text: string): string | undefined {
  return SPORT_PATTERNS.find((entry) => entry.pattern.test(text))?.sport;
}

/** Index of the first pattern that matches the text, or -1 when none match. */
function firstMatchIndex(text: string, patterns: RegExp[]): number {
  let best = -1;
  for (const pattern of patterns) {
    const match = pattern.exec(text);
    if (!match) continue;
    if (best === -1 || match.index < best) best = match.index;
  }
  return best;
}

const ENTITY_MAP: Record<string, string> = {
  amp: "&",
  quot: '"',
  apos: "'",
  nbsp: " ",
  lt: "<",
  gt: ">",
  "#39": "'",
  "#8217": "\u2019",
  "#8216": "\u2018",
  "#8220": "\u201c",
  "#8221": "\u201d",
  "#8211": "\u2013",
  "#8212": "\u2014",
};

/** Turn HTML entities in plain text into characters. */
export function decodeEntities(value: string): string {
  return String(value ?? "").replace(/&(#?[a-zA-Z0-9]+);/g, (full, name: string) => {
    if (ENTITY_MAP[name] !== undefined) return ENTITY_MAP[name];
    if (/^#x[0-9a-f]+$/i.test(name)) {
      const code = Number.parseInt(name.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : full;
    }
    if (/^#\d+$/.test(name)) {
      const code = Number.parseInt(name.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : full;
    }
    return full;
  });
}

/** True when the text names the MAC, a MAC school or a unique MAC nickname. */
export function matchMacStory(title: string, summary = ""): MacKeywordMatch {
  const text = `${title ?? ""} ${summary ?? ""}`.replace(/\s+/g, " ").trim();
  if (!text) return { matched: false };
  const sport = detectSport(text);
  const hasSportContext = SPORT_CONTEXT.test(text);

  // Pick the school that appears first in the text, so the headline subject
  // wins ("Toledo beats Buffalo" is a Toledo story).
  let best: { index: number; schoolId: string } | null = null;
  for (const rule of SCHOOL_RULES) {
    const alwaysIndex = firstMatchIndex(text, rule.always);
    const sportIndex =
      hasSportContext && rule.withSport ? firstMatchIndex(text, rule.withSport) : -1;
    let hit = alwaysIndex;
    if (hit === -1) {
      if (rule.exclude?.test(text)) continue;
      hit = sportIndex;
    }
    if (hit === -1) continue;
    if (!best || hit < best.index) {
      best = { index: hit, schoolId: rule.schoolId };
    }
  }
  if (best) return { matched: true, schoolId: best.schoolId, sport };

  if (CONFERENCE_RULES.some((pattern) => pattern.test(text))) {
    return { matched: true, sport };
  }

  return { matched: false };
}
