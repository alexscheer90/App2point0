/**
 * Fetch helper for Render cold starts, weak connections and provider outages.
 *
 * Foreground requests have a hard total deadline (8 seconds by default) that
 * includes every retry, the response headers and the response body. When the
 * deadline is reached the request stops instead of waiting through several
 * long attempts. Safe GET requests get a small number of bounded retries.
 *
 * Retries are shared per host: when one request starts retrying a host that is
 * waking up or unavailable, other requests to the same host do not start their
 * own retry chains. They fail fast (or return cache) and let the first request
 * finish recovery. This stops a screen with several feeds from multiplying the
 * wait when the server is down.
 *
 * A small status feed tells the app shell when it is retrying, so the reader
 * sees "Server is waking up" instead of an empty screen.
 */

export type ServerStatus = "online" | "retrying" | "offline" | "failed";

export interface ServerStatusEvent {
  state: ServerStatus;
  attempt?: number;
  delayMs?: number;
  detail?: string;
}

export interface FetchWithRetryOptions extends RequestInit {
  /** Total tries. Default 3 for safe requests, 1 for other methods. */
  attempts?: number;
  /** Time limit for one try. Default 5 seconds. Also capped by the deadline. */
  timeoutMs?: number;
  /** Hard total deadline for all tries and response processing. Default 8 seconds. */
  deadlineMs?: number;
  /** Delay before the first retry. Default 1 second. */
  retryDelayMs?: number;
  /** Longest delay between tries. Default 4 seconds. */
  maxDelayMs?: number;
  /** Set false for background calls that should not change the app banner. */
  reportStatus?: boolean;
  /** Test hook for the wait between tries. */
  sleep?: (ms: number, signal?: AbortSignal | null) => Promise<void>;
}

export const FOREGROUND_DEADLINE_MS = 8_000;
export const DEFAULT_TIMEOUT_MS = 5_000;
const DEFAULT_ATTEMPTS = 3;
const DEFAULT_RETRY_DELAY_MS = 1_000;
const DEFAULT_MAX_DELAY_MS = 4_000;
const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);

type StatusListener = (event: ServerStatusEvent) => void;
const statusListeners = new Set<StatusListener>();
let currentStatus: ServerStatusEvent = { state: "online" };

// One active retry chain per origin. Concurrent requests stop after their
// first failed try while another request is already recovering that host.
const hostRetryLocks = new Set<string>();

export function getServerStatus(): ServerStatusEvent {
  return currentStatus;
}

export function subscribeServerStatus(listener: StatusListener): () => void {
  statusListeners.add(listener);
  listener(currentStatus);
  return () => {
    statusListeners.delete(listener);
  };
}

function setServerStatus(event: ServerStatusEvent): void {
  currentStatus = event;
  for (const listener of Array.from(statusListeners)) {
    try {
      listener(event);
    } catch {
      // A broken listener must not stop the request.
    }
  }
}

/** Reset the status feed between tests. */
export function resetServerStatus(): void {
  currentStatus = { state: "online" };
  hostRetryLocks.clear();
  for (const listener of Array.from(statusListeners)) {
    try {
      listener(currentStatus);
    } catch {
      // Ignore listener errors in tests.
    }
  }
}

/** True when an error looks like a network drop or a timeout. */
export function isWakeError(error: unknown): boolean {
  if (!error) return false;
  if (error instanceof TypeError) return true;
  const name = (error as { name?: unknown })?.name;
  return name === "AbortError" || name === "TimeoutError";
}

export function isRetryableStatus(status: number): boolean {
  return RETRYABLE_STATUS.has(status);
}

function wait(ms: number, signal?: AbortSignal | null): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("The request was cancelled.", "AbortError"));
      return;
    }
    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("The request was cancelled.", "AbortError"));
    };
    if (signal) signal.addEventListener("abort", onAbort, { once: true });
  });
}

