/**
 * Fetch helper for the Render cold start and weak connections.
 *
 * Render can answer 502, 503 or 504 (or drop the connection) while the server
 * instance wakes up. Safe requests such as GET retry with back-off, and each
 * try has a time limit so a request cannot hang forever. A small status feed
 * tells the app shell when it is retrying, so the reader sees "Server is
 * waking up" instead of an empty screen.
 */

export type ServerStatus = "online" | "retrying" | "offline" | "failed";

export interface ServerStatusEvent {
  state: ServerStatus;
  attempt?: number;
  delayMs?: number;
  detail?: string;
}

export interface FetchWithRetryOptions extends RequestInit {
  /** Total tries. Default 5 for safe requests, 1 for other methods. */
  attempts?: number;
  /** Time limit for one try. Default 15 seconds. */
  timeoutMs?: number;
  /** Delay before the first retry. Default 2 seconds. */
  retryDelayMs?: number;
  /** Longest delay between tries. Default 15 seconds. */
  maxDelayMs?: number;
  /** Set false for background calls that should not change the app banner. */
  reportStatus?: boolean;
  /** Test hook for the wait between tries. */
  sleep?: (ms: number, signal?: AbortSignal | null) => Promise<void>;
}

const DEFAULT_ATTEMPTS = 5;
const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_RETRY_DELAY_MS = 2_000;
const DEFAULT_MAX_DELAY_MS = 15_000;
const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);

type StatusListener = (event: ServerStatusEvent) => void;
const statusListeners = new Set<StatusListener>();
let currentStatus: ServerStatusEvent = { state: "online" };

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

/**
 * Fetch with a time limit and automatic retries for network failures and
 * gateway errors. Non-safe methods such as POST run once.
 */
export async function fetchWithRetry(
  input: RequestInfo | URL,
  options: FetchWithRetryOptions = {},
): Promise<Response> {
  const {
    attempts: requestedAttempts,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    retryDelayMs = DEFAULT_RETRY_DELAY_MS,
    maxDelayMs = DEFAULT_MAX_DELAY_MS,
    reportStatus = true,
    sleep = wait,
    signal: outerSignal,
    ...init
  } = options;
  const safe = isSafeMethod(init.method);
  const attempts = Math.max(
    1,
    requestedAttempts ?? (safe ? DEFAULT_ATTEMPTS : 1),
  );
  const urlText = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

  let lastError: unknown = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    if (outerSignal?.aborted) {
      throw new DOMException("The request was cancelled.", "AbortError");
    }

    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const onOuterAbort = () => controller.abort();
    if (outerSignal) outerSignal.addEventListener("abort", onOuterAbort, { once: true });

    try {
      const response = await fetch(input, { ...init, signal: controller.signal });
      if (outerSignal) outerSignal.removeEventListener("abort", onOuterAbort);
      clearTimeout(timer);

      if (response.ok) {
        if (reportStatus) setServerStatus({ state: "online" });
        return response;
      }

      if (safe && isRetryableStatus(response.status) && attempt < attempts) {
        const delay = retryDelay(attempt, retryDelayMs, maxDelayMs, response.headers.get("retry-after"));
        if (reportStatus) {
          setServerStatus({
            state: "retrying",
            attempt: attempt + 1,
            delayMs: delay,
            detail: `HTTP ${response.status}`,
          });
        }
        // Release the failed body before the next try.
        void response.body?.cancel().catch(() => {});
        await sleep(delay, outerSignal);
        continue;
      }

      if (reportStatus) {
        if (isRetryableStatus(response.status)) {
          setServerStatus({
            state: typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "failed",
            detail: `HTTP ${response.status}`,
          });
        } else {
          // The server answered. A 4xx is a normal response, not a wake error.
          setServerStatus({ state: "online" });
        }
      }
      return response;
    } catch (error) {
      if (outerSignal) outerSignal.removeEventListener("abort", onOuterAbort);
      clearTimeout(timer);

      if (outerSignal?.aborted) {
        throw error;
      }

      lastError = timedOut
        ? new DOMException(`Request timed out after ${timeoutMs} ms`, "TimeoutError")
        : error;
      const retryable = timedOut || isWakeError(error);

      if (!safe || !retryable) {
        if (reportStatus) {
          setServerStatus({
            state: typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "failed",
            detail: lastError instanceof Error ? lastError.message : String(lastError),
          });
        }
        throw lastError;
      }

      if (attempt < attempts) {
        const delay = retryDelay(attempt, retryDelayMs, maxDelayMs);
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
        void urlText;
        continue;
      }

      if (reportStatus) {
        setServerStatus({
          state: typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "failed",
          detail: lastError instanceof Error ? lastError.message : String(lastError),
        });
      }
      throw lastError;
    }
  }

  throw lastError ?? new Error("The request did not complete.");
}
