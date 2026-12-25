/**
 * Verification for the production uptime checks and alert rules.
 *
 * Covers simulated database failures (health 200 with storage.durable false),
 * missing storage flags, down feeds, provider HTTP errors, invalid JSON,
 * timeouts and real local mock HTTP servers. Also checks that the CLI skips
 * cleanly when PRODUCTION_API_URL is unset.
 */

import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  evaluateHealthResponse,
  evaluateStatusResponse,
  formatUptimeResult,
  runUptimeCheck,
} from "./lib/uptimeChecks.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(scriptDir, "..");
const cli = path.join(scriptDir, "check-production-health.mjs");

const healthyHealth = { ok: true, uptime: 12, version: "1.0.0", storage: { durable: true } };
const healthyStatus = {
  ok: true,
  storage: { durable: true },
  feeds: [
    { id: "mac-calendar", status: "ok" },
    { id: "news", status: "degraded" },
  ],
};

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function fakeFetch(handler) {
  const calls = [];
  const impl = async (url, options) => {
    calls.push(String(url));
    return handler(String(url), options, calls.length);
  };
  impl.calls = calls;
  return impl;
}

// --- Response evaluation ----------------------------------------------------
assert.equal(evaluateHealthResponse({ status: 200, body: healthyHealth }).ok, true);
{
  const result = evaluateHealthResponse({
    status: 200,
    body: { ...healthyHealth, storage: { durable: false } },
  });
  assert.equal(result.ok, false, "health 200 with storage.durable false must fail");
  assert.ok(result.reasons.some((item) => item.code === "storage_unavailable"));
}
{
  const result = evaluateHealthResponse({ status: 200, body: { ok: true, uptime: 1 } });
  assert.equal(result.ok, false, "health without storage flag must fail");
  assert.ok(result.reasons.some((item) => item.code === "missing_storage"));
}
assert.equal(evaluateHealthResponse({ status: 503, body: { ok: false } }).ok, false);
assert.equal(evaluateHealthResponse({ status: 200, body: null }).ok, false);
assert.equal(evaluateHealthResponse({ status: 0, error: "request timed out after 15ms" }).ok, false);

assert.equal(evaluateStatusResponse({ status: 200, body: healthyStatus }).ok, true);
{
  const result = evaluateStatusResponse({ status: 200, body: { ...healthyStatus, storage: { durable: false } } });
  assert.equal(result.ok, false, "status with durable storage false must fail");
  assert.ok(result.reasons.some((item) => item.code === "storage_unavailable"));
}
{
  const result = evaluateStatusResponse({
    status: 200,
    body: {
      ...healthyStatus,
      feeds: [
        { id: "mac-calendar", status: "ok" },
        { id: "highlights", label: "MAC highlights", status: "down", lastSuccessAt: null },
      ],
    },
  });
  assert.equal(result.ok, false, "a down feed must fail");
  assert.ok(result.reasons.some((item) => item.code === "feeds_down"));
  assert.equal(result.feeds.down, 1);
  assert.equal(result.feeds.downFeeds[0].label, "MAC highlights");
}
{
  const result = evaluateStatusResponse({ status: 200, body: { ok: true, storage: { durable: true } } });
  assert.equal(result.ok, false, "status without feeds array must fail");
  assert.ok(result.reasons.some((item) => item.code === "invalid_feeds"));
}
assert.equal(evaluateStatusResponse({ status: 200, body: { ok: false, storage: { durable: true }, feeds: [] } }).ok, false);

// --- runUptimeCheck with simulated provider responses ----------------------
const noSleep = async () => {};
const base = "https://status.example.test";

{
  const fetchImpl = fakeFetch((url) =>
    url.endsWith("/api/health") ? jsonResponse(healthyHealth) : jsonResponse(healthyStatus),
  );
  const result = await runUptimeCheck({ baseUrl: base, fetchImpl, retryDelayMs: 0, sleep: noSleep });
  assert.equal(result.ok, true);
  assert.equal(result.health.attempts, 1);
  assert.equal(result.status.attempts, 1);
  assert.equal(result.status.feeds.degraded, 1);
  assert.deepEqual(fetchImpl.calls, [`${base}/api/health`, `${base}/api/status`]);
}