function retryDelay(attempt: number, baseMs: number, maxMs: number, retryAfterHeader?: string | null): number {
  let delay = Math.min(baseMs * Math.pow(2, Math.max(0, attempt - 1)), maxMs);
  if (retryAfterHeader) {
    const seconds = Number(retryAfterHeader);
    if (Number.isFinite(seconds) && seconds > 0) {
      delay = Math.min(Math.max(seconds * 1000, baseMs), maxMs);
    }
  }
  // A small jitter stops many screens from retrying at the same instant.
  const jitter = 0.85 + Math.random() * 0.3;
  return Math.round(delay * jitter);
}

function isSafeMethod(method: string | undefined): boolean {
  const upper = (method || "GET").toUpperCase();
  return upper === "GET" || upper === "HEAD";
}

function originOf(urlText: string): string {
  try {
    const base = typeof location !== "undefined" && location?.href ? location.href : undefined;
    return new URL(urlText, base).origin;
  } catch {
    // Relative test or custom URLs still share one logical host.
    return urlText.split("?")[0].split("#")[0];
  }
}

function tryLockHost(host: string): boolean {
  if (hostRetryLocks.has(host)) return false;
  hostRetryLocks.add(host);
  return true;
}

function releaseHost(host: string): void {
  hostRetryLocks.delete(host);
}

function offlineState(): ServerStatus {
  return typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "failed";
}

function timeoutError(timeoutMs: number): DOMException {
  return new DOMException(`Request timed out after ${timeoutMs} ms`, "TimeoutError");
}

/**
 * Fetch with a hard total deadline and bounded retries for network failures
 * and gateway errors. Non-safe methods such as POST run once.
 *
 * The deadline covers every attempt, the wait between attempts and reading the
 * response body, so response processing cannot outlive the foreground budget.
 */
