/**
 * National media news for the MAC.
 *
 * The app reads a small set of national outlet feeds. Not every story from
 * those outlets is about the MAC, so each story must match a MAC keyword
 * before it is kept. The keyword list covers the conference, every MAC full
 * member, active affiliate schools in their MAC sports, and unique team
 * nicknames. Short place names such as "Buffalo" or "Toledo" only count when
 * the same story carries a sport word.
 */

import {
  MAC_AFFILIATE_MEMBERSHIPS,
  isAffiliateMembershipActive,
} from "./conferenceMembership";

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
    feedUrls: ["https://athlonsports.com/.rss/feed/9db4117d-e675-45b8-9cc8-fc643d436321.xml"],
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

/**
 * Every full MAC member and the football affiliate Sacramento State. "Ohio
 * Bobcats" and "Ohio University" replace a bare "Ohio" search so Ohio State
 * stories do not crowd the feed. "Buffalo Bulls", "Buffalo football" and
 * "Buffalo basketball" keep the NFL and NHL teams out.
 */
const MAC_SCHOOL_QUERY =
  '"Akron Zips" OR "Ball State" OR "Bowling Green" OR "Buffalo Bulls" OR "Buffalo football" OR "Buffalo basketball" OR "Central Michigan" OR "Eastern Michigan" OR "Kent State" OR "UMass" OR "Miami (OH)" OR "Ohio Bobcats" OR "Ohio University" OR "Toledo Rockets" OR "Western Michigan" OR "Sacramento State football"';

