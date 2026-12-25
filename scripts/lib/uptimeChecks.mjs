/**
 * Production uptime checks for scripts/check-production-health.mjs and the
 * GitHub Actions workflow.
 *
 * The checks fail when:
 *   - /api/health does not answer HTTP 200 with ok: true;
 *   - the health response does not report storage.durable: true (the API can be
 *     responsive while the durable SQLite worker is unavailable);
 *   - /api/status does not answer HTTP 200 with ok: true and
 *     storage.durable: true;
 *   - /api/status lists any feed with status "down".
 *
 * Network failures, timeouts and invalid JSON are failures too. Every request
 * is retried a few times so a short provider hiccup does not page anyone.
 */

const DEFAULT_ATTEMPTS = 3;
const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_RETRY_DELAY_MS = 10_000;

function reason(code, message) {
  return { code, message };
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

const INVALID_JSON = "response body is not valid JSON";

function pushRequestError(reasons, error) {
  reasons.push(reason(error === INVALID_JSON ? "invalid_body" : "request_failed", error));
}

/** Check one /api/health response: HTTP 200, ok true, durable storage true. */
export function evaluateHealthResponse({ status, body, error } = {}) {
  const reasons = [];
  if (error) pushRequestError(reasons, error);
  if (status !== 200) reasons.push(reason("http_status", `expected HTTP 200, got ${status || "no response"}`));
  if (!error && status === 200) {
    if (!isObject(body)) {
      reasons.push(reason("invalid_body", "health response body is not a JSON object"));
    } else {
      if (body.ok !== true) reasons.push(reason("not_ok", "health response ok is not true"));
      if (!isObject(body.storage)) {
        reasons.push(reason("missing_storage", "health response does not report storage.durable"));
      } else if (body.storage.durable !== true) {
        reasons.push(
          reason(
            "storage_unavailable",
            `durable database storage is unavailable (storage.durable=${JSON.stringify(body.storage.durable)})`,
          ),
        );
      }
    }
  }
  return { ok: reasons.length === 0, reasons };
}

/** Check one /api/status response: HTTP 200, ok true, durable storage true, no down feeds. */
export function evaluateStatusResponse({ status, body, error } = {}) {
  const reasons = [];
  let feeds = null;
  if (error) pushRequestError(reasons, error);
  if (status !== 200) reasons.push(reason("http_status", `expected HTTP 200, got ${status || "no response"}`));
  if (!error && status === 200) {
    if (!isObject(body)) {
      reasons.push(reason("invalid_body", "status response body is not a JSON object"));
    } else {
      if (body.ok !== true) reasons.push(reason("not_ok", "status response ok is not true"));
      if (!isObject(body.storage)) {
        reasons.push(reason("missing_storage", "status response does not report storage.durable"));
      } else if (body.storage.durable !== true) {
        reasons.push(
          reason(
            "storage_unavailable",
            `durable database storage is unavailable (storage.durable=${JSON.stringify(body.storage.durable)})`,
          ),
        );
      }
      if (!Array.isArray(body.feeds)) {
        reasons.push(reason("invalid_feeds", "status response feeds is not an array"));
      } else {
        const down = body.feeds.filter((feed) => isObject(feed) && feed.status === "down");
        feeds = {
          total: body.feeds.length,
          ok: body.feeds.filter((feed) => isObject(feed) && feed.status === "ok").length,
          degraded: body.feeds.filter((feed) => isObject(feed) && feed.status === "degraded").length,
          down: down.length,
          downFeeds: down.map((feed) => ({
            id: feed.id ?? feed.label ?? "feed",
            label: feed.label ?? feed.id ?? "feed",
            lastSuccessAt: feed.lastSuccessAt ?? null,
          })),
        };
        if (down.length > 0) {
          reasons.push(
            reason(
              "feeds_down",
              `${down.length} feed(s) are down: ${feeds.downFeeds.map((feed) => feed.label).join(", ")}`,
            ),
          );
        }
      }
    }
  }
  return { ok: reasons.length === 0, reasons, feeds };
}

async function fetchJson(url, fetchImpl, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      method: "GET",
      signal: controller.signal,
      headers: { accept: "application/json" },
    });
    const text = await response.text();
    if (response.status !== 200) return { status: response.status };
    try {
      return { status: response.status, body: JSON.parse(text) };
    } catch {
      return {
        status: response.status,
        error: INVALID_JSON,
      };
    }
  } catch (error) {
    const name = error?.name || "";
    if (name === "AbortError" || name === "TimeoutError") {
      return { status: 0, error: `request timed out after ${timeoutMs}ms` };
    }
    return { status: 0, error: error?.message ? String(error.message) : String(error) };
  } finally {
    clearTimeout(timer);
  }
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function checkWithRetry(url, evaluate, { fetchImpl, attempts, timeoutMs, retryDelayMs, sleep }) {
  let last = { response: { status: 0 }, evaluation: evaluate({ status: 0, error: "not attempted" }) };
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const response = await fetchJson(url, fetchImpl, timeoutMs);
    const evaluation = evaluate(response);
    last = { response, evaluation };
    if (evaluation.ok) {
      return { ...evaluation, status: response.status, attempts: attempt };
    }
    if (attempt < attempts) await sleep(retryDelayMs);
  }
  return { ...last.evaluation, status: last.response.status, attempts };
}

