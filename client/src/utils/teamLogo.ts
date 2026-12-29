import { macLogoSchools, otherTeamLogos } from "../data/teamLogos";
import { espnTeamLogos } from "../data/espnTeamLogos";

/**
 * Turns a team name or id into the file name the logo library uses.
 *
 * Live scores and schedules give us "Evansville", "University of Illinois-Chicago"
 * or an id like "unknown-morgan-st-"; the library stores plain slugs.
 */
function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/^unknown[-_ ]+/, "")
    .replace(/^university of /, "")
    .replace(/^univ\.? of /, "")
    .replace(/\s+university$/, "")
    .replace(/\s+college$/, "")
    .replace(/[^a-z0-9]/g, "");
}

/** Candidate slugs, most specific first: the full name, then without 1-2 trailing words. */
function candidates(value: string): string[] {
  const words = value
    .replace(/^unknown[-_ ]+/i, "")
    .toLowerCase()
    .split(/[\s-]+/)
    .filter(Boolean);
  const trail: string[] = [];
  for (let drop = 0; drop <= 2 && words.length - drop >= 1; drop += 1) {
    trail.push(words.slice(0, words.length - drop).join(" "));
  }
  const slugs = [slugify(value), ...trail.map(slugify)];
  return Array.from(new Set(slugs.filter(Boolean)));
}

/**
 * Other names the feeds use for a school that already has a local logo file.
 * Keeps every spelling of an opponent on the same logo.
 */
const LOCAL_LOGO_ALIASES: Record<string, string> = {
  wilberforceuniversityohio: "wilberforce",
  iuwesleyan: "indianawesleyan",
  bryantstrattonohio: "bryantstrattonoh",
  bryantstrattoncollegeoh: "bryantstrattonoh",
  texaswomansuniversity: "texaswomans",
  xavierlouisiana: "xavierla",
};

function localSlug(slug: string): string {
  return LOCAL_LOGO_ALIASES[slug] ?? slug;
}

/**
 * The logo for a team or school name, using the whole name only. Unlike
 * resolveTeamLogo, it does not drop trailing words, so "Massachusetts Lowell"
 * never picks up the Massachusetts (Amherst) logo.
 */
export function resolveExactTeamLogo(nameOrId?: string | null): string | undefined {
  if (!nameOrId) return undefined;
  const slug = localSlug(slugify(nameOrId));
  if (macLogoSchools.has(slug)) return `/school-logos/${slug}.png`;
  if (otherTeamLogos.has(slug)) return `/school-logos/non-mac/${slug}.png`;
  return undefined;
}

/**
 * Name forms to try in the ESPN logo list: the plain name, the name with "&"
 * read as "and" (or dropped), "St" read as "State" at the end or "Saint" at
 * the start, and the name without a trailing "University" or "College".
 */
function espnSlugs(value: string): string[] {
  const cleaned = value
    .toLowerCase()
    .replace(/^unknown[-_ ]+/, "")
    .replace(/^the\s+/, "")
    .replace(/^university of\s+/, "")
    .replace(/^univ\.?\s+of\s+/, "")
    .replace(/&/g, " and ")
    .replace(/[.'\u2019]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const words = cleaned.split(" ").filter(Boolean);
  const stWords = words.map((word, index) => {
    if (word !== "st") return word;
    if (index === words.length - 1 && words.length > 1) return "state";
    if (index === 0 && words.length > 1) return "saint";
    return word;
  });
  const forms: string[][] = [words, stWords];
  for (const list of [words, stWords]) {
    const trimmed = [...list];
    while (
      trimmed.length > 1 &&
      (trimmed[trimmed.length - 1] === "university" ||
        trimmed[trimmed.length - 1] === "college")
    ) {
      trimmed.pop();
    }
    forms.push(trimmed);
  }
  const slugs = new Set<string>();
  for (const list of forms) {
    slugs.add(list.join("").replace(/[^a-z0-9]/g, ""));
    slugs.add(list.filter((word) => word !== "and").join("").replace(/[^a-z0-9]/g, ""));
  }
  slugs.delete("");
  return Array.from(slugs);
}

/**
 * The logo for a team from the ESPN college logo list. This is a fallback for
 * schools that are not in the local library. It tries common name forms, such
 * as abbreviations, "St." for State or Saint, and "University of" names.
 */
export function resolveEspnTeamLogo(nameOrId?: string | null): string | undefined {
  if (!nameOrId) return undefined;
  for (const slug of espnSlugs(nameOrId)) {
    const logo = espnTeamLogos[slug];
    if (logo) return logo;
  }
  return undefined;
}

/**
 * The logo for a team, or undefined when the library has none. Only paths that
 * exist are returned, so callers can use the result without an error handler.
 */
export function resolveTeamLogo(nameOrId?: string | null): string | undefined {
  if (!nameOrId) return undefined;
  const slugs = candidates(nameOrId).map(localSlug);
  for (const slug of slugs) {
    if (macLogoSchools.has(slug)) return `/school-logos/${slug}.png`;
  }
  for (const slug of slugs) {
    if (otherTeamLogos.has(slug)) return `/school-logos/non-mac/${slug}.png`;
  }
  return undefined;
}
