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

/** UTC day key used by server buckets and client resume checks. */
export function betaDayKey(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/** True when the app resumed on a different UTC day than its last tracked day. */
export function betaNeedsNewSessionDay(lastActiveDay: string, now: Date = new Date()): boolean {
  return betaDayKey(now) !== lastActiveDay;
}

/**
 * True when coming back to the foreground, or crossing into a new UTC day,
 * starts a fresh beta session. Returning from the background always starts a
 * new session; staying visible on the same day does not.
 */
export function betaShouldStartSession(
  lastActiveDay: string,
  now: Date = new Date(),
  resumedFromBackground: boolean = false,
): boolean {
  return resumedFromBackground || betaNeedsNewSessionDay(lastActiveDay, now);
}

/**
 * Remove personal or secret text from crash messages and stack traces before
 * they leave the device (the server applies the same rule again).
 *
 * URLs lose their query strings and fragments, email addresses become
 * [email], Authorization values and token-like key/value pairs are replaced,
 * and UUIDs, IP addresses, phone numbers and long mixed tokens are masked.
 */
export function redactBetaText(value: unknown): string {
  let text = String(value ?? "");
  // URLs: keep scheme, host and path only.
  text = text.replace(/\bhttps?:\/\/[^\s"'<>]+/gi, (url) => url.split(/[?#]/)[0]);
  // Email addresses.
  text = text.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]");
  // Authorization header values.
  text = text.replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, "$1 [token]");
  // Named secrets in headers, query strings, cookies or JSON.
  text = text.replace(
    /\b(authorization|password|passwd|secret|token|api[_-]?key|key|access[_-]?token|refresh[_-]?token|session[_-]?id)(\s*[:=]\s*)[^\s,;"'}]+/gi,
    "$1$2[redacted]",
  );
  text = text.replace(/([?&][^=\s&]+)=([^&\s]+)/g, "$1=[redacted]");
  // UUIDs, IP addresses and phone numbers.
  text = text.replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "[id]");
  text = text.replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "[ip]");
  text = text.replace(/(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g, "[phone]");
  // Long opaque tokens with both letters and digits (JWT parts, API keys).
  text = text.replace(/\b[A-Za-z0-9_-]{24,}\b/g, (token) =>
    /[A-Za-z]/.test(token) && /\d/.test(token) ? "[token]" : token,
  );
  return text;
}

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
