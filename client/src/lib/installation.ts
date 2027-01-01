import {
  INSTALLATION_KEY_DOMAIN,
  INSTALLATION_SECRET_PATTERN,
  SECURITY_DEVICE_DOMAIN,
} from "@shared/privacy";

/**
 * Installation identity without an account.
 *
 * The device creates one random secret and keeps it in local storage. Server
 * requests carry only a one-way key derived from that secret, and deletion
 * requests send the secret itself over HTTPS so the server can derive the same
 * key and remove only this installation's rows. The secret is not a phone or
 * advertising identifier and is never sent with ordinary content requests.
 */

export const INSTALLATION_SECRET_STORAGE_KEY = "mac-installation-secret-v1";

const BASE64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

function base64UrlNoPadding(bytes: Uint8Array): string {
  let encoded = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index];
    const second = index + 1 < bytes.length ? bytes[index + 1] : 0;
    const third = index + 2 < bytes.length ? bytes[index + 2] : 0;
    encoded += BASE64URL[first >> 2];
    encoded += BASE64URL[((first & 0x03) << 4) | (second >> 4)];
    if (index + 1 < bytes.length) {
      encoded += BASE64URL[((second & 0x0f) << 2) | (third >> 6)];
    }
    if (index + 2 < bytes.length) encoded += BASE64URL[third & 0x3f];
  }
  return encoded;
}

function secureRandomBytes(length: number): Uint8Array | null {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
      const bytes = new Uint8Array(length);
      crypto.getRandomValues(bytes);
      return bytes;
    }
  } catch {
    // No secure random source: do not create a weak credential.
  }
  return null;
}

/** The device-held installation secret, created on first use. Null when storage is blocked. */
export function getInstallationSecret(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const existing = window.localStorage.getItem(INSTALLATION_SECRET_STORAGE_KEY);
    if (existing && INSTALLATION_SECRET_PATTERN.test(existing)) return existing;
    const bytes = secureRandomBytes(32);
    if (!bytes) return null;
    const secret = base64UrlNoPadding(bytes);
    if (!INSTALLATION_SECRET_PATTERN.test(secret)) return null;
    window.localStorage.setItem(INSTALLATION_SECRET_STORAGE_KEY, secret);
    return secret;
  } catch {
    return null;
  }
}

let cachedInstallationKey: { secret: string; id: string } | null = null;

export function clearInstallationSecret(): void {
  cachedInstallationKey = null;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(INSTALLATION_SECRET_STORAGE_KEY);
  } catch {
    // Storage is blocked.
  }
}

async function sha256Hex(input: string): Promise<string | null> {
  try {
    if (typeof crypto === "undefined" || !crypto.subtle) return null;
    const data = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  } catch {
    return null;
  }
}

/** One-way installation key sent with push and Live Activity registrations. */
export async function getInstallationId(): Promise<string | null> {
  const secret = getInstallationSecret();
  if (!secret) return null;
  if (cachedInstallationKey?.secret === secret) return cachedInstallationKey.id;
  const id = await sha256Hex(`${INSTALLATION_KEY_DOMAIN}${secret}`);
  if (id) cachedInstallationKey = { secret, id };
  return id;
}

/** Stable, non-reversible security report ID for this installation. */
export async function getSecurityDeviceId(): Promise<string | null> {
  const secret = getInstallationSecret();
  if (!secret) return null;
  return await sha256Hex(`${SECURITY_DEVICE_DOMAIN}${secret}`);
}
