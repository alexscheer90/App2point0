import type { NewsItem, Sport } from "@shared/schema";
import { compareNewsNewestFirst, newsStoryKey } from "@shared/newsIdentity";
import { macSports } from "../data/macSports";
import { MAC_AFFILIATE_MEMBERSHIPS } from "@shared/conferenceMembership";
import { favoriteFirstNews } from "./favoritePriority";

/**
 * Which sports the reader follows, matched against the sport label an article
 * carries.
 *
 * School sites file an article under one or more sports, e.g. "Football,
 * General" or "Men's Cross Country, Women's Cross Country". This turns those
 * labels into the sport ids the app uses everywhere else, so one filter can
 * cover every school.
 */

const normalise = (value: string) =>
  value
    .toLowerCase()
    .replace(/&/g, " and ")
    // "Women's Basketball" becomes "womens basketball", so the gender is readable.
    .replace(/['\u2019]/g, "")
    .replace(/[^a-z]+/g, " ")
    .trim();

/** The sport name without its gender words, e.g. "Swimming and Diving". */
function familyOf(sport: Sport): string {
  return normalise(sport.name);
}

const FAMILY_ALIASES: Record<string, string> = {
  xc: "cross country",
  "cross country": "cross country",
  track: "track and field",
  "track and field": "track and field",
  swimming: "swimming and diving",
  "swimming and diving": "swimming and diving",
  "swimming diving": "swimming and diving",
  diving: "swimming and diving",
};

/** Sport ids an article belongs to, from its sport label. Empty when unknown. */
export function sportIdsForNews(sportLabel?: string): string[] {
  if (!sportLabel) return [];

  const ids = new Set<string>();

  for (const raw of sportLabel.split(",")) {
    let label = normalise(raw);
    if (!label) continue;

    let gender: string | null = null;
    const prefix = label.match(/^(men|mens|women|womens|coed) /);
    if (prefix) {
      gender = prefix[1].startsWith("w") ? "women" : prefix[1] === "coed" ? "mixed" : "men";
      label = label.slice(prefix[0].length);
    }

    const family = FAMILY_ALIASES[label] ?? label;
    for (const sport of macSports) {
      if (familyOf(sport) !== family) continue;
      if (gender && sport.gender !== gender && sport.gender !== "mixed") continue;
      ids.add(sport.id);
    }
  }

  return Array.from(ids);
}

/**
 * True when an article belongs to the followed schools and followed sports.
 *
 * An empty list means "no limit": follow no schools and every school counts,
 * follow no sports and every sport counts. When the reader does follow sports,
 * an article that carries no sport label cannot be shown.
 */
export function newsMatchesFollowing(
  item: Pick<NewsItem, "schoolId" | "sport">,
  schools: string[],
  sports: string[],
): boolean {
  if (schools.length === 0 && sports.length === 0) return true;
  // The conference feed, National Media, and affiliate schools have no single
  // full-member school. Keep them visible when the reader follows any school.
  const isConferenceWide =
    item.schoolId === "national" ||
    item.schoolId === "conference" ||
    MAC_AFFILIATE_MEMBERSHIPS.some((membership) => membership.schoolId === item.schoolId);
  if (schools.length > 0 && !isConferenceWide && !schools.includes(item.schoolId)) return false;
  if (sports.length > 0) {
    const ids = sportIdsForNews(item.sport);
    if (!ids.some((id) => sports.includes(id))) return false;
  }
  return true;
}

export interface NewsFeedQuery {
  schools?: string[];
  sports?: string[];
  favoriteSchoolId?: string | null;
  maxFavoriteFirst?: number;
}

/**
 * Build the list the reader should page through: one copy of every story,
 * newest first, matching the followed schools and sports, with the favorite
 * school's stories first. This runs on the full feed before pagination, so a
 * filter or priority order never hides matching stories on later pages.
 */
export function filterAndPrioritizeNews<T extends Pick<NewsItem, "id" | "schoolId" | "url" | "publishedAt" | "sport">>(
  items: T[],
  query: NewsFeedQuery = {},
): T[] {
  const seen = new Set<string>();
  const unique: T[] = [];
  for (const item of items) {
    const key = newsStoryKey(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }
  unique.sort(compareNewsNewestFirst);
  const schools = query.schools ?? [];
  const sports = query.sports ?? [];
  const filtered = unique.filter((item) => newsMatchesFollowing(item, schools, sports));
  if (!query.favoriteSchoolId) return filtered;
  return favoriteFirstNews(filtered, query.favoriteSchoolId, query.maxFavoriteFirst ?? 2);
}
