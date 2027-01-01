/**
 * Shared privacy rules, consent versions and deletion contracts.
 *
 * Consent versions follow the policy version that explained the feature. When a
 * later policy makes a material change to an optional feature, raise the
 * matching version so the app asks for consent again.
 */

export const PRIVACY_DISCLOSURE_VERSION = "2026-12-31";
export const BETA_CONSENT_VERSION = "2026-12-31";
export const SECURITY_CONSENT_VERSION = "2026-12-31";
export const NOTIFICATION_DISCLOSURE_VERSION = "2026-12-31";
export const LIVE_ACTIVITY_DISCLOSURE_VERSION = "2026-12-31";

/** Domain separators for one-way identifiers derived from an installation secret. */
export const INSTALLATION_KEY_DOMAIN = "mobile-maction-install:v1:";
export const SECURITY_DEVICE_DOMAIN = "mobile-maction-security:v1:";

/** A one-way installation identifier derived from the device secret (hex SHA-256). */
export const INSTALLATION_ID_PATTERN = /^[a-f0-9]{64}$/;

/** Client-generated installation secret (32 random bytes, base64url). */
export const INSTALLATION_SECRET_PATTERN = /^[A-Za-z0-9_-]{24,128}$/;

export interface DeletionActivityCredential {
  activityId: string;
  activitySecret: string;
}

/** Body of POST /api/privacy/delete. */
export interface InstallationDeletionRequest {
  /** The device-held installation secret. It is never stored in clear on the server. */
  installationSecret: string;
  /** Optional local beta ID so opt-in beta usage rows for this install can be removed. */
  betaInstallId?: string;
  /** Followed Live Activity credentials held on this device. */
  activities?: DeletionActivityCredential[];
}

export interface InstallationDeletionResponse {
  ok: true;
  deleted: {
    pushSubscriptions: number;
    liveActivities: number;
    betaUsageRows: number;
    securityFlags: number;
  };
  completedAt: string;
}

export type ConsentStatus = "on" | "off";

export interface ConsentRecord {
  status: ConsentStatus;
  version: string;
  updatedAt: string;
}

/**
 * Parse a stored consent value. Accepts the legacy plain "on"/"off" values so
 * existing beta testers keep the choice they already made. A legacy "on" is
 * treated as consent under the current version only until the feature changes
 * materially; bumping the version makes `consentMatchesVersion` false.
 */
export function parseConsentRecord(raw: string | null | undefined): ConsentRecord | null {
  if (!raw) return null;
  if (raw === "on" || raw === "off") {
    return { status: raw, version: "legacy", updatedAt: "" };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<ConsentRecord> | null;
    if (!parsed || (parsed.status !== "on" && parsed.status !== "off")) return null;
    return {
      status: parsed.status,
      version: typeof parsed.version === "string" ? parsed.version : "legacy",
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : "",
    };
  } catch {
    return null;
  }
}

/** True when the stored choice is "on". Legacy choices count at their own version. */
export function isConsentOn(raw: string | null | undefined): boolean {
  return parseConsentRecord(raw)?.status === "on";
}

/**
 * True when a stored "on" choice was made under a different disclosure
 * version. The caller can then ask for fresh consent before any new reporting.
 */
export function consentNeedsRenewal(
  raw: string | null | undefined,
  currentVersion: string,
): boolean {
  const record = parseConsentRecord(raw);
  return Boolean(record && record.status === "on" && record.version !== currentVersion);
}
