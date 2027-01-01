import crypto from "node:crypto";
import {
  INSTALLATION_KEY_DOMAIN,
  INSTALLATION_SECRET_PATTERN,
  SECURITY_DEVICE_DOMAIN,
} from "@shared/privacy";

/** True for a client-generated installation secret. It is never logged or stored. */
export function isValidInstallationSecret(value: unknown): value is string {
  return typeof value === "string" && INSTALLATION_SECRET_PATTERN.test(value);
}

/** One-way installation key. The raw secret cannot be recovered from it. */
export function installationKeyFromSecret(secret: string): string {
  return crypto.createHash("sha256").update(`${INSTALLATION_KEY_DOMAIN}${secret}`).digest("hex");
}

/** Stable, non-reversible security report ID for one installation. */
export function securityDeviceIdFromSecret(secret: string): string {
  return crypto.createHash("sha256").update(`${SECURITY_DEVICE_DOMAIN}${secret}`).digest("hex");
}

export function hashSecretSha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}