{
  const fetchImpl = fakeFetch((url) =>
    url.endsWith("/api/health")
      ? jsonResponse({ ...healthyHealth, storage: { durable: false } })
      : jsonResponse(healthyStatus),
  );
  const result = await runUptimeCheck({ baseUrl: base, fetchImpl, attempts: 2, retryDelayMs: 0, sleep: noSleep });
  assert.equal(result.ok, false, "DB unavailable must fail even though /api/health answers 200");
  assert.ok(result.reasons.some((item) => item.endpoint === "/api/health" && item.code === "storage_unavailable"));
  assert.equal(result.health.attempts, 2, "health failure is retried");
  assert.equal(result.health.status, 200);
  assert.equal(result.status.ok, true, "status endpoint is still read for diagnosis");
}

{
  const fetchImpl = fakeFetch((url) =>
    url.endsWith("/api/health")
      ? jsonResponse(healthyHealth)
      : jsonResponse({ ...healthyStatus, storage: { durable: false } }),
  );
  const result = await runUptimeCheck({ baseUrl: base, fetchImpl, attempts: 1, retryDelayMs: 0, sleep: noSleep });
  assert.equal(result.ok, false);
  assert.ok(result.reasons.some((item) => item.endpoint === "/api/status" && item.code === "storage_unavailable"));
}

{
  const fetchImpl = fakeFetch((url) =>
    url.endsWith("/api/health")
      ? jsonResponse(healthyHealth)
      : jsonResponse({
          ...healthyStatus,
          feeds: [{ id: "highlights", label: "MAC highlights", status: "down", lastSuccessAt: null }],
        }),
  );
  const result = await runUptimeCheck({ baseUrl: base, fetchImpl, attempts: 1, retryDelayMs: 0, sleep: noSleep });
  assert.equal(result.ok, false);
  assert.ok(result.reasons.some((item) => item.endpoint === "/api/status" && item.code === "feeds_down"));
}

{
  // Temporary provider failure: 503 twice, then healthy. Retries recover.
  let healthCalls = 0;
  const fetchImpl = fakeFetch((url) => {
    if (url.endsWith("/api/health")) {
      healthCalls += 1;
      if (healthCalls < 3) return jsonResponse({ ok: false }, 503);
      return jsonResponse(healthyHealth);
    }
    return jsonResponse(healthyStatus);
  });
  const result = await runUptimeCheck({ baseUrl: base, fetchImpl, attempts: 3, retryDelayMs: 0, sleep: noSleep });
  assert.equal(result.ok, true, "temporary 503 on health must recover on retry");
  assert.equal(result.health.attempts, 3);
  assert.equal(healthCalls, 3);
}

{
  // Provider stays down: health never recovers.
  const fetchImpl = fakeFetch((url) =>
    url.endsWith("/api/health") ? jsonResponse({ error: "down" }, 502) : jsonResponse(healthyStatus),
  );
  const result = await runUptimeCheck({ baseUrl: base, fetchImpl, attempts: 2, retryDelayMs: 0, sleep: noSleep });
  assert.equal(result.ok, false);
  assert.ok(result.reasons.some((item) => item.endpoint === "/api/health" && item.code === "http_status"));
  assert.equal(result.health.status, 502);
}

{
  // Network error / timeout shape from fetch.
  const timeoutError = Object.assign(new Error("The operation was aborted"), { name: "AbortError" });
  const fetchImpl = fakeFetch((url) => {
    if (url.endsWith("/api/health")) throw timeoutError;
    return jsonResponse(healthyStatus);
  });
  const result = await runUptimeCheck({ baseUrl: base, fetchImpl, attempts: 2, retryDelayMs: 0, sleep: noSleep });
  assert.equal(result.ok, false);
  assert.ok(result.reasons.some((item) => item.endpoint === "/api/health" && item.code === "request_failed"));
  assert.match(result.reasons.find((item) => item.code === "request_failed").message, /timed out/);
}

{
  // Invalid JSON from a proxy error page is a failure, not a pass.
  const fetchImpl = async (url) =>
    new Response(url.endsWith("/api/health") ? "<html>ok</html>" : JSON.stringify(healthyStatus), {
      status: 200,
      headers: { "Content-Type": "text/html" },
    });
  const result = await runUptimeCheck({ baseUrl: base, fetchImpl, attempts: 1, retryDelayMs: 0, sleep: noSleep });
  assert.equal(result.ok, false);
  assert.ok(result.reasons.some((item) => item.endpoint === "/api/health" && item.code === "invalid_body"));
}