export async function fetchWithRetry(
  input: RequestInfo | URL,
  options: FetchWithRetryOptions = {},
): Promise<Response> {
  const {
    attempts: requestedAttempts,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    deadlineMs = FOREGROUND_DEADLINE_MS,
    retryDelayMs = DEFAULT_RETRY_DELAY_MS,
    maxDelayMs = DEFAULT_MAX_DELAY_MS,
    reportStatus = true,
    sleep = wait,
    signal: outerSignal,
    ...init
  } = options;

  const safe = isSafeMethod(init.method);
  const attempts = Math.max(1, requestedAttempts ?? (safe ? DEFAULT_ATTEMPTS : 1));
  const urlText = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  const host = originOf(urlText);
  const totalBudget = Math.max(1, Number.isFinite(deadlineMs) ? deadlineMs : FOREGROUND_DEADLINE_MS);
  const startedAt = Date.now();
  const deadlineAt = startedAt + totalBudget;

  let lastError: unknown = null;
  let holdsHostLock = false;

  const release = () => {
    if (holdsHostLock) {
      holdsHostLock = false;
      releaseHost(host);
    }
  };

  const remainingMs = () => deadlineAt - Date.now();

  try {
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      if (outerSignal?.aborted) {
        throw new DOMException("The request was cancelled.", "AbortError");
      }

      const remaining = remainingMs();
      if (remaining <= 0) {
        const budgetError = lastError ?? timeoutError(totalBudget);
        if (reportStatus) {
          setServerStatus({
            state: offlineState(),
            detail: budgetError instanceof Error ? budgetError.message : String(budgetError),
          });
        }
        throw budgetError;
      }

      const attemptTimeout = Math.max(1, Math.min(timeoutMs, remaining));
      const controller = new AbortController();
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, attemptTimeout);
      const onOuterAbort = () => controller.abort();
      if (outerSignal) outerSignal.addEventListener("abort", onOuterAbort, { once: true });

      const clearAttempt = () => {
        clearTimeout(timer);
        if (outerSignal) outerSignal.removeEventListener("abort", onOuterAbort);
      };

      try {
        const response = await fetch(input, { ...init, signal: controller.signal });
        const retryableResponse =
          safe && isRetryableStatus(response.status) && attempt < attempts;

        if (retryableResponse) {
          clearAttempt();
          // Release the failed body before the next try.
          void response.body?.cancel().catch(() => {});
          const delay = retryDelay(
            attempt,
            retryDelayMs,
            maxDelayMs,
            response.headers.get("retry-after"),
          );

          // Another request is already recovering this host. Do not start an
          // independent retry chain; return this answer at once so callers can
          // show cached data instead of multiplying the wait.
          if (!holdsHostLock) {
            if (!tryLockHost(host)) {
              if (reportStatus) setServerStatus({ state: offlineState(), detail: `HTTP ${response.status}` });
              return response;
            }
            holdsHostLock = true;
          }

          if (remainingMs() <= delay) {
            // Not enough time left in the foreground budget for another try.
            if (reportStatus) setServerStatus({ state: offlineState(), detail: `HTTP ${response.status}` });
            return response;
          }

          if (reportStatus) {
            setServerStatus({
              state: "retrying",
              attempt: attempt + 1,
              delayMs: delay,
              detail: `HTTP ${response.status}`,
            });
          }
          await sleep(delay, outerSignal);
          continue;
        }

        // Read the body while the attempt timer is still active. The clone
        // keeps the original response readable for the caller while the
        // deadline also covers response processing.
        try {
          const copy = response.clone();
          await copy.arrayBuffer();
        } catch (bodyError) {
          if (timedOut && !outerSignal?.aborted) throw timeoutError(attemptTimeout);
          throw bodyError;
        }
        clearAttempt();

        if (response.ok) {
          release();
          if (reportStatus) setServerStatus({ state: "online" });
          return response;
        }

        release();
        if (reportStatus) {
          if (isRetryableStatus(response.status)) {
            setServerStatus({
              state: offlineState(),
              detail: `HTTP ${response.status}`,
            });
          } else {
            // The server answered. A 4xx is a normal response, not a wake error.
            setServerStatus({ state: "online" });
          }
        }
        return response;
      } catch (error) {
        clearAttempt();

        if (outerSignal?.aborted) {
          throw error;
        }

        lastError = timedOut ? timeoutError(attemptTimeout) : error;
        const retryable = timedOut || isWakeError(error);
        const canRetry = safe && retryable && attempt < attempts;

        if (!canRetry) {
          release();
          if (reportStatus) {
            setServerStatus({
              state: offlineState(),
              detail: lastError instanceof Error ? lastError.message : String(lastError),
            });
          }
          throw lastError;
        }

        const delay = retryDelay(attempt, retryDelayMs, maxDelayMs);
        // Do not start the shared retry lock when there is no time left for
        // another attempt. The caller gets the timeout at once.
        if (remainingMs() <= delay) {
          release();
          if (reportStatus) {
            setServerStatus({
              state: offlineState(),
              detail: lastError instanceof Error ? lastError.message : String(lastError),
            });
          }
          throw timedOut ? timeoutError(totalBudget) : lastError;
        }

        // One request per host runs the retry chain. A concurrent request that
        // failed while recovery is in progress fails fast instead of issuing
        // its own retries against the same unavailable server.
        if (!holdsHostLock) {
          if (!tryLockHost(host)) {
            if (reportStatus) {
              setServerStatus({
                state: offlineState(),
                detail: lastError instanceof Error ? lastError.message : String(lastError),
              });
            }
            throw lastError;
          }
          holdsHostLock = true;
        }

        if (reportStatus) {
          setServerStatus({
            state:
              typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "retrying",
            attempt: attempt + 1,
            delayMs: delay,
            detail: lastError instanceof Error ? lastError.message : String(lastError),
          });
        }
        await sleep(delay, outerSignal);
      }
    }
  } finally {
    release();
  }

  throw lastError ?? new Error("The request did not complete.");
}
