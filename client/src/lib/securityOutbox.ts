import {
  SECURITY_CHECKS,
  SECURITY_DUPLICATE_WINDOW_MS,
  type SecurityCheck,
  type SecurityFlagFinding,
  type SecurityFlagRequest,
} from "@shared/security";

/**
 * Local storage helpers for the phone apps' security flags.
 *
 * Two records live on the device only:
 * - the time each failed check was last sent, so a launch loop does not send
 *   the same check to the server again and again;
 * - a small outbox of flag requests that could not be sent, retried when the
 *   network returns. Clearing app data removes both.
 *
 * These helpers take a storage object so they can be tested without a browser.
 */

export const SECURITY_SENT_STORAGE_KEY = "mac-security-sent-v1";
export const SECURITY_OUTBOX_STORAGE_KEY = "mac-security-outbox-v1";
export const MAX_PENDING_REQUESTS = 5;

export interface SecurityStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function isCheck(value: unknown): value is SecurityCheck {
  return (
    typeof value === "string" && (SECURITY_CHECKS as readonly string[]).includes(value)
  );
}

/** Last sent time (ms) for each failed check. Broken entries are dropped. */
export function readSentLog(storage: SecurityStorage): Partial<Record<SecurityCheck, number>> {
  try {
    const raw = storage.getItem(SECURITY_SENT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const log: Partial<Record<SecurityCheck, number>> = {};
    for (const check of SECURITY_CHECKS) {
      const value = parsed?.[check];
      if (typeof value === "number" && Number.isFinite(value) && value > 0) log[check] = value;
    }
    return log;
  } catch {
    return {};
  }
}

function writeSentLog(
  storage: SecurityStorage,
  log: Partial<Record<SecurityCheck, number>>,
): void {
  try {
    storage.setItem(SECURITY_SENT_STORAGE_KEY, JSON.stringify(log));
  } catch {
    // Blocked storage only means one extra send.
  }
}

/**
 * Drop findings already sent inside the duplicate window. A sent time in the
 * future (the device clock moved back) also counts as recent.
 */
export function findUnsentFindings(
  storage: SecurityStorage,
  findings: SecurityFlagFinding[],
  nowMs: number,
): SecurityFlagFinding[] {
  const log = readSentLog(storage);
  return findings.filter((finding) => {
    const sentAt = log[finding.check];
    if (typeof sentAt !== "number") return true;
    return sentAt <= nowMs - SECURITY_DUPLICATE_WINDOW_MS;
  });
}

/** Remember that these findings reached the server. */
export function markFindingsSent(
  storage: SecurityStorage,
  findings: SecurityFlagFinding[],
  nowMs: number,
): void {
  const log = readSentLog(storage);
  for (const finding of findings) log[finding.check] = nowMs;
  writeSentLog(storage, log);
}

function sanitizeRequest(value: unknown): SecurityFlagRequest | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Partial<SecurityFlagRequest>;
  if (typeof item.deviceId !== "string" || !/^[A-Za-z0-9-]{8,64}$/.test(item.deviceId)) {
    return null;
  }
  if (item.platform !== "ios" && item.platform !== "android") return null;
  if (!Array.isArray(item.findings)) return null;
  const findings: SecurityFlagFinding[] = [];
  for (const finding of item.findings) {
    if (!finding || !isCheck(finding.check) || typeof finding.detectedAt !== "string") continue;
    if (!findings.some((existing) => existing.check === finding.check)) {
      findings.push({ check: finding.check, detectedAt: finding.detectedAt });
    }
  }
  if (findings.length === 0) return null;
  const request: SecurityFlagRequest = {
    deviceId: item.deviceId,
    platform: item.platform,
    findings,
  };
  if (typeof item.appVersion === "string") request.appVersion = item.appVersion.slice(0, 32);
  if (typeof item.debugBuild === "boolean") request.debugBuild = item.debugBuild;
  return request;
}

/** Flag requests still waiting to reach the server. */
export function readOutbox(storage: SecurityStorage): SecurityFlagRequest[] {
  try {
    const raw = storage.getItem(SECURITY_OUTBOX_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const requests: SecurityFlagRequest[] = [];
    for (const value of parsed) {
      const request = sanitizeRequest(value);
      if (request) requests.push(request);
      if (requests.length >= MAX_PENDING_REQUESTS) break;
    }
    return requests;
  } catch {
    return [];
  }
}

function writeOutbox(storage: SecurityStorage, requests: SecurityFlagRequest[]): void {
  try {
    if (requests.length === 0) storage.removeItem(SECURITY_OUTBOX_STORAGE_KEY);
    else {
      storage.setItem(
        SECURITY_OUTBOX_STORAGE_KEY,
        JSON.stringify(requests.slice(-MAX_PENDING_REQUESTS)),
      );
    }
  } catch {
    // Blocked storage: the flag stays unsent for this launch.
  }
}

/**
 * Add a request that failed to send. Findings for the same device and check
 * merge into one pending request so the outbox stays small.
 */
export function queueOutboxRequest(
  storage: SecurityStorage,
  request: SecurityFlagRequest,
): SecurityFlagRequest[] {
  const requests = readOutbox(storage);
  const existingIndex = requests.findIndex(
    (item) => item.deviceId === request.deviceId && item.platform === request.platform,
  );
  if (existingIndex >= 0) {
    const existing = requests[existingIndex];
    const findings = existing.findings.slice();
    for (const finding of request.findings) {
      const at = findings.findIndex((item) => item.check === finding.check);
      if (at >= 0) findings[at] = finding;
      else findings.push(finding);
    }
    requests[existingIndex] = { ...existing, ...request, findings };
  } else {
    requests.push(request);
  }
  writeOutbox(storage, requests);
  return readOutbox(storage);
}

/** Remove a request after the server accepted it or refused it for good. */
export function removeOutboxRequest(
  storage: SecurityStorage,
  request: SecurityFlagRequest,
): SecurityFlagRequest[] {
  const requests = readOutbox(storage).filter(
    (item) => !(item.deviceId === request.deviceId && item.platform === request.platform),
  );
  writeOutbox(storage, requests);
  return requests;
}

export function clearOutbox(storage: SecurityStorage): void {
  try {
    storage.removeItem(SECURITY_OUTBOX_STORAGE_KEY);
    storage.removeItem(SECURITY_SENT_STORAGE_KEY);
  } catch {
    // Nothing to clear.
  }
}
