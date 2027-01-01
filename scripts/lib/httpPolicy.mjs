/**
 * HTTP policy for statistical providers: spacing, exponential backoff,
 * Retry-After handling, per-run circuit breakers and rate-limit accounting.
 *
 * A provider that keeps returning 429 or 5xx is skipped for the rest of the run
 * (the circuit opens), so previously verified statistics are preserved instead
 * of hammering the provider or overwriting data with an empty result.
 */

export const DEFAULT_BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function ensureMetric(metrics, provider, sportId) {
  if (!metrics) return null;
  if (!metrics.providers[provider]) {
    metrics.providers[provider] = {
      provider,
      sportId,
      requests: 0,
      failures: 0,
      rateLimitIncidents: 0,
      recordsAdded: 0,
      recordsUpdated: 0,
      conflicts: 0,
      lastAttemptAt: new Date().toISOString(),
      lastSuccessAt: null,
      lastFailureAt: null,
      lastError: null,
      ok: true,
    };
  }
  metrics.providers[provider].sportId = sportId || metrics.providers[provider].sportId;
  return metrics.providers[provider];
}

/** Create a policy shared by all requests in one refresh run. */
export function createHttpPolicy(options = {}) {
  const {
    fetchImpl = globalThis.fetch,
    sleep = defaultSleep,
    retryBaseMs = 300,
    retryMaxMs = 4000,
    maxAttempts = 3,
    circuitThreshold = 5,
    providerGapsMs = {},
    random = Math.random,
  } = options;
  const providerState = new Map();

  function stateFor(provider) {
    if (!providerState.has(provider)) {
      providerState.set(provider, {
        consecutiveFailures: 0,
        circuitOpen: false,
        lastRequestAt: 0,
        gapMs: providerGapsMs[provider] ?? 80,
      });
    }
    return providerState.get(provider);
  }

  function retryDelayMs(attempt, retryAfter) {
    const header = retryAfter;
    if (header) {
      const seconds = Number(header);
      if (Number.isFinite(seconds) && seconds >= 0) {
        return Math.min(retryMaxMs, Math.max(0, seconds * 1000));
      }
      const date = Date.parse(header);
      if (Number.isFinite(date)) return Math.min(retryMaxMs, Math.max(0, date - Date.now()));
    }
    const base = Math.min(retryMaxMs, retryBaseMs * 2 ** attempt);
    return Math.round(base * (0.8 + random() * 0.4));
  }

  /**
   * Request a URL. Returns { ok, status, data, error, rateLimited, skipped }.
   * `parse` is "text" (default), "json" or "buffer".
   */
  async function request(url, opts = {}) {
    const {
      provider = "sidearm",
      sportId = "",
      headers = {},
      parse = "text",
      attempts = maxAttempts,
      metrics = null,
      allow404 = true,
    } = opts;
    const state = stateFor(provider);
    const metric = ensureMetric(metrics, provider, sportId);
    if (state.circuitOpen) {
      return { ok: false, status: 0, data: null, error: "circuit_open", rateLimited: false, skipped: true };
    }

    let lastError = "request_failed";
    let lastStatus = 0;
    let rateLimited = false;
    let retryAfterHeader = null;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const waitGap = Math.max(0, state.lastRequestAt + state.gapMs - Date.now());
      if (waitGap > 0) await sleep(waitGap);
      state.lastRequestAt = Date.now();
      if (metric) metric.requests += 1;
      try {
        const res = await fetchImpl(url, { headers });
        lastStatus = res.status;
        retryAfterHeader = res.headers?.get?.("retry-after") ?? null;
        const etag = res.headers?.get?.("etag") ?? null;
        const lastModified = res.headers?.get?.("last-modified") ?? null;
        if (res.status === 304) {
          state.consecutiveFailures = 0;
          if (metric) {
            metric.lastAttemptAt = new Date().toISOString();
            metric.lastSuccessAt = metric.lastAttemptAt;
            metric.ok = true;
          }
          return {
            ok: true,
            status: 304,
            data: null,
            error: null,
            rateLimited: false,
            skipped: false,
            notModified: true,
            etag,
            lastModified,
          };
        }
        if (res.ok) {
          let data;
          if (parse === "json") data = await res.json();
          else if (parse === "buffer") data = Buffer.from(await res.arrayBuffer());
          else data = await res.text();
          state.consecutiveFailures = 0;
          if (metric) {
            metric.lastAttemptAt = new Date().toISOString();
            metric.lastSuccessAt = metric.lastAttemptAt;
            metric.ok = true;
          }
          return {
            ok: true,
            status: res.status,
            data,
            error: null,
            rateLimited: false,
            skipped: false,
            notModified: false,
            etag,
            lastModified,
          };
        }
        if (res.status === 404 && allow404) {
          return { ok: false, status: 404, data: null, error: "not_found", rateLimited: false, skipped: false };
        }
        if (res.status === 429) {
          rateLimited = true;
          lastError = "rate_limited";
          state.consecutiveFailures += 1;
          if (metric) {
            metric.rateLimitIncidents += 1;
            metric.lastAttemptAt = new Date().toISOString();
          }
        } else if (res.status >= 500) {
          lastError = `http_${res.status}`;
          state.consecutiveFailures += 1;
        } else {
          lastError = `http_${res.status}`;
          if (metric) {
            metric.failures += 1;
            metric.ok = false;
            metric.lastFailureAt = new Date().toISOString();
            metric.lastError = lastError;
          }
          return { ok: false, status: res.status, data: null, error: lastError, rateLimited: false, skipped: false };
        }
        if (state.consecutiveFailures >= circuitThreshold) state.circuitOpen = true;
      } catch (error) {
        lastError = "network_error";
        state.consecutiveFailures += 1;
        if (state.consecutiveFailures >= circuitThreshold) state.circuitOpen = true;
      }
      if (state.circuitOpen) break;
      if (attempt + 1 < attempts) {
        await sleep(retryDelayMs(attempt, retryAfterHeader));
      }
    }
    if (metric) {
      metric.failures += 1;
      metric.ok = false;
      metric.lastFailureAt = new Date().toISOString();
      metric.lastError = lastError;
    }
    return {
      ok: false,
      status: lastStatus,
      data: null,
      error: lastError,
      rateLimited,
      skipped: false,
    };
  }

  return {
    request,
    getText: (url, opts = {}) => request(url, { ...opts, parse: "text" }).then((r) => (r.ok ? r.data : null)),
    getJson: (url, opts = {}) => request(url, { ...opts, parse: "json" }).then((r) => (r.ok ? r.data : null)),
    getBuffer: (url, opts = {}) => request(url, { ...opts, parse: "buffer" }).then((r) => (r.ok ? r.data : null)),
    isCircuitOpen: (provider) => Boolean(providerState.get(provider)?.circuitOpen),
    resetCircuits: () => {
      for (const state of providerState.values()) {
        state.circuitOpen = false;
        state.consecutiveFailures = 0;
      }
    },
    getState: (provider) => ({ ...(providerState.get(provider) || {}) }),
  };
}

/** Headers used for public HTML/JSON pages. */
export function browserHeaders(kind = "html") {
  if (kind === "json") {
    return { "User-Agent": DEFAULT_BROWSER_UA, Accept: "application/json" };
  }
  return {
    "User-Agent": DEFAULT_BROWSER_UA,
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
  };
}

/**
 * Backoff helper for small tests and callers that do not need a full policy.
 * Returns a function that sleeps according to exponential backoff.
 */
export function createBackoff({ baseMs = 300, maxMs = 4000, sleep = defaultSleep } = {}) {
  let attempt = 0;
  return {
    async wait(extraMs = 0) {
      const delay = Math.min(maxMs, baseMs * 2 ** attempt) + extraMs;
      attempt += 1;
      if (delay > 0) await sleep(delay);
      return delay;
    },
    reset() {
      attempt = 0;
    },
  };
}