/** Fixed Google News searches. The server never takes a search from a request. */
export const NATIONAL_NEWS_GOOGLE_QUERIES: string[] = [
  `"Mid-American Conference" OR "MAC football" OR "MAC basketball" OR "MAC championship" OR "MAC tournament" OR "All-MAC" OR "MACtion" OR ${MAC_SCHOOL_QUERY}`,
  '("Mid-American Conference" OR "MAC football" OR "MAC basketball" OR "MAC championship" OR "MAC tournament") (site:espn.com OR site:apnews.com)',
  // Coaching hires, staff changes, transfers and recruiting for MAC schools.
  `(${MAC_SCHOOL_QUERY}) (site:footballscoop.com OR site:on3.com OR site:247sports.com) (coach OR coaches OR coordinator OR hire OR hires OR hiring OR staff OR portal OR transfer OR recruit OR recruits OR recruiting)`,
  // Non-revenue sports: field hockey, lacrosse, wrestling, tennis, cross
  // country, track, golf, swimming and rowing.
  '("Mid-American Conference" OR MAC) ("field hockey" OR "women\'s lacrosse" OR lacrosse OR gymnastics OR wrestling OR tennis OR "cross country" OR "track and field" OR golf OR "swimming and diving" OR rowing) (championship OR title OR wins OR coach OR tournament)',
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

const GENDER_WOMEN = /\b(?:women(?:['’]?s)?|wbb|wten|wgolf|wswim|wlax|wvball)\b/i;
const GENDER_MEN = /\b(?:men(?:['’]?s)?|mbb|mten|mgolf|mswim)\b/i;

function detectGender(text: string): "men" | "women" | null {
  // Check women first: "women's" does not contain \bmen\b, but some
  // abbreviations such as "WBB" could sit next to a men's word.
  if (GENDER_WOMEN.test(text)) return "women";
  if (GENDER_MEN.test(text)) return "men";
  return null;
}

/** A sport word that gives context to a short school place name. */
const SPORT_CONTEXT =
  /\b(?:football|basketball|hoops|baseball|softball|volleyball|soccer|wrestling|hockey|field\s+hockey|lacrosse|gymnastics|swimming|diving|tennis|golf|cross[- ]country|track|rowing|coach|coaches|coaching|coordinator|coordinators|staff|quarterback|linebacker|roster|recruit(?:s|ing)?|transfer(?:s|red)?|portal|bowl|ncaa|march\s+madness|mac|mid[- ]american|conference|season|schedule|hire|hires|hired|hiring|fires?|fired|firing|contract|signing|commits?|committed|draft|tournament|championship|athletics|athletic)\b/i;

interface SchoolRule {
  schoolId: string;
  /** Phrases that always mean this MAC school. */
  always: RegExp[];
  /** Place names that only count when the story also has a sport word. */
  withSport?: RegExp[];
  /** Phrases that look close but are not this MAC school. */
  exclude?: RegExp[];
}

const SCHOOL_RULES: SchoolRule[] = [
  {
    schoolId: "akron",
    always: [/\bakron\b/i, /\bzips\b/i],
    exclude: [/\bakron\s+(?:beacon\s+journal|aeros|rubberducks?)\b/i, /\bakron\s+high\s+school\b/i],
  },
  {
    schoolId: "ballstate",
    always: [/\bball\s+state\b/i, /\bball\s+st\.?\b/i],
  },
  {
    schoolId: "bowlinggreen",
    always: [
      /\bbgsu\b/i,
      /\bbowling\s+green\s+(?:falcons?|football|basketball|hoops|athletics|coach(?:es)?|volleyball|soccer|baseball|softball|hockey|gymnastics|track|golf|tennis|swimming)\b/i,
    ],
    withSport: [/\bbowling\s+green\b/i],
    exclude: [/\bbowling\s+green\s+(?:high\s+school|kentucky|purple)\b/i],
  },
  {
    schoolId: "buffalo",
    always: [
      /\bbuffalo\s+(?:bulls|football|basketball|hoops|athletics|coach(?:es)?|volleyball|wrestling|tennis|soccer|softball|baseball|track|golf|swimming|lacrosse)\b/i,
      /\bub\s+bulls\b/i,
    ],
    withSport: [/\bbuffalo\b/i],
    exclude: [/\bbuffalo\s+(?:bills|sabres|braves|bandits|bisons?)\b/i],
  },
  {
    schoolId: "centralmichigan",
    always: [
      /\bcentral\s+michigan\b/i,
      /\bchippewas\b/i,
      /\bcmu\s+(?:chippewas|football|basketball|wrestling|gymnastics|baseball|softball|soccer|volleyball|track|golf|tennis)\b/i,
    ],
  },
  {
    schoolId: "easternmichigan",
    always: [
      /\beastern\s+michigan\b/i,
      /\bemu\s+(?:eagles|football|basketball|baseball|softball|soccer|volleyball|wrestling|track|golf|tennis|swimming)\b/i,
    ],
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
      /\bohio\s+(?:football|basketball|hoops|baseball|softball|volleyball|wrestling|field\s+hockey|soccer|swimming|tennis|golf|track|cross[- ]country|coach(?:es)?|athletics|mac)\b/i,
    ],
  },
  {
    schoolId: "toledo",
    always: [
      /\btoledo\s+rockets?\b/i,
      /\btoledo\s+(?:football|basketball|hoops|baseball|softball|volleyball|soccer|wrestling|track|cross[- ]country|golf|tennis|swimming|athletics|coach(?:es)?|mac)\b/i,
    ],
    withSport: [/\btoledo\b/i],
    exclude: [/\btoledo\s+blade\b/i],
  },
  {
    schoolId: "massachusetts",
    always: [
      // UMass Lowell, Boston, Dartmouth and the medical school are separate
      // universities. Only UMass Amherst is a MAC member.
      /\bumass\b(?!\s+(?:lowell|boston|dartmouth|medical|worcester|global)\b)/i,
      /\bminutemen\b/i,
      /\bminutewomen\b/i,
      /\buniversity\s+of\s+massachusetts(?!\s+(?:lowell|boston|dartmouth|medical|worcester)\b)/i,
      /\bmassachusetts\s+(?:football|basketball|hoops|athletics|minutemen|minutewomen|field\s+hockey|hockey|soccer|lacrosse|softball|baseball|tennis|golf|swimming|track|cross[- ]country|rowing|mac)\b/i,
    ],
  },
  {
    schoolId: "westernmichigan",
    always: [
      /\bwestern\s+michigan\b/i,
      /\bwmu\s+(?:broncos|football|basketball|hoops|athletics|hockey|volleyball|soccer|softball|baseball|gymnastics|track|golf|tennis|swimming)\b/i,
    ],
  },
];

/**
 * Active MAC affiliates and the names that identify them in a headline.
 * A match also needs a sport in which that school is a MAC affiliate, and the
 * membership must be active on the story date (for example Delaware field
 * hockey starts in 2027–28, but Delaware rowing is active now).
 */
const AFFILIATE_SCHOOL_PATTERNS: Record<string, RegExp[]> = {
  sacramentostate: [/\bsacramento\s+state\b/i, /\bsac\s+state\b/i],
  appstate: [/\bappalachian\s+state\b/i, /\bapp\s+state\b/i],
  bellarmine: [/\bbellarmine\b/i],
  jmu: [/\bjames\s+madison\b/i, /\bjmu\b/i],
  longwood: [/\blongwood\b/i],
  delaware: [/\bdelaware\b(?!\s+(?:state|county|high\s+school)\b)/i],
  bloomsburg: [/\bbloomsburg\b/i],
  clarion: [/\b(?:pennwest\s+)?clarion\b(?!\s+ledger\b)/i],
  edinboro: [/\bedinboro\b/i],
  georgemason: [/\bgeorge\s+mason\b/i],
  lockhaven: [/\block\s+haven\b/i],
  rider: [/\brider\s+(?:broncs?|wrestling|university)\b/i],
  siuedwardsville: [/\bsiu\s*edwardsville\b/i, /\bsiue\b/i],
  highpoint: [
    /\bhigh\s+point\s+(?:(?:men|women)(?:['’]?s)?\s+)?(?:panthers?|university|rowing)\b/i,
  ],
  temple: [/\btemple\s+(?:(?:men|women)(?:['’]?s)?\s+)?(?:owls?|university|rowing)\b/i],
  detroitmercy: [/\bdetroit\s+mercy\b/i, /\bdetroit\s+titans?\b/i],
  robertmorris: [/\brobert\s+morris\b/i],
  youngstownstate: [/\byoungstown\s+state\b/i, /\byoungstown\s+penguins?\b/i],
  drake: [
    /\bdrake\s+(?:(?:men|women)(?:['’]?s)?\s+)?(?:bulldogs?|university|tennis)\b/i,
    /\bdrake\b(?=[^.]{0,30}\btennis\b)/i,
  ],
  omaha: [
    /\bomaha\s+(?:(?:men|women)(?:['’]?s)?\s+)?(?:mavericks?|tennis)\b/i,
    /\buniversity\s+of\s+nebraska\s+omaha\b/i,
  ],
  uic: [
    /\buic\s+(?:(?:men|women)(?:['’]?s)?\s+)?(?:flames?|tennis)\b/i,
    /\buniversity\s+of\s+illinois\s+chicago\b/i,
  ],
};

const AFFILIATE_PATTERN_ENTRIES = Object.entries(AFFILIATE_SCHOOL_PATTERNS).map(
  ([schoolId, patterns]) => ({ schoolId, patterns }),
);

const CONFERENCE_RULES: RegExp[] = [
  /\bmid[- ]american(?:\s+conference)?\b/i,
  /\bmaction\b/i,
  /\ball[- ]mac\b/i,
  /\bmac\s+(?:(?:men|women)(?:['’]?s)?\s+)?(?:football|basketball|baseball|softball|volleyball|soccer|wrestling|gymnastics|field\s+hockey|lacrosse|swimming|tennis|golf|cross[- ]country|track(?:\s+and\s+field)?|rowing)\b/i,
  /\bmac\s+(?:championship|championships|tournament|title|titles|media\s+days?|east|west|coach(?:es)?\s+of\s+the\s+year|player\s+of\s+the\s+year|freshman\s+of\s+the\s+year|defensive\s+player\s+of\s+the\s+year|offensive\s+player\s+of\s+the\s+year|preseason|postseason|regular\s+season|standings|schedule|member|members|schools?|programs?)\b/i,
];

interface SportClassification {
  label: string;
  /** MAC sport ids this label belongs to. Empty when no app sport matches. */
  sportIds: string[];
  /** Gender named in the story, if any. */
  gender: "men" | "women" | null;
}

function genderSplit(
  text: string,
  options: {
    womenLabel: string;
    menLabel: string;
    neutralLabel: string;
    womenId: string;
    menId: string;
  },
): SportClassification {
  const gender = detectGender(text);
  if (gender === "women") {
    return { label: options.womenLabel, sportIds: [options.womenId], gender };
  }
  if (gender === "men") {
    return { label: options.menLabel, sportIds: [options.menId], gender };
  }
  return {
    label: options.neutralLabel,
    sportIds: [options.menId, options.womenId],
    gender: null,
  };
}

/**
 * Classify one story into a MAC sport. The earliest sport word wins, and
 * Field Hockey is separate from the unsupported sport "Hockey". Basketball,
 * swimming, tennis and golf keep the named gender; otherwise they map to both
 * the men's and women's sport ids.
 */
function detectSport(text: string): SportClassification | undefined {
  const candidates: { index: number; order: number; result: SportClassification }[] = [];
  const add = (pattern: RegExp, make: () => SportClassification) => {
    const index = text.search(pattern);
    if (index < 0) return;
    candidates.push({ index, order: candidates.length, result: make() });
  };

  const gender = detectGender(text);
  const single = (
    label: string,
    sportIds: string[],
  ): SportClassification => ({ label, sportIds, gender });

  add(/\b(?:field\s+hockey|fhockey)\b/i, () => single("Field Hockey", ["fhockey"]));
  add(
    /\b(?:football|gridiron|quarterback|running\s+back|wide\s+receiver|tight\s+end|linebacker|cornerback|heisman|bowl(?:\s+game)?)\b/i,
    () => single("Football", ["football"]),
  );
  add(
    /\b(?:basketball|hoops|march\s+madness|point\s+guard|power\s+forward)\b/i,
    () =>
      genderSplit(text, {
        womenLabel: "Women's Basketball",
        menLabel: "Men's Basketball",
        neutralLabel: "Basketball",
        womenId: "wbball",
        menId: "mbball",
      }),
  );
  add(/\bbaseball\b/i, () => single("Baseball", ["baseball"]));
  add(/\bsoftball\b/i, () => single("Softball", ["softball"]));
  add(/\bvolleyball\b/i, () => single("Volleyball", ["wvball"]));
  add(/\bsoccer\b/i, () => single("Soccer", ["wsoc"]));
  add(/\bwrestling\b/i, () => single("Wrestling", ["wrestling"]));
  add(/\blacrosse\b/i, () => single("Lacrosse", ["wlax"]));
  add(/\bgymnastics\b/i, () => single("Gymnastics", ["gym"]));
  add(/\bswimming(?:\s*(?:&|and)\s*diving)?\b|\bswim\s+and\s+dive\b/i, () =>
    genderSplit(text, {
      womenLabel: "Women's Swimming & Diving",
      menLabel: "Men's Swimming & Diving",
      neutralLabel: "Swimming & Diving",
      womenId: "wswim",
      menId: "mswim",
    }),
  );
  add(/\btennis\b/i, () =>
    genderSplit(text, {
      womenLabel: "Women's Tennis",
      menLabel: "Men's Tennis",
      neutralLabel: "Tennis",
      womenId: "wten",
      menId: "mten",
    }),
  );
  add(/\bcross[- ]country\b/i, () => single("Cross Country", ["xc"]));
  add(/\b(?:track(?:\s*(?:&|and)\s*field)?|indoor\s+track|outdoor\s+track)\b/i, () =>
    single("Track & Field", ["track"]),
  );
  add(/\bgolf\b/i, () =>
    genderSplit(text, {
      womenLabel: "Women's Golf",
      menLabel: "Men's Golf",
      neutralLabel: "Golf",
      womenId: "wgolf",
      menId: "mgolf",
    }),
  );
  add(/\b(?:rowing|women(?:['’]?s)?\s+crew)\b/i, () => single("Rowing", ["rowing"]));

  if (candidates.length === 0) return undefined;
  candidates.sort((a, b) => a.index - b.index || a.order - b.order);
  return candidates[0].result;
}

export interface MacKeywordMatch {
  matched: boolean;
  /** MAC school id when the story names one school. Otherwise the feed uses "national". */
  schoolId?: string;
  /** Sport label when the story names one, for the app's sport filter. */
  sport?: string;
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

function affiliateActiveForSport(
  schoolId: string,
  sport: SportClassification,
  date: Date,
): boolean {
  return MAC_AFFILIATE_MEMBERSHIPS.some((membership) => {
    if (membership.schoolId !== schoolId) return false;
    if (!sport.sportIds.includes(membership.sportId)) return false;
    if (!isAffiliateMembershipActive(membership, date)) return false;
    // Men's and women's tennis share the label "Tennis". An affiliate in one
    // of those sports needs the story to name that gender.
    if ((membership.sportId === "mten" || membership.sportId === "wten") && !sport.gender) {
      return false;
    }
    if (membership.sportId === "wlax" && sport.gender === "men") return false;
    return true;
  });
}

/**
 * True when the text names the MAC, a MAC school, an active MAC affiliate in
 * its MAC sport, or a unique MAC nickname. The optional date controls affiliate
 * membership dates (default: today).
 */
export function matchMacStory(
  title: string,
  summary = "",
  date: Date = new Date(),
): MacKeywordMatch {
  const cleanTitle = String(title ?? "").replace(/\s+/g, " ").trim();
  const text = `${cleanTitle} ${String(summary ?? "")}`.replace(/\s+/g, " ").trim();
  if (!text) return { matched: false };

  // Prefer the title for sport and gender so a summary aside cannot change it.
  const sport = detectSport(cleanTitle) ?? detectSport(text);
  const hasSportContext = SPORT_CONTEXT.test(text);

  // Pick the school that appears first in the text, so the headline subject
  // wins ("Toledo beats Buffalo" is a Toledo story). Full members and active
  // affiliates compete by position.
  let best: { index: number; schoolId: string } | null = null;
  for (const rule of SCHOOL_RULES) {
    const alwaysIndex = firstMatchIndex(text, rule.always);
    const excluded = rule.exclude?.some((pattern) => pattern.test(text)) ?? false;
    const sportIndex =
      !excluded && hasSportContext && rule.withSport ? firstMatchIndex(text, rule.withSport) : -1;
    let hit = alwaysIndex;
    if (hit === -1) {
      if (excluded) continue;
      hit = sportIndex;
    }
    if (hit === -1) continue;
    if (!best || hit < best.index) {
      best = { index: hit, schoolId: rule.schoolId };
    }
  }

  if (sport && sport.sportIds.length > 0) {
    for (const { schoolId, patterns } of AFFILIATE_PATTERN_ENTRIES) {
      if (!affiliateActiveForSport(schoolId, sport, date)) continue;
      const hit = firstMatchIndex(text, patterns);
      if (hit === -1) continue;
      if (!best || hit < best.index) {
        best = { index: hit, schoolId };
      }
    }
  }

  if (best) {
    return { matched: true, schoolId: best.schoolId, sport: sport?.label };
  }

  if (CONFERENCE_RULES.some((pattern) => pattern.test(text))) {
    return { matched: true, sport: sport?.label };
  }

  return { matched: false };
}
