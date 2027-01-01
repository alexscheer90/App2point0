/**
 * Device security checks for the phone apps.
 *
 * The iPhone and Android apps check for signs of a jailbreak, root access and
 * an attached debugger when they start. When a check fails, the app sends one
 * flag to the server with the time and a random app device ID. The website
 * does not run these checks. A flag is a hint for review, not a block.
 */

export const SECURITY_CHECKS = ["jailbreak", "root", "debugger"] as const;

export type SecurityCheck = (typeof SECURITY_CHECKS)[number];

export const SECURITY_PLATFORMS = ["ios", "android"] as const;

export type SecurityPlatform = (typeof SECURITY_PLATFORMS)[number];

/** Local storage key for the random app device ID (not a phone or ad ID). */
export const SECURITY_DEVICE_ID_KEY = "mac-device-id-v1";

/** How long a stored security flag is kept. Shortened from 180 days in 2.2.0. */
export const SECURITY_FLAG_RETENTION_DAYS = 30;

/**
 * The same failed check on the same device is reported at most once in this
 * window. The app also uses it to skip repeat sends inside the window.
 */
export const SECURITY_DUPLICATE_WINDOW_MS = 24 * 60 * 60 * 1000;

export interface SecurityFlagFinding {
  check: SecurityCheck;
  /** Time the app ran the check, as an ISO date string. */
  detectedAt: string;
}

/** Body of POST /api/security/flags. */
export interface SecurityFlagRequest {
  deviceId: string;
  platform: SecurityPlatform;
  appVersion?: string;
  /** True for a debug or development build, false for a release build. */
  debugBuild?: boolean;
  findings: SecurityFlagFinding[];
}

/** One saved flag: one failed check on one device. */
export interface SecurityFlagRecord {
  id: number;
  deviceId: string;
  platform: SecurityPlatform;
  check: SecurityCheck;
  appVersion: string | null;
  /** True when the report came from a debug or development build. */
  debugBuild: boolean;
  detectedAt: string;
  receivedAt: string;
}

/** Counts for monitoring. It holds no device IDs. */
export interface SecurityFlagSummary {
  total: number;
  devices: number;
  lastFlagAt: string | null;
  /** Flags from release builds. */
  production: number;
  /** Flags from debug or development builds. */
  debug: number;
}
