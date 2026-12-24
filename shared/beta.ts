/**
 * Shared beta monitoring rules.
 *
 * Only broad screen categories are counted, never full paths. Shared links
 * can carry game ids or query values, and hidden screens must stay hidden in
 * metrics just as they do in the app navigation.
 */

export const BETA_PLATFORMS = ["ios", "android", "web", "other"] as const;
export type BetaPlatform = (typeof BETA_PLATFORMS)[number];

export const BETA_SCREEN_FEATURES = [
  "today",
  "scores",
  "standings",
  "live",
  "scenarios",
  "schools",
  "news",
  "highlights",
  "blogs",
  "podcasts",
  "settings",
  "legal",
  "gameday",
  "media",
  "legacy",
  "games",
  "other",
] as const;
export type BetaScreenFeature = (typeof BETA_SCREEN_FEATURES)[number];

/** Features that may appear in stored usage rows (screen categories plus app open). */
export const BETA_ACTIVITY_FEATURES = ["app_open", ...BETA_SCREEN_FEATURES] as const;

export const BETA_RETENTION_DAYS = 120;
export const BETA_REPORT_RETENTION_DAYS = 90;

/** Map a screen path to one broad category. Unknown and hidden screens fall to "other". */
export function betaFeatureForPath(pathname: string | undefined | null): BetaScreenFeature {
  const clean = String(pathname ?? "/")
    .split("?")[0]
    .split("#")[0]
    .toLowerCase();
  if (clean === "/" || clean === "/today") return "today";
  const first = clean.split("/").filter(Boolean)[0] ?? "";
  switch (first) {
    case "scores":
      return "scores";
    case "standings":
      return "standings";
    case "live":
      return "live";
    case "scenarios":
      return "scenarios";
    case "schools":
      return "schools";
    case "news":
      return "news";
    case "highlights":
      return "highlights";
    case "blogs":
      return "blogs";
    case "podcasts":
      return "podcasts";
    case "settings":
      return "settings";
    case "legal":
      return "legal";
    case "gameday":
      return "gameday";
    case "media":
      return "media";
    case "legacy":
      return "legacy";
    case "games":
      return "games";
    default:
      return "other";
  }
}
