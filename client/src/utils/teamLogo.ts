import { macLogoSchools, otherTeamLogos } from "../data/teamLogos";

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
 * The logo for a team or school name, using the whole name only. Unlike
 * resolveTeamLogo, it does not drop trailing words, so "Massachusetts Lowell"
 * never picks up the Massachusetts (Amherst) logo.
 */
export function resolveExactTeamLogo(nameOrId?: string | null): string | undefined {
  if (!nameOrId) return undefined;
  const slug = slugify(nameOrId);
  if (macLogoSchools.has(slug)) return `/school-logos/${slug}.png`;
  if (otherTeamLogos.has(slug)) return `/school-logos/non-mac/${slug}.png`;
  return undefined;
}

/**
 * The logo for a team, or undefined when the library has none. Only paths that
 * exist are returned, so callers can use the result without an error handler.
 */
export function resolveTeamLogo(nameOrId?: string | null): string | undefined {
  if (!nameOrId) return undefined;
  const slugs = candidates(nameOrId);
  for (const slug of slugs) {
    if (macLogoSchools.has(slug)) return `/school-logos/${slug}.png`;
  }
  for (const slug of slugs) {
    if (otherTeamLogos.has(slug)) return `/school-logos/non-mac/${slug}.png`;
  }
  return undefined;
}
