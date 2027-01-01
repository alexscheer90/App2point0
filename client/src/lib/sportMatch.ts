import type { Game, StandingsEntry } from "@shared/schema";

/**
 * Does a game or a standings row belong to the sports a reader follows?
 *
 * The MAC calendar feed mixes id styles: "wtennis" and "tennis", "wswim" and
 * "swimming", "gym" and "gymnastics". This maps the ids the app follows
 * (macSports) onto whatever the feed wrote.
 */

const normalise = (value: string) => value.toLowerCase().replace(/[^a-z]/g, "");

/**
 * Feed ids that belong to each sport the app follows.
 *
 * Two sources feed the game lists, and they tag a game differently. The MAC
 * calendar writes the words in the title ("Volleyball", "Lacrosse"), while the
 * school-site fallback writes the app's own id (verified responses: Toledo
 * volleyball games arrive as "wvball", cross country as "xc", lacrosse as
 * "wlax", field hockey as "fhockey"). Both forms must be in the list, or a
 * reader who follows the sport loses those games.
 */
const GAME_SPORT_KEYS: Record<string, string[]> = {
  baseball: ["baseball"],
  mbball: ["mbball", "mbasketball"],
  wbball: ["wbball", "wbasketball"],
  xc: ["xc", "crosscountry"],
  fhockey: ["fhockey", "fieldhockey", "hockey"],
  football: ["football"],
  mgolf: ["mgolf"],
  wgolf: ["wgolf"],
  gym: ["gym", "gymnastics"],
  wlax: ["wlax", "lacrosse"],
  rowing: ["rowing", "wrow"],
  wsoc: ["wsoc", "soccer"],
  softball: ["softball"],
  mswim: ["mswim", "mensswimming"],
  wswim: ["wswim", "womensswimming"],
  mten: ["mtennis", "mten"],
  wten: ["wtennis", "wten"],
  track: ["track"],
  wvball: ["wvball", "volleyball"],
  wrestling: ["wrestling"],
};

/** A feed id with no gender cannot tell the two sports apart, so it counts for both. */
const GENERIC_GAME_SPORTS: Record<string, string[]> = {
  tennis: ["mten", "wten"],
  swimming: ["mswim", "wswim"],
  swim: ["mswim", "wswim"],
  diving: ["mswim", "wswim"],
  golf: ["mgolf", "wgolf"],
  basketball: ["mbball", "wbball"],
  crosscountry: ["xc"],
};

export function gameMatchesSports(game: Game, sports: string[]): boolean {
  if (sports.length === 0) return true;

  const id = normalise(game.sportId ?? "");
  if (!id) return false;

  return sports.some((sport) => {
    const keys = GAME_SPORT_KEYS[sport] ?? [normalise(sport)];
    if (keys.some((key) => id === key || (key.length >= 3 && id.includes(key)))) return true;
    return (GENERIC_GAME_SPORTS[id] ?? []).includes(sport);
  });
}

/**
 * True when a game involves a followed school and a followed sport. An empty
 * list means "no limit", so following no schools keeps every school.
 */
export function gameMatchesFollowing(
  game: Game,
  schools: string[],
  sports: string[],
): boolean {
  if (schools.length === 0 && sports.length === 0) return true;
  if (
    schools.length > 0 &&
    !schools.includes(game.homeTeamId) &&
    !schools.includes(game.awayTeamId)
  ) {
    return false;
  }
  return gameMatchesSports(game, sports);
}

/** Standings rows carry the app's own sport ids, so they match directly. */
export function standingsEntryMatchesFollowing(
  entry: StandingsEntry,
  schools: string[],
  sports: string[],
): boolean {
  if (schools.length === 0 && sports.length === 0) return true;
  if (schools.length > 0 && !schools.includes(entry.schoolId)) return false;
  if (sports.length > 0 && !sports.includes(entry.sportId)) return false;
  return true;
}
