/**
 * Where the API lives.
 *
 * On the website the app and the API share one address, so every request can use
 * a relative path. A phone build has no such address: its files load from the
 * device, so the API must be named in full. Set VITE_API_BASE_URL at build time,
 * for example `https://api.example.com`, and every request goes there instead.
 *
 * When the value is empty the paths stay relative, so the current same-origin
 * setup keeps working with no change.
 */

const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env ?? {};

/** The API origin, without a trailing slash. Empty means "same origin". */
export const API_BASE_URL = (env.VITE_API_BASE_URL ?? "").trim().replace(/\/+$/, "");

/** Turn an API path such as "/api/news" into a full address when one is set. */
export function apiUrl(path: string): string {
  if (!API_BASE_URL) return path;
  if (/^[a-z]+:\/\//i.test(path)) return path;
  return `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

/**
 * The public website origin, without a trailing slash. Share links must point
 * at the website, not at a phone shell's local origin such as
 * capacitor://localhost. Empty means "use the API origin, then this page".
 */
export const PUBLIC_WEB_URL = (env.VITE_PUBLIC_WEB_URL ?? "").trim().replace(/\/+$/, "");

/** Turn a site path such as "/games/123" into a full address for sharing. */
export function siteUrl(path: string): string {
  if (/^[a-z]+:\/\//i.test(path)) return path;
  const origin =
    PUBLIC_WEB_URL ||
    API_BASE_URL ||
    (typeof window !== "undefined" ? window.location.origin : "");
  if (!origin) return path;
  return `${origin}${path.startsWith("/") ? path : `/${path}`}`;
}

/** The live score socket address, matching the API address when one is set. */
export function wsUrl(path = "/ws"): string {
  if (API_BASE_URL) {
    const socketBase = API_BASE_URL.startsWith("https://")
      ? `wss://${API_BASE_URL.slice("https://".length)}`
      : API_BASE_URL.startsWith("http://")
        ? `ws://${API_BASE_URL.slice("http://".length)}`
        : API_BASE_URL;
    return `${socketBase}${path.startsWith("/") ? path : `/${path}`}`;
  }

  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}${path.startsWith("/") ? path : `/${path}`}`;
}