function normalizeBaseUrl(baseUrl, requireHttps) {
  let parsed;
  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new Error(`Invalid base URL: ${baseUrl}`);
  }
  if (parsed.protocol !== "https:" && !(requireHttps === false && parsed.protocol === "http:")) {
    throw new Error("PRODUCTION_API_URL must start with https://");
  }
  return baseUrl.replace(/\/+$/, "");
}

/**
 * Run the health and status checks. A failure result names every reason and
 * still returns the status details when the health endpoint stayed responsive.
 */
export async function runUptimeCheck({
  baseUrl,
  fetchImpl = fetch,
  attempts = DEFAULT_ATTEMPTS,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  retryDelayMs = DEFAULT_RETRY_DELAY_MS,
  sleep = defaultSleep,
  requireHttps = true,
} = {}) {
  const url = normalizeBaseUrl(String(baseUrl ?? "").trim(), requireHttps);
  const totalAttempts = Math.max(1, Number.isFinite(attempts) ? Math.floor(attempts) : DEFAULT_ATTEMPTS);

  const health = await checkWithRetry(
    `${url}/api/health`,
    evaluateHealthResponse,
    { fetchImpl, attempts: totalAttempts, timeoutMs, retryDelayMs, sleep },
  );

  // Read the status endpoint even when health fails: it shows whether the
  // storage flag or feeds are the cause while the API still answers.
  const status = await checkWithRetry(
    `${url}/api/status`,
    evaluateStatusResponse,
    { fetchImpl, attempts: totalAttempts, timeoutMs, retryDelayMs, sleep },
  );

  const reasons = [
    ...health.reasons.map((item) => ({ endpoint: "/api/health", ...item })),
    ...status.reasons.map((item) => ({ endpoint: "/api/status", ...item })),
  ];

  return {
    ok: reasons.length === 0,
    baseUrl: url,
    health: { ok: health.ok, status: health.status, attempts: health.attempts, reasons: health.reasons },
    status: {
      ok: status.ok,
      status: status.status,
      attempts: status.attempts,
      reasons: status.reasons,
      feeds: status.feeds,
    },
    reasons,
  };
}

/** Plain-text log lines for the CLI and workflow output. */
export function formatUptimeResult(result) {
  const lines = [];
  const health = result.health;
  lines.push(
    `/api/health: HTTP ${health.status || "none"} after ${health.attempts} attempt(s), ${health.ok ? "OK" : "FAILED"}`,
  );
  for (const item of health.reasons) lines.push(`  - ${item.message}`);
  const status = result.status;
  lines.push(
    `/api/status: HTTP ${status.status || "none"} after ${status.attempts} attempt(s), ${status.ok ? "OK" : "FAILED"}`,
  );
  if (status.feeds) {
    lines.push(
      `  feeds: ${status.feeds.total} total, ${status.feeds.ok} ok, ${status.feeds.degraded} degraded, ${status.feeds.down} down`,
    );
    for (const feed of status.feeds.downFeeds) {
      lines.push(`  DOWN: ${feed.label} (last success: ${feed.lastSuccessAt || "never"})`);
    }
  }
  for (const item of status.reasons) {
    if (item.code !== "feeds_down") lines.push(`  - ${item.message}`);
  }
  if (result.ok) {
    lines.push(`Healthy: durable database storage is available and no feeds are down (${result.baseUrl}).`);
  } else {
    lines.push(`Production health check failed for ${result.baseUrl}:`);
    for (const item of result.reasons) lines.push(`  - ${item.endpoint}: ${item.message}`);
  }
  return lines.join("\n");
}