{
  // A plain http URL is rejected unless explicitly allowed for local tests.
  await assert.rejects(
    () => runUptimeCheck({ baseUrl: "http://status.example.test", fetchImpl: fakeFetch(() => jsonResponse(healthyHealth)) }),
    /https/,
  );
}

// --- Real local mock servers: healthy, 503, and a slow provider timeout -----
async function withServer(handler, run) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  try {
    return await run({ url: `http://127.0.0.1:${port}` });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

await withServer(
  (req, res) => {
    const body = req.url === "/api/health" ? healthyHealth : healthyStatus;
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  },
  async ({ url }) => {
    const result = await runUptimeCheck({ baseUrl: url, attempts: 1, requireHttps: false, timeoutMs: 1000 });
    assert.equal(result.ok, true, "real mock server healthy path passes");
  },
);

await withServer(
  (req, res) => {
    if (req.url === "/api/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(healthyHealth));
      return;
    }
    res.writeHead(503, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "provider unavailable" }));
  },
  async ({ url }) => {
    const result = await runUptimeCheck({
      baseUrl: url,
      attempts: 2,
      retryDelayMs: 0,
      requireHttps: false,
      timeoutMs: 1000,
    });
    assert.equal(result.ok, false, "provider 503 on /api/status fails the check");
    assert.ok(result.reasons.some((item) => item.endpoint === "/api/status" && item.code === "http_status"));
    assert.equal(result.status.status, 503);
    assert.equal(result.status.attempts, 2);
  },
);

await withServer(
  (req, res) => {
    if (req.url === "/api/health") {
      // Hold the connection open past the check timeout, then clean up so the
      // mock server can close even if the client socket is still open.
      const timer = setTimeout(() => {
        try {
          res.destroy();
        } catch {
          // The client already closed the socket.
        }
      }, 1000);
      res.on("close", () => clearTimeout(timer));
      return;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(healthyStatus));
  },
  async ({ url }) => {
    const result = await runUptimeCheck({
      baseUrl: url,
      attempts: 1,
      requireHttps: false,
      timeoutMs: 150,
    });
    assert.equal(result.ok, false, "a slow provider beyond the timeout fails the check");
    assert.ok(result.reasons.some((item) => item.endpoint === "/api/health" && item.code === "request_failed"));
    assert.match(result.reasons.find((item) => item.code === "request_failed").message, /timed out/);
  },
);

// --- CLI behavior -----------------------------------------------------------
{
  const env = { ...process.env };
  delete env.PRODUCTION_API_URL;
  const output = execFileSync(process.execPath, [cli], { cwd: root, env, encoding: "utf8" });
  assert.match(output, /Skipping the uptime check/);
}

{
  const env = { ...process.env, PRODUCTION_API_URL: "http://insecure.example.test" };
  const result = spawnSync(process.execPath, [cli], { cwd: root, env, encoding: "utf8" });
  assert.notEqual(result.status, 0, "CLI rejects a non-HTTPS URL");
  assert.match(`${result.stdout}${result.stderr}`, /https/);
}

{
  // Formatter output for storage.durable false names the database storage failure.
  const originalFetch = globalThis.fetch;
  await withServer(
    (req, res) => {
      const body =
        req.url === "/api/health"
          ? { ...healthyHealth, storage: { durable: false } }
          : { ...healthyStatus, storage: { durable: false } };
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    },
    async ({ url }) => {
      const fetchImpl = fakeFetch((target, options) =>
        originalFetch(target.replace(/^https:\/\/status\.example\.test/, url), options),
      );
      const result = await runUptimeCheck({
        baseUrl: base,
        fetchImpl,
        attempts: 1,
        retryDelayMs: 0,
        sleep: noSleep,
      });
      assert.equal(result.ok, false);
      const text = formatUptimeResult(result);
      assert.match(text, /storage\.durable=false|storage is unavailable/);
      assert.match(text, /durable database storage is unavailable/);
    },
  );
}

console.log("ok - uptime checks fail on unavailable durable storage, down feeds, provider errors and timeouts");
