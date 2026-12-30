/**
 * Web Push endpoint allowlist.
 *
 * The subscription endpoint is supplied by a public caller, and the server
 * later sends an HTTPS POST to it. Accept only real browser push services on
 * the default HTTPS port. Reject loopback, private IP addresses, custom ports,
 * credentials and any other host so the endpoint cannot be used as a general
 * request forwarder.
 */
const EXACT_HOSTS = new Set([
  "fcm.googleapis.com",
  "android.googleapis.com",
  "updates.push.services.mozilla.com",
  "web.push.apple.com",
  "push.apple.com",
]);

const WINDOWS_SUFFIX = ".notify.windows.com";

export function isAllowedWebPushEndpoint(value: unknown): boolean {
  if (typeof value !== "string" || value.length < 12 || value.length > 2048) return false;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return false;
    if (url.username || url.password) return false;
    if (url.port && url.port !== "443") return false;
    const host = url.hostname.toLowerCase();
    if (!host || host === "localhost" || host.endsWith(".local")) return false;
    // Reject IP literals (including bracketed IPv6) and numeric-only hosts.
    if (/^\[?[0-9a-f:.]+\]?$/i.test(host)) return false;
    if (EXACT_HOSTS.has(host)) return true;
    return host.endsWith(WINDOWS_SUFFIX) && host.length > WINDOWS_SUFFIX.length;
  } catch {
    return false;
  }
}
