#!/usr/bin/env node
/**
 * Stress test harness for the production server.
 *
 * It builds `dist/index.js` and runs it with an isolated SQLite database, then
 * measures these limits:
 *   1. Per-IP rate limits and the JSON body limit.
 *   2. HTTP capacity under increasing concurrency (health checks, rosters,
 *      SQLite-backed status reads).
 *   3. SQLite write throughput and a real cross-process write lock.
 *   4. WebSocket connection and attempt limits, message floods, malformed
 *      messages, subscribe limits, large payloads, and idle cleanup.
 *   5. Provider outages (fast 502 failures and hanging connections) through a
 *      local outbound proxy, including stale data and backoff behavior.
 *
 * The main server lowers the WebSocket heartbeat and idle limits so idle
 * cleanup is visible inside the run: heartbeat 1000 ms, idle timeout 4000 ms.
 * Production defaults are 30 s and 5 minutes.
 *
 * Nothing is sent to a real provider by the outage servers: their outbound
 * traffic goes to a local proxy that returns 502 or holds the connection.
 *
 * Usage:
 *   npm run stress
 *   npm run stress -- --skip-build
 *   npm run stress -- --out=/tmp/maction-stress.json
 *   STRESS_WS_IDLE_MS=65000 npm run stress
 *
 * The script only uses Node 24 built-ins and the `ws` package already in the
 * app's dependencies.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import http from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { performance } from "node:perf_hooks";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { WebSocket } from "ws";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ADMIN_KEY = "stress-admin-key";
const SERVER_ENTRY = path.join(ROOT, "dist", "index.js");

const args = process.argv.slice(2);
const SKIP_BUILD = args.includes("--skip-build");
const OUT_PATH = args.find((arg) => arg.startsWith("--out="))?.slice("--out=".length) || "";
const WS_IDLE_MS = Math.max(1000, Number(process.env.STRESS_WS_IDLE_MS || 65000));
const WS_CLIENT_COUNT = Math.max(10, Number(process.env.STRESS_WS_CLIENTS || 1000));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const round = (value, digits = 2) => {
  if (!Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

function percentile(sorted, p) {
  if (sorted.length === 0) return null;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index];
}

function summarizeLatencies(values) {
  const sorted = values.filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  if (sorted.length === 0) return { p50Ms: null, p95Ms: null, p99Ms: null, maxMs: null };
  return {
    p50Ms: round(percentile(sorted, 50)),
    p95Ms: round(percentile(sorted, 95)),
    p99Ms: round(percentile(sorted, 99)),
    maxMs: round(sorted[sorted.length - 1]),
  };
}

function countBy(items) {
  const counts = {};
  for (const item of items) {
    const key = String(item);
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

function readRssMb(pid) {
  try {
    const status = fs.readFileSync(`/proc/${pid}/status`, "utf8");
    const match = /^VmRSS:\s+(\d+)\s+kB$/m.exec(status);
    return match ? round(Number(match[1]) / 1024, 1) : null;
  } catch {
    return null;
  }
}

function readFileSize(filePath) {
  try {
    return fs.statSync(filePath).size;
  } catch {
    return null;
  }
}

function readTail(filePath, maxLines = 40) {
  try {
    const lines = fs.readFileSync(filePath, "utf8").trimEnd().split("\n");
    return lines.slice(-maxLines);
  } catch {
    return [];
  }
}

function makeIpGenerator(prefix) {
  let next = 0;
  return () => {
    const value = next++;
    return `${prefix}.${Math.floor(value / 250) % 250}.${(value % 250) + 1}`;
  };
}

function makeRunTag() {
  return Date.now().toString(36);
}

function addProxyEnv(env, proxyPort) {
  for (const key of [
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "ALL_PROXY",
    "NO_PROXY",
    "http_proxy",
    "https_proxy",
    "all_proxy",
    "no_proxy",
    "NODE_USE_ENV_PROXY",
  ]) {
    delete env[key];
  }
  const proxyUrl = `http://127.0.0.1:${proxyPort}`;
  env.HTTP_PROXY = proxyUrl;
  env.HTTPS_PROXY = proxyUrl;
  env.http_proxy = proxyUrl;
  env.https_proxy = proxyUrl;
  env.NO_PROXY = "127.0.0.1,localhost";
  env.no_proxy = "127.0.0.1,localhost";
  env.NODE_USE_ENV_PROXY = "1";
}

function clearProxyEnv(env) {
  for (const key of [
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "ALL_PROXY",
    "NO_PROXY",
    "http_proxy",
    "https_proxy",
    "all_proxy",
    "no_proxy",
    "NODE_USE_ENV_PROXY",
  ]) {
    delete env[key];
  }
}

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function waitChildExit(child, timeoutMs) {
  if (child.exitCode !== null) return true;
  return Promise.race([
    once(child, "exit").then(() => true),
    sleep(timeoutMs).then(() => false),
  ]);
}

function startServer({ label, port, dbPath, logPath, envExtra = {}, useProxyEnv = false }) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  fs.mkdirSync(path.dirname(logPath), { recursive: true });
  const fd = fs.openSync(logPath, "a");
  const env = { ...process.env };
  clearProxyEnv(env);
  Object.assign(env, {
    NODE_ENV: "production",
    HOST: "127.0.0.1",
    PORT: String(port),
    DATA_DB_PATH: dbPath,
    DATA_BACKUP_DIR: path.join(path.dirname(dbPath), "backups"),
    PUSH_STORE_PATH: path.join(path.dirname(dbPath), "push-store.json"),
    IMPORT_API_KEY: ADMIN_KEY,
    ...envExtra,
  });
  if (useProxyEnv) addProxyEnv(env, envExtra.__proxyPort);

  const child = spawn(process.execPath, [SERVER_ENTRY], {
    cwd: ROOT,
    env,
    stdio: ["ignore", fd, fd],
  });
  fs.closeSync(fd);
  let exitInfo = null;
  child.on("exit", (code, signal) => {
    exitInfo = { code, signal, at: Date.now() };
  });

  const base = `http://127.0.0.1:${port}`;
  return {
    label,
    base,
    port,
    dbPath,
    logPath,
    child,
    get exitInfo() {
      return exitInfo;
    },
    async stop() {
      if (child.exitCode === null) {
        child.kill("SIGTERM");
        const clean = await waitChildExit(child, 2500);
        if (!clean && child.exitCode === null) {
          child.kill("SIGKILL");
          await waitChildExit(child, 1500);
        }
      }
    },
  };
}

async function waitForHealth(base, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  let lastError = "no response";
  while (Date.now() < deadline) {
    const result = await requestJson(base, "/api/health", { timeoutMs: 1500 });
    if (result.status === 200 && result.json?.ok === true) return result;
    lastError = result.error || `status ${result.status}`;
    await sleep(120);
  }
  throw new Error(`Server did not answer /api/health in ${timeoutMs}ms: ${lastError}`);
}

async function waitForFeedAttempt(base, feedId, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const result = await requestJson(base, "/api/status", { timeoutMs: 2000 });
    const feed = Array.isArray(result.json?.feeds)
      ? result.json.feeds.find((entry) => entry?.id === feedId)
      : null;
    if (feed?.lastAttemptAt) return feed;
    await sleep(150);
  }
  return null;
}

async function requestJson(base, urlPath, options = {}) {
  const { method = "GET", headers = {}, body, timeoutMs = 25000 } = options;
  const started = performance.now();
  let timedOut = false;
  let status = 0;
  let text = "";
  let json = null;
  let error = null;
  let rateLimit = null;
  const controller = new AbortController();
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    const response = await fetch(`${base}${urlPath}`, {
      method,
      headers: { accept: "application/json", ...headers },
      body,
      signal: controller.signal,
    });
    status = response.status;
    const limit = response.headers.get("ratelimit-limit");
    const remaining = response.headers.get("ratelimit-remaining");
    const retryAfter = response.headers.get("retry-after");
    if (limit !== null || remaining !== null || retryAfter !== null) {
      rateLimit = {
        limit,
        remaining,
        retryAfter,
      };
    }
    text = await response.text();
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        // The body is text, XML or HTML.
      }
    }
  } catch (caught) {
    if (timedOut) {
      error = `timeout after ${timeoutMs}ms`;
    } else {
      const cause = caught?.cause?.code ? `${caught.cause.code}: ` : "";
      error = `${cause}${caught?.message || String(caught)}`;
    }
  } finally {
    clearTimeout(timer);
  }
  return {
    status,
    ms: round(performance.now() - started),
    bytes: Buffer.byteLength(text),
    timedOut,
    error,
    json,
    rateLimit,
    snippet: error || json ? "" : text.slice(0, 240).replace(/\s+/g, " "),
  };
}

/** Lightweight GET/POST load call. Reads and drops the body. */
async function loadRequest(base, urlPath, { method = "GET", headers = {}, body, timeoutMs = 15000 } = {}) {
  const started = performance.now();
  let timedOut = false;
  let status = 0;
  let bytes = 0;
  let error = null;
  const controller = new AbortController();
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    const response = await fetch(`${base}${urlPath}`, {
      method,
      headers: { accept: "application/json", ...headers },
      body,
      signal: controller.signal,
    });
    status = response.status;
    const buffer = await response.arrayBuffer();
    bytes = buffer.byteLength;
  } catch (caught) {
    if (timedOut) error = `timeout after ${timeoutMs}ms`;
    else error = caught?.cause?.code || caught?.message || String(caught);
  } finally {
    clearTimeout(timer);
  }
  return { status, ms: performance.now() - started, bytes, error, timedOut };
}

function summarizeLoad({ latencies, statusCounts, errorCounts, elapsedMs, bytes }) {
  const count = latencies.length;
  return {
    requests: count,
    elapsedMs: round(elapsedMs),
    requestsPerSecond: elapsedMs > 0 ? round(count / (elapsedMs / 1000), 1) : null,
    latencyMs: summarizeLatencies(latencies),
    statusCounts,
    errors: errorCounts,
    averageResponseBytes: count > 0 ? Math.round(bytes / count) : null,
  };
}

async function runRequests({
  base,
  count,
  concurrency,
  pathFor,
  headersFor,
  method = "GET",
  bodyFor,
  timeoutMs = 15000,
}) {
  const latencies = [];
  const statuses = [];
  const errors = [];
  let bytes = 0;
  let next = 0;
  const started = performance.now();
  const worker = async () => {
    while (true) {
      const index = next++;
      if (index >= count) return;
      const result = await loadRequest(base, pathFor(index), {
        method,
        headers: headersFor ? headersFor(index) : {},
        body: bodyFor ? bodyFor(index) : undefined,
        timeoutMs,
      });
      latencies.push(result.ms);
      statuses.push(result.error ? (result.timedOut ? "timeout" : "network-error") : result.status);
      if (result.error) errors.push(result.error);
      bytes += result.bytes;
    }
  };
  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(concurrency, count)) }, () => worker()),
  );
  return summarizeLoad({
    latencies,
    statusCounts: countBy(statuses),
    errorCounts: countBy(errors),
    elapsedMs: performance.now() - started,
    bytes,
  });
}

async function runDuration({ base, path: urlPath, concurrency, durationMs, timeoutMs = 15000 }) {
  const latencies = [];
  const statuses = [];
  const errors = [];
  let bytes = 0;
  let total = 0;
  const started = performance.now();
  const stopAt = started + durationMs;
  const worker = async () => {
    while (performance.now() < stopAt) {
      total += 1;
      const result = await loadRequest(base, urlPath, { timeoutMs });
      latencies.push(result.ms);
      statuses.push(result.error ? (result.timedOut ? "timeout" : "network-error") : result.status);
      if (result.error) errors.push(result.error);
      bytes += result.bytes;
    }
  };
  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return summarizeLoad({
    latencies,
    statusCounts: countBy(statuses),
    errorCounts: countBy(errors),
    elapsedMs: performance.now() - started,
    bytes,
  });
}

async function runJsonBurst({ base, count, concurrency, pathFor, headersFor, timeoutMs = 30000 }) {
  const rows = [];
  let next = 0;
  const started = performance.now();
  const worker = async () => {
    while (true) {
      const index = next++;
      if (index >= count) return;
      const result = await requestJson(base, pathFor(index), {
        headers: headersFor ? headersFor(index) : {},
        timeoutMs,
      });
      rows.push(result);
    }
  };
  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(concurrency, count)) }, () => worker()),
  );
  const elapsedMs = performance.now() - started;
  const statuses = rows.map((row) =>
    row.timedOut ? "timeout" : row.error ? "network-error" : row.status,
  );
  const errors = rows.filter((row) => row.error).map((row) => row.error);
  const firstJson = rows.find((row) => row.json !== null && row.json !== undefined);
  return {
    ...summarizeLoad({
      latencies: rows.map((row) => row.ms),
      statusCounts: countBy(statuses),
      errorCounts: countBy(errors),
      elapsedMs,
      bytes: rows.reduce((sum, row) => sum + row.bytes, 0),
    }),
    sampleBody: firstJson ? summarizeBody(firstJson.json) : null,
    sampleStatus: firstJson?.status ?? rows[0]?.status ?? 0,
  };
}

function summarizeBody(json) {
  if (json === null || json === undefined) return null;
  if (Array.isArray(json)) return { type: "array", items: json.length };
  if (typeof json !== "object") return { type: typeof json, value: json };
  const out = {};
  for (const key of [
    "success",
    "stale",
    "unavailable",
    "count",
    "updatedAt",
    "lastSuccessAt",
    "season",
    "seasonStart",
    "schoolId",
    "sportId",
  ]) {
    if (key in json) out[key] = json[key];
  }
  for (const key of ["message", "error"]) {
    if (typeof json[key] === "string") out[key] = json[key].slice(0, 200);
  }
  if (Array.isArray(json.games)) out.games = json.games.length;
  if (Array.isArray(json.data)) out.dataCount = json.data.length;
  else if (json.data && typeof json.data === "object") out.dataSports = Object.keys(json.data).length;
  if (Array.isArray(json.videos)) out.videos = json.videos.length;
  if (Array.isArray(json.posts)) out.posts = json.posts.length;
  if (Array.isArray(json.sources)) out.sources = json.sources.length;
  if (Array.isArray(json.news)) out.news = json.news.length;
  if (Array.isArray(json.unavailableSources)) out.unavailableSources = json.unavailableSources.length;
  if (Array.isArray(json.sourceStatus)) {
    out.sourceStatus = json.sourceStatus.map((entry) => ({
      id: entry?.id,
      state: entry?.state,
      lastSuccessAt: entry?.lastSuccessAt ?? null,
    }));
  }
  if (Array.isArray(json.feeds)) {
    out.feeds = json.feeds.map((feed) => ({
      sportId: feed?.sportId,
      source: feed?.source,
      status: feed?.status,
      lastSuccessAt: feed?.lastSuccessAt ?? null,
    }));
  }
  if (Array.isArray(json.staleSports)) out.staleSports = json.staleSports.length;
  if (Array.isArray(json.unavailableSports)) out.unavailableSports = json.unavailableSports.length;
  return out;
}

function summarizeStatusFeeds(statusJson) {
  if (!statusJson || typeof statusJson !== "object") return null;
  return {
    ok: statusJson.ok,
    broken: statusJson.broken,
    storage: statusJson.storage,
    errorCount: statusJson.errorCount,
    feeds: Array.isArray(statusJson.feeds)
      ? statusJson.feeds.map((feed) => ({
          id: feed.id,
          status: feed.status,
          lastAttemptAt: feed.lastAttemptAt,
          lastSuccessAt: feed.lastSuccessAt,
          consecutiveFailures: feed.consecutiveFailures,
        }))
      : [],
  };
}

function startHealthProbe(base, intervalMs = 100) {
  const code = `
const url = process.env.PROBE_URL;
const interval = Number(process.env.PROBE_INTERVAL_MS || 100);
let stop = false;
process.on("SIGTERM", () => { stop = true; });
process.on("SIGINT", () => { stop = true; });
while (!stop) {
  const started = performance.now();
  let status = 0;
  let error = null;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
    status = response.status;
    await response.arrayBuffer();
  } catch (caught) {
    if (caught?.name === "TimeoutError") error = "timeout";
    else error = caught?.cause?.code || caught?.message || String(caught);
  }
  process.stdout.write(JSON.stringify({
    at: Date.now(),
    ms: Math.round((performance.now() - started) * 100) / 100,
    status,
    error,
  }) + "\\n");
  if (stop) break;
  await new Promise((resolve) => setTimeout(resolve, interval));
}
`;
  const child = spawn(process.execPath, ["--input-type=module", "-e", code], {
    env: {
      ...process.env,
      PROBE_URL: `${base}/api/health`,
      PROBE_INTERVAL_MS: String(intervalMs),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const samples = [];
  let buffer = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => {
    buffer += chunk.toString();
    let newline = buffer.indexOf("\n");
    while (newline >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (line) {
        try {
          samples.push(JSON.parse(line));
        } catch {
          // Ignore partial output.
        }
      }
      newline = buffer.indexOf("\n");
    }
  });
  child.stderr.on("data", (chunk) => {
    stderr = `${stderr}${chunk.toString()}`.slice(-1000);
  });
  child.on("error", () => {});
  return {
    samples,
    pid: child.pid,
    async stop(waitMs = 500) {
      if (child.exitCode === null) {
        child.kill("SIGTERM");
        const exited = await waitChildExit(child, waitMs);
        if (!exited && child.exitCode === null) {
          child.kill("SIGKILL");
          await waitChildExit(child, 800);
        }
      }
      return summarizeProbe(samples);
    },
  };
}

function summarizeProbe(samples) {
  const clean = samples.filter((sample) => sample && Number.isFinite(sample.ms));
  const sorted = clean.map((sample) => sample.ms).sort((a, b) => a - b);
  const errors = clean.filter((sample) => sample.error || sample.status !== 200);
  return {
    samples: clean.length,
    latencyMs: {
      p50Ms: round(percentile(sorted, 50)),
      p95Ms: round(percentile(sorted, 95)),
      maxMs: round(sorted[sorted.length - 1] ?? null),
    },
    slowSamplesOver1s: clean.filter((sample) => sample.ms > 1000).length,
    non200: errors.length,
    errors: countBy(errors.map((sample) => sample.error || `status ${sample.status}`)),
  };
}

function createFaultProxy(initialMode = "fail") {
  let mode = initialMode;
  let nextEntryId = 1;
  const entries = [];
  const sockets = new Set();
  const server = http.createServer((req, res) => {
    entries.push({
      id: nextEntryId++,
      at: Date.now(),
      kind: "request",
      method: req.method,
      target: req.url,
    });
    req.on("error", () => {});
    if (mode === "hang") {
      // Hold the connection open. The app's own client timeout must end it.
      return;
    }
    res.writeHead(502, { "content-type": "text/plain" });
    res.end("Fault injection: 502 Bad Gateway");
  });
  server.on("connect", (req, clientSocket) => {
    entries.push({
      id: nextEntryId++,
      at: Date.now(),
      kind: "connect",
      method: "CONNECT",
      target: req.url,
    });
    sockets.add(clientSocket);
    clientSocket.on("error", () => {});
    clientSocket.on("close", () => sockets.delete(clientSocket));
    if (mode === "hang") return;
    clientSocket.end(
      "HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
    );
  });
  let port = 0;
  return {
    get port() {
      return port;
    },
    get mode() {
      return mode;
    },
    setMode(nextMode) {
      mode = nextMode;
    },
    entries,
    totalSince(index = 0) {
      return entries.length - index;
    },
    entriesSince(index = 0) {
      return entries.slice(index);
    },
    async start() {
      await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
      });
      port = server.address().port;
    },
    async close() {
      for (const socket of sockets) socket.destroy();
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

function tallyProxyEntries(entries) {
  const tally = {
    standingsFootball: 0,
    standingsOther: 0,
    espnScores: 0,
    macCalendar: 0,
    schoolSchedule: 0,
    schoolNewsConnect: 0,
    podcast: 0,
    highlights: 0,
    fanBlogs: 0,
    other: 0,
  };
  const otherTargets = [];
  for (const entry of entries) {
    const target = String(entry?.target || "");
    if (/standings\.aspx/i.test(target)) {
      if (/[?&]path=football\b/i.test(target)) tally.standingsFootball += 1;
      else tally.standingsOther += 1;
    } else if (/site\.web\.api\.espn\.com/i.test(target)) {
      tally.espnScores += 1;
    } else if (/calendar\.rss/i.test(target)) {
      tally.macCalendar += 1;
    } else if (/rss\.art19\.com/i.test(target)) {
      tally.podcast += 1;
    } else if (/youtube\.com\/feeds/i.test(target)) {
      tally.highlights += 1;
    } else if (/utrockets\.com\/sports\//i.test(target)) {
      tally.schoolSchedule += 1;
    } else if (entry.kind === "connect" && /utrockets\.com/i.test(target)) {
      tally.schoolNewsConnect += 1;
    } else if (/substack|medium\.com/i.test(target)) {
      tally.fanBlogs += 1;
    } else {
      tally.other += 1;
      if (otherTargets.length < 8) otherTargets.push(`${entry.kind} ${target}`.slice(0, 140));
    }
  }
  return { ...tally, otherTargets };
}

async function testRateLimits(main) {
  const out = {};

  const globalIp = "203.0.113.10";
  const globalStatuses = [];
  let first = null;
  let first429 = null;
  for (let requestNumber = 1; requestNumber <= 310; requestNumber += 1) {
    const result = await requestJson(main.base, "/api/schools/toledo/players?sportId=football", {
      headers: { "x-forwarded-for": globalIp },
      timeoutMs: 10000,
    });
    globalStatuses.push(result.timedOut ? "timeout" : result.error ? "network-error" : result.status);
    if (requestNumber === 1) {
      first = {
        status: result.status,
        bytes: result.bytes,
        rateLimit: result.rateLimit,
      };
    }
    if (!first429 && result.status === 429) {
      first429 = {
        requestNumber,
        retryAfterSeconds: result.rateLimit?.retryAfter ?? null,
        rateLimit: result.rateLimit,
        error: result.json?.error ?? null,
      };
    }
  }
  const sameIpAfterLimit = await requestJson(
    main.base,
    "/api/schools/toledo/players?sportId=football",
    { headers: { "x-forwarded-for": globalIp }, timeoutMs: 10000 },
  );
  const freshIp = await requestJson(main.base, "/api/schools/toledo/players?sportId=football", {
    headers: { "x-forwarded-for": "203.0.113.11" },
    timeoutMs: 10000,
  });
  out.globalApi = {
    limitHeader: first?.rateLimit?.limit ?? null,
    firstStatus: first?.status ?? null,
    firstResponseBytes: first?.bytes ?? null,
    requestsSent: globalStatuses.length,
    statusCounts: countBy(globalStatuses),
    first429,
    sameIpNextStatus: sameIpAfterLimit.status,
    freshIpStatus: freshIp.status,
  };

  // Route limits use one bucket per caller, so all 65 requests use one test IP.
  const statsStatuses = [];
  let statsFirst429 = null;
  for (let requestNumber = 1; requestNumber <= 65; requestNumber += 1) {
    const result = await requestJson(main.base, "/api/espn/game-stats?sportId=football", {
      headers: { "x-forwarded-for": "203.0.113.25" },
      timeoutMs: 5000,
    });
    statsStatuses.push(result.status);
    if (!statsFirst429 && result.status === 429) {
      statsFirst429 = {
        requestNumber,
        retryAfterSeconds: result.rateLimit?.retryAfter ?? null,
        limitHeader: result.rateLimit?.limit ?? null,
      };
    }
  }
  const statsFresh = await requestJson(main.base, "/api/espn/game-stats?sportId=football", {
    headers: { "x-forwarded-for": "203.0.113.26" },
    timeoutMs: 5000,
  });
  out.gameStatsRoute = {
    requestsSent: statsStatuses.length,
    statusCounts: countBy(statsStatuses),
    first429: statsFirst429,
    freshIpStatus: statsFresh.status,
  };

  const securityStatuses = [];
  let securityFirst429 = null;
  let securityFirst = null;
  for (let requestNumber = 1; requestNumber <= 35; requestNumber += 1) {
    const result = await requestJson(main.base, "/api/security/flags", {
      headers: { "x-import-key": ADMIN_KEY, "x-forwarded-for": "203.0.113.30" },
      timeoutMs: 5000,
    });
    securityStatuses.push(result.status);
    if (requestNumber === 1) securityFirst = result.status;
    if (!securityFirst429 && result.status === 429) {
      securityFirst429 = {
        requestNumber,
        retryAfterSeconds: result.rateLimit?.retryAfter ?? null,
        limitHeader: result.rateLimit?.limit ?? null,
      };
    }
  }
  const securityFresh = await requestJson(main.base, "/api/security/flags", {
    headers: { "x-import-key": ADMIN_KEY, "x-forwarded-for": "203.0.113.31" },
    timeoutMs: 5000,
  });
  out.securityRoute = {
    firstStatus: securityFirst,
    requestsSent: securityStatuses.length,
    statusCounts: countBy(securityStatuses),
    first429: securityFirst429,
    freshIpStatus: securityFresh.status,
  };

  return out;
}

async function testHttpCapacity(main) {
  const healthLevels = [];
  const rssBefore = readRssMb(main.child.pid);
  for (const concurrency of [10, 50, 100, 250, 500, 1000]) {
    const result = await runDuration({
      base: main.base,
      path: "/api/health",
      concurrency,
      durationMs: 1500,
      timeoutMs: 12000,
    });
    healthLevels.push({ concurrency, ...result });
  }
  const rssAfterHealth = readRssMb(main.child.pid);

  const rosterIp = makeIpGenerator("10.20");
  const roster = await runRequests({
    base: main.base,
    count: 800,
    concurrency: 50,
    pathFor: () => "/api/schools/toledo/players?sportId=football",
    headersFor: () => ({ "x-forwarded-for": rosterIp() }),
    timeoutMs: 12000,
  });
  const rosterPath = "/api/schools/toledo/players?sportId=football";
  const rosterSample = await requestJson(main.base, rosterPath, {
    headers: { "x-forwarded-for": rosterIp() },
    timeoutMs: 8000,
  });

  const statusIp = makeIpGenerator("10.21");
  const status = await runRequests({
    base: main.base,
    count: 300,
    concurrency: 25,
    pathFor: () => "/api/status",
    headersFor: () => ({ "x-forwarded-for": statusIp() }),
    timeoutMs: 12000,
  });
  const rssAfter = readRssMb(main.child.pid);

  return {
    healthChecks: {
      note: "/api/health is exempt from the /api rate limiter",
      levels: healthLevels,
    },
    roster: {
      path: rosterPath,
      sampleStatus: rosterSample.status,
      sampleResponseBytes: rosterSample.bytes,
      ...roster,
    },
    status: {
      path: "/api/status",
      ...status,
    },
    serverRssMb: {
      before: rssBefore,
      afterHealthRamp: rssAfterHealth,
      afterRosterAndStatus: rssAfter,
    },
  };
}

async function testDatabaseWrites(main, runTag) {
  const count = 400;
  const ip = makeIpGenerator("10.23");
  const detectedAt = new Date().toISOString();
  const firstBad = { value: null };
  const latencies = [];
  const statuses = [];
  const errors = [];
  let next = 0;
  const started = performance.now();
  const worker = async () => {
    while (true) {
      const index = next++;
      if (index >= count) return;
      const body = JSON.stringify({
        deviceId: `stress-w-${runTag}-${index}`,
        platform: "ios",
        appVersion: "stress",
        debugBuild: true,
        findings: [{ check: "debugger", detectedAt }],
      });
      const result = await requestJson(main.base, "/api/security/flags", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": ip(),
        },
        body,
        timeoutMs: 15000,
      });
      latencies.push(result.ms);
      statuses.push(result.timedOut ? "timeout" : result.error ? "network-error" : result.status);
      if (result.error) errors.push(result.error);
      if ([200, 201].includes(result.status) === false && firstBad.value === null) {
        firstBad.value = {
          status: result.status,
          error: result.error,
          body: summarizeBody(result.json) ?? result.snippet,
        };
      }
    }
  };
  await Promise.all(Array.from({ length: 25 }, () => worker()));
  return {
    requests: count,
    concurrency: 25,
    elapsedMs: round(performance.now() - started),
    writesPerSecond: round(count / ((performance.now() - started) / 1000), 1),
    latencyMs: summarizeLatencies(latencies),
    statusCounts: countBy(statuses),
    errors: countBy(errors),
    firstNonSuccess: firstBad.value,
  };
}

async function testDatabaseLock(main, runTag) {
  const out = {};
  const probe = startHealthProbe(main.base, 100);
  await sleep(300);

  const ip = makeIpGenerator("10.24");
  let probeStopped = false;
  const locker = new DatabaseSync(main.dbPath);
  locker.exec("PRAGMA busy_timeout = 5000;");
  let released = false;
  let acquiredAt = 0;
  let releasedAt = 0;
  let timer = null;

  const release = () => {
    if (released) return;
    released = true;
    try {
      locker.exec("COMMIT");
    } catch {
      // The lock may already be gone.
    }
    try {
      locker.close();
    } catch {
      // Already closed.
    }
    releasedAt = performance.now();
  };

  try {
    locker.exec("BEGIN IMMEDIATE");
    acquiredAt = performance.now();
    const holdMs = 15000;
    timer = setTimeout(release, holdMs);

    const detectedAt = new Date().toISOString();
    const lockedBody = JSON.stringify({
      deviceId: `stress-lock-${runTag}`,
      platform: "ios",
      appVersion: "stress",
      debugBuild: true,
      findings: [{ check: "debugger", detectedAt }],
    });
    const lockedAt = performance.now();
    const lockedPostPromise = requestJson(main.base, "/api/security/flags", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": ip(),
      },
      body: lockedBody,
      timeoutMs: 30000,
    });
    await sleep(400);
    const readStarted = performance.now();
    const statusPromise = requestJson(main.base, "/api/status", {
      headers: { "x-forwarded-for": ip() },
      timeoutMs: 30000,
    });

    const [lockedPost, statusDuringLock] = await Promise.all([lockedPostPromise, statusPromise]);
    const postMs = round(performance.now() - lockedAt);
    const readMs = round(performance.now() - readStarted);

    while (!released && performance.now() - acquiredAt < holdMs + 1000) await sleep(25);
    const holdElapsedMs =
      releasedAt > 0 ? round(releasedAt - acquiredAt) : round(performance.now() - acquiredAt);
    await sleep(300);
    const probeSummary = await probe.stop(500);
    probeStopped = true;

    const lockSamples = probe.samples.filter((sample) => sample.at >= Date.now() - (holdElapsedMs + 500));
    const healthAfter = await requestJson(main.base, "/api/health", { timeoutMs: 5000 });
    const recoveryBody = JSON.stringify({
      deviceId: `stress-recover-${runTag}`,
      platform: "ios",
      appVersion: "stress",
      debugBuild: true,
      findings: [{ check: "debugger", detectedAt }],
    });
    const recovery = await requestJson(main.base, "/api/security/flags", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": ip(),
      },
      body: recoveryBody,
      timeoutMs: 15000,
    });

    const logTail = readTail(main.logPath, 200);
    const lockedLines = logTail.filter((line) => /database is locked/i.test(line));

    out.externalWriteLock = {
      holdMsRequested: holdMs,
      actualHoldMs: holdElapsedMs,
      lockedPost: {
        status: lockedPost.status,
        ms: postMs,
        timedOut: lockedPost.timedOut,
        error: lockedPost.error,
        body: summarizeBody(lockedPost.json) ?? lockedPost.snippet,
      },
      statusDuringLock: {
        status: statusDuringLock.status,
        ms: readMs,
        timedOut: statusDuringLock.timedOut,
        error: statusDuringLock.error,
        body: summarizeBody(statusDuringLock.json) ?? statusDuringLock.snippet,
      },
      healthProbe: probeSummary,
      healthProbeDuringLock: summarizeProbe(lockSamples),
      afterRelease: {
        healthStatus: healthAfter.status,
        healthMs: healthAfter.ms,
        recoveryWriteStatus: recovery.status,
        recoveryWriteMs: recovery.ms,
        error: recovery.error,
      },
      serverLogEvidence: {
        databaseLockedLinesInLast200: lockedLines.length,
        lastLine: lockedLines[lockedLines.length - 1]?.slice(0, 240) ?? null,
      },
    };
  } finally {
    if (timer) clearTimeout(timer);
    release();
    if (!probeStopped) await probe.stop(300);
  }
  return out;
}

async function testRequestBodyLimit(main, runTag) {
  const ip = makeIpGenerator("10.22");
  const detectedAt = new Date().toISOString();
  const makeBody = (padBytes) =>
    JSON.stringify({
      deviceId: `stress-body-${runTag}-${padBytes}`,
      platform: "ios",
      appVersion: "stress",
      debugBuild: true,
      findings: [{ check: "debugger", detectedAt }],
      pad: "x".repeat(padBytes),
    });
  const small = await requestJson(main.base, "/api/security/flags", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip() },
    body: makeBody(80 * 1024),
    timeoutMs: 10000,
  });
  const big = await requestJson(main.base, "/api/security/flags", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip() },
    body: makeBody(130 * 1024),
    timeoutMs: 10000,
  });
  const malformed = await requestJson(main.base, "/api/security/flags", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip() },
    body: '{"deviceId": "stress-body-broken"',
    timeoutMs: 10000,
  });
  return {
    declaredLimit: "100kb",
    smallBody: {
      status: small.status,
      bytesSent: Buffer.byteLength(makeBody(80 * 1024)),
      ms: small.ms,
      error: small.error,
    },
    oversizedBody: {
      status: big.status,
      bytesSent: Buffer.byteLength(makeBody(130 * 1024)),
      ms: big.ms,
      body: summarizeBody(big.json) ?? big.snippet,
    },
    malformedJson: {
      status: malformed.status,
      ms: malformed.ms,
      body: summarizeBody(malformed.json) ?? malformed.snippet,
    },
  };
}

async function testWebSocket(main, runTag) {
  const wsUrl = `${main.base.replace(/^http/, "ws")}/ws`;
  const counters = {
    info: 0,
    subscribed: 0,
    unsubscribed: 0,
    pong: 0,
    scoresUpdate: 0,
    other: 0,
    errorCodes: {},
  };
  const clients = [];
  const extraClients = [];
  const out = {
    url: wsUrl,
    counters,
  };

  function openClient(timeoutMs = 8000, ip = null) {
    return new Promise((resolve, reject) => {
      const client = { ws: null, msgCount: 0, closeCode: null, closeReason: "" };
      const ws = new WebSocket(wsUrl, {
        perMessageDeflate: false,
        handshakeTimeout: timeoutMs,
        maxPayload: 256 * 1024 * 1024,
        ...(ip ? { headers: { "x-forwarded-for": ip } } : {}),
      });
      client.ws = ws;
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        ws.terminate();
        reject(new Error("websocket open timeout"));
      }, timeoutMs);
      ws.on("unexpected-response", (_request, response) => {
        client.closeCode = response.statusCode;
        response.resume();
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        const error = new Error(`rejected with HTTP ${response.statusCode}`);
        error.statusCode = response.statusCode;
        reject(error);
      });
      ws.on("message", (raw) => {
        try {
          const data = JSON.parse(raw.toString());
          client.msgCount += 1;
          if (data?.type === "info") {
            counters.info += 1;
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              resolve(client);
            }
          } else if (data?.type === "subscribed") counters.subscribed += 1;
          else if (data?.type === "unsubscribed") counters.unsubscribed += 1;
          else if (data?.type === "PONG") counters.pong += 1;
          else if (data?.type === "scoresUpdate") counters.scoresUpdate += 1;
          else if (data?.type === "error") {
            const code = String(data?.code || "error");
            counters.errorCodes[code] = (counters.errorCodes[code] || 0) + 1;
          } else counters.other += 1;
        } catch {
          counters.other += 1;
        }
      });
      ws.on("error", (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(new Error(error?.message || "websocket error"));
      });
      ws.on("close", (code, reason) => {
        client.closeCode = code;
        client.closeReason = reason?.toString().slice(0, 120) || "";
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(new Error(`websocket closed before welcome (code ${code})`));
      });
    });
  }

  async function createFreshClients(count, ipPrefix, startAt = 0) {
    const list = [];
    let next = startAt;
    await Promise.all(
      Array.from({ length: Math.min(count, 20) }, async () => {
        while (true) {
          const index = next++;
          if (index >= startAt + count) return;
          const octet = ipPrefix.split(".");
          const suffix = `${octet[3]}.${index + 1}`;
          const ip = `${octet[0]}.${octet[1]}.${octet[2]}.${suffix}`;
          try {
            const client = await openClient(8000, ip);
            list.push(client);
            extraClients.push(client);
          } catch {
            // A failed open is counted by the caller when it matters.
          }
        }
      }),
    );
    return list;
  }

  async function closeClients(list) {
    await Promise.all(list.map((client) => closeClient(client)));
  }

  function summarizeClientOutcomes(list, errorCodes, beforeCounts) {
    const errorDelta = {};
    for (const [code, value] of Object.entries(errorCodes)) {
      const delta = value - (beforeCounts[code] || 0);
      if (delta > 0) errorDelta[code] = delta;
    }
    return {
      closeCodes: countBy(list.map((client) => client.closeCode ?? "open")),
      closeReasons: countBy(list.map((client) => client.closeReason || "none")),
      errorCodes: errorDelta,
    };
  }

  async function waitForStormOutcomes(target, countOutcomes, sockets, timeoutMs) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (countOutcomes() >= target) break;
      if (sockets.length > 0 && sockets.every((client) => client.ws.readyState === WebSocket.CLOSED)) {
        break;
      }
      await sleep(20);
    }
    await sleep(200);
    return countOutcomes() >= target;
  }

  function sendProbe(ws, payload, { timeoutMs = 30000, expectPong = true } = {}) {
    return new Promise((resolve) => {
      const started = performance.now();
      let done = false;
      const finish = (result) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        cleanup();
        resolve({ ...result, ms: round(performance.now() - started) });
      };
      const onMessage = (raw) => {
        try {
          const data = JSON.parse(raw.toString());
          if (expectPong && data?.type === "PONG") finish({ outcome: "pong" });
        } catch {
          // Ignore a message that is not JSON.
        }
      };
      const onClose = (code, reason) =>
        finish({ outcome: "close", code, reason: reason?.toString().slice(0, 120) });
      const onError = (error) => finish({ outcome: "error", error: error?.message || String(error) });
      const cleanup = () => {
        ws.off("message", onMessage);
        ws.off("close", onClose);
        ws.off("error", onError);
      };
      const timer = setTimeout(() => finish({ outcome: "timeout" }), timeoutMs);
      ws.on("message", onMessage);
      ws.once("close", onClose);
      ws.once("error", onError);
      try {
        ws.send(payload, (error) => {
          if (error) finish({ outcome: "send-error", error: error.message });
        });
      } catch (error) {
        finish({ outcome: "send-error", error: error?.message || String(error) });
      }
    });
  }

  async function waitForPongs(target, timeoutMs) {
    const deadline = Date.now() + timeoutMs;
    while (counters.pong < target && Date.now() < deadline) await sleep(20);
    return counters.pong >= target;
  }

  async function closeClient(client) {
    const { ws } = client;
    if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
      try {
        ws.close();
      } catch {
        // The socket is already closed.
      }
      await Promise.race([once(ws, "close"), sleep(500)]).catch(() => {});
      if (ws.readyState !== WebSocket.CLOSED) ws.terminate();
    }
  }

  try {
    // --- Connection storm ------------------------------------------------
    const connectBefore = {
      rssMb: readRssMb(main.child.pid),
      logBytes: readFileSize(main.logPath),
      at: Date.now(),
    };
    const connectProbe = startHealthProbe(main.base, 100);
    let next = 0;
    let failed = 0;
    const connectErrors = {};
    const connectStarted = performance.now();
    await Promise.all(
      Array.from({ length: 50 }, async () => {
        while (true) {
          const index = next++;
          if (index >= WS_CLIENT_COUNT) return;
          // Spread clients so each source IP stays below the per-IP cap:
          // 100 clients per IP, 10 IPs for 1000 clients.
          const ip = `10.${60 + Math.floor(index / 100)}.${(index % 100) + 1}.1`;
          try {
            clients.push(await openClient(8000, ip));
          } catch (error) {
            failed += 1;
            const key = error.statusCode ? `HTTP ${error.statusCode}` : error.message;
            connectErrors[key] = (connectErrors[key] || 0) + 1;
          }
        }
      }),
    );
    const connectMs = performance.now() - connectStarted;
    await sleep(150);
    const connectProbeSummary = await connectProbe.stop(400);
    const connectAfter = {
      rssMb: readRssMb(main.child.pid),
      logBytes: readFileSize(main.logPath),
      at: Date.now(),
    };
    out.connections = {
      requested: WS_CLIENT_COUNT,
      connected: clients.length,
      failed,
      errors: connectErrors,
      connectElapsedMs: round(connectMs),
      connectionsPerSecond: round(clients.length / (connectMs / 1000), 1),
      serverRssMb: { before: connectBefore.rssMb, after: connectAfter.rssMb },
      logBytesDelta: (connectAfter.logBytes ?? 0) - (connectBefore.logBytes ?? 0),
      healthProbe: connectProbeSummary,
    };

    // All 1000 initial clients stay idle; storms use fresh sockets so a
    // rate-limited close in one test does not affect the next one.
    const idle = clients;
    const idleStartedAt = Date.now();

    // --- Connection limits ------------------------------------------------
    {
      // Per-IP connection cap: 102 simultaneous attempts from one address.
      const ip = "10.55.10.10";
      const opened = [];
      const failures = [];
      let nextCap = 0;
      await Promise.all(
        Array.from({ length: 20 }, async () => {
          while (true) {
            const index = nextCap++;
            if (index >= 102) return;
            try {
              opened.push(await openClient(8000, ip));
            } catch (error) {
              failures.push(error.statusCode ? `HTTP ${error.statusCode}` : error.message);
            }
          }
        }),
      );
      await sleep(150);
      const stillOpen = opened.filter((client) => client.ws.readyState === WebSocket.OPEN).length;
      await closeClients(opened);

      // Connection-attempt cap: sequential open/close from one address.
      const attemptIp = "10.56.10.10";
      let attemptOpened = 0;
      const attemptFailures = [];
      for (let i = 0; i < 200; i += 1) {
        try {
          const client = await openClient(8000, attemptIp);
          attemptOpened += 1;
          await closeClient(client);
        } catch (error) {
          attemptFailures.push(error.statusCode ? `HTTP ${error.statusCode}` : error.message);
        }
      }
      out.connectionLimits = {
        perIp: {
          requested: 102,
          opened: opened.length,
          stillOpen,
          failures: countBy(failures),
        },
        attemptsPerIp: {
          requested: 200,
          opened: attemptOpened,
          failures: countBy(attemptFailures),
        },
      };
    }

    // --- Small PING flood ------------------------------------------------
    {
      const sockets = await createFreshClients(50, "10.70.0.0");
      const perSocket = sockets.length ? Math.ceil(5000 / sockets.length) : 0;
      const total = sockets.length * perSocket;
      const beforeRss = readRssMb(main.child.pid);
      const beforeLog = readFileSize(main.logPath);
      const probe = startHealthProbe(main.base, 100);
      const pongBefore = counters.pong;
      const errorBefore = { ...counters.errorCodes };
      const started = performance.now();
      let sendErrors = 0;
      for (const client of sockets) {
        for (let i = 0; i < perSocket; i += 1) {
          try {
            client.ws.send('{"type":"PING"}');
          } catch {
            sendErrors += 1;
          }
        }
      }
      await waitForStormOutcomes(
        total,
        () =>
          counters.pong -
          pongBefore +
          ((counters.errorCodes.rate_limited || 0) - (errorBefore.rate_limited || 0)),
        sockets,
        30000,
      );
      const elapsedMs = performance.now() - started;
      const health = await probe.stop(500);
      const acked = counters.pong - pongBefore;
      const outcomes = summarizeClientOutcomes(sockets, counters.errorCodes, errorBefore);
      out.pingFloodSmall = {
        sockets: sockets.length,
        perSocketSent: perSocket,
        messagesSent: total - sendErrors,
        messagesAcknowledged: acked,
        messagesNotAcknowledged: total - sendErrors - acked,
        rateLimitErrors: outcomes.errorCodes.rate_limited || 0,
        sendErrors,
        allAcknowledged: acked >= total - sendErrors,
        ...outcomes,
        elapsedMs: round(elapsedMs),
        messagesPerSecond: elapsedMs > 0 ? round(acked / (elapsedMs / 1000), 1) : null,
        serverRssMb: { before: beforeRss, after: readRssMb(main.child.pid) },
        logBytesDelta: (readFileSize(main.logPath) ?? 0) - (beforeLog ?? 0),
        healthProbe: health,
      };
      await closeClients(sockets);
    }

    // --- Large PING flood ------------------------------------------------
    {
      const sockets = await createFreshClients(100, "10.71.0.0");
      const perSocket = 500;
      const total = sockets.length * perSocket;
      const beforeRss = readRssMb(main.child.pid);
      const beforeLog = readFileSize(main.logPath);
      const probe = startHealthProbe(main.base, 100);
      const pongBefore = counters.pong;
      const errorBefore = { ...counters.errorCodes };
      const started = performance.now();
      let sendErrors = 0;
      for (const client of sockets) {
        for (let i = 0; i < perSocket; i += 1) {
          try {
            client.ws.send('{"type":"PING"}');
          } catch {
            sendErrors += 1;
          }
        }
      }
      await waitForStormOutcomes(
        total,
        () =>
          counters.pong -
          pongBefore +
          ((counters.errorCodes.rate_limited || 0) - (errorBefore.rate_limited || 0)),
        sockets,
        45000,
      );
      const elapsedMs = performance.now() - started;
      const health = await probe.stop(500);
      const acked = counters.pong - pongBefore;
      const outcomes = summarizeClientOutcomes(sockets, counters.errorCodes, errorBefore);
      out.pingFloodLarge = {
        sockets: sockets.length,
        perSocketSent: perSocket,
        messagesSent: Math.max(0, total - sendErrors),
        messagesAcknowledged: acked,
        messagesNotAcknowledged: Math.max(0, total - sendErrors - acked),
        rateLimitErrors: outcomes.errorCodes.rate_limited || 0,
        sendErrors,
        allAcknowledged: acked >= total - sendErrors,
        ...outcomes,
        elapsedMs: round(elapsedMs),
        messagesPerSecond: elapsedMs > 0 ? round(acked / (elapsedMs / 1000), 1) : null,
        serverRssMb: { before: beforeRss, after: readRssMb(main.child.pid) },
        logBytesDelta: (readFileSize(main.logPath) ?? 0) - (beforeLog ?? 0),
        healthProbe: health,
      };
      await closeClients(sockets);
    }

    // --- Malformed JSON storm -------------------------------------------
    {
      const sockets = await createFreshClients(20, "10.72.0.0");
      const perSocket = 100;
      const total = sockets.length * perSocket;
      const beforeRss = readRssMb(main.child.pid);
      const beforeLog = readFileSize(main.logPath);
      const probe = startHealthProbe(main.base, 100);
      const errorBefore = { ...counters.errorCodes };
      const started = performance.now();
      for (const client of sockets) {
        for (let i = 0; i < perSocket; i += 1) {
          try {
            client.ws.send('{"type":');
          } catch {
            // Ignore a closed socket here; a fresh socket checks the server.
          }
        }
      }
      await waitForStormOutcomes(
        total,
        () => (counters.errorCodes.invalid_json || 0) - (errorBefore.invalid_json || 0),
        sockets,
        10000,
      );
      await sleep(500);
      const checkSocket = await openClient(8000, "10.72.10.1");
      let alivePong = false;
      const pongBefore = counters.pong;
      try {
        checkSocket.ws.send('{"type":"PING"}');
        alivePong = await waitForPongs(pongBefore + 1, 5000);
      } catch {
        alivePong = false;
      }
      await closeClient(checkSocket);
      const health = await probe.stop(500);
      const outcomes = summarizeClientOutcomes(sockets, counters.errorCodes, errorBefore);
      out.malformedJsonStorm = {
        sockets: sockets.length,
        perSocketSent: perSocket,
        messagesSent: total,
        elapsedMs: round(performance.now() - started),
        stillAnswersPing: alivePong,
        ...outcomes,
        serverRssMb: { before: beforeRss, after: readRssMb(main.child.pid) },
        logBytesDelta: (readFileSize(main.logPath) ?? 0) - (beforeLog ?? 0),
        healthProbe: health,
      };
      await closeClients(sockets);
    }

    // --- Subscribe limit -------------------------------------------------
    {
      // 25 subscriptions per socket: above the cap of 20, below the 60
      // messages per 10 s rate limit, so this isolates the subscription cap.
      const sockets = await createFreshClients(10, "10.73.0.0");
      const perSocket = 25;
      const total = sockets.length * perSocket;
      const beforeRss = readRssMb(main.child.pid);
      const beforeLog = readFileSize(main.logPath);
      const probe = startHealthProbe(main.base, 100);
      const subBefore = counters.subscribed;
      const errorBefore = { ...counters.errorCodes };
      const started = performance.now();
      for (let s = 0; s < sockets.length; s += 1) {
        for (let i = 0; i < perSocket; i += 1) {
          try {
            sockets[s].ws.send(
              JSON.stringify({ type: "subscribe", gameId: `stress-game-${runTag}-${s}-${i}` }),
            );
          } catch {
            // Ignore a closed socket.
          }
        }
      }
      await waitForStormOutcomes(
        total,
        () =>
          counters.subscribed -
          subBefore +
          ((counters.errorCodes.subscription_limit || 0) -
            (errorBefore.subscription_limit || 0)),
        sockets,
        15000,
      );
      const elapsedMs = performance.now() - started;
      const acked = counters.subscribed - subBefore;
      const health = await probe.stop(500);
      const outcomes = summarizeClientOutcomes(sockets, counters.errorCodes, errorBefore);
      out.subscribeStorm = {
        sockets: sockets.length,
        perSocketSent: perSocket,
        messagesSent: total,
        acknowledged: acked,
        rejected: outcomes.errorCodes.subscription_limit || 0,
        notAcknowledged: total - acked,
        ...outcomes,
        elapsedMs: round(elapsedMs),
        acknowledgementsPerSecond: elapsedMs > 0 ? round(acked / (elapsedMs / 1000), 1) : null,
        serverRssMb: { before: beforeRss, after: readRssMb(main.child.pid) },
        logBytesDelta: (readFileSize(main.logPath) ?? 0) - (beforeLog ?? 0),
        healthProbe: health,
      };
      await closeClients(sockets);
    }

    // --- Payload limits --------------------------------------------------
    const payloadTests = [];
    // A small payload under the 16 KiB cap is answered normally.
    {
      const client = await openClient(8000, "10.74.0.1");
      extraClients.push(client);
      const beforeRss = readRssMb(main.child.pid);
      const beforeLog = readFileSize(main.logPath);
      const payload = JSON.stringify({ type: "PING", pad: "x".repeat(4096) });
      const result = await sendProbe(client.ws, payload, { timeoutMs: 15000, expectPong: true });
      const health = await requestJson(main.base, "/api/health", { timeoutMs: 5000 });
      payloadTests.push({
        label: "4 KiB",
        payloadMb: round(Buffer.byteLength(payload) / 1024 / 1024, 3),
        payloadBytes: Buffer.byteLength(payload),
        accepted: result.outcome === "pong",
        result,
        serverRssMb: { before: beforeRss, after: readRssMb(main.child.pid) },
        logBytesDelta: (readFileSize(main.logPath) ?? 0) - (beforeLog ?? 0),
        healthAfter: { status: health.status, ms: health.ms },
      });
      await closeClient(client);
    }
    for (const payloadMb of [1, 16, 101]) {
      const client = await openClient(8000, `10.74.1.${payloadMb === 101 ? 3 : payloadMb}`);
      extraClients.push(client);
      const beforeRss = readRssMb(main.child.pid);
      const beforeLog = readFileSize(main.logPath);
      const started = performance.now();
      let payload = JSON.stringify({ type: "PING", pad: "x".repeat(payloadMb * 1024 * 1024) });
      const buildMs = performance.now() - started;
      const result = await sendProbe(client.ws, payload, {
        timeoutMs: 45000,
        expectPong: false,
      });
      const rssAfter = readRssMb(main.child.pid);
      await sleep(200);
      const health = await requestJson(main.base, "/api/health", { timeoutMs: 10000 });
      payloadTests.push({
        label: `${payloadMb} MiB`,
        payloadMb,
        payloadBytes: Buffer.byteLength(payload),
        accepted: result.outcome === "pong",
        result,
        clientBuildMs: round(buildMs),
        serverRssMb: { before: beforeRss, after: rssAfter },
        logBytesDelta: (readFileSize(main.logPath) ?? 0) - (beforeLog ?? 0),
        healthAfter: { status: health.status, ms: health.ms, error: health.error },
      });
      await closeClient(client);
      // Drop the large string reference before the idle wait.
      payload = "";
    }
    out.largePayloads = payloadTests;

    // --- Idle connection cleanup ----------------------------------------
    // One socket keeps sending application PINGs while the 1000 initial
    // sockets send nothing. With the lowered heartbeat (1 s) and idle timeout
    // (4 s) settings the idle sockets must close and the active one must stay.
    const keepAlive = await openClient(8000, "10.57.10.10");
    extraClients.push(keepAlive);
    const keepAliveTimer = setInterval(() => {
      try {
        if (keepAlive.ws.readyState === WebSocket.OPEN) keepAlive.ws.send('{"type":"PING"}');
      } catch {
        // Ignore send errors; the open state is checked below.
      }
    }, 2000);
    const idleDeadline = idleStartedAt + WS_IDLE_MS;
    const remaining = idleDeadline - Date.now();
    if (remaining > 0) await sleep(remaining);
    clearInterval(keepAliveTimer);
    const idleCheck = {
      requestedIdleMs: WS_IDLE_MS,
      actualIdleMs: round(Date.now() - idleStartedAt),
      serverHeartbeatIntervalMs: 1000,
      serverIdleTimeoutMs: 4000,
      idleConnections: idle.length,
      stillOpen: idle.filter((client) => client.ws.readyState === WebSocket.OPEN).length,
      closed: idle.filter((client) => client.ws.readyState === WebSocket.CLOSED).length,
      withOnlyWelcomeMessage: idle.filter((client) => client.msgCount === 1).length,
      closeCodes: countBy(idle.map((client) => client.closeCode ?? "open")),
      closeReasons: countBy(idle.map((client) => client.closeReason || "none")),
      keptAliveSocketOpen: keepAlive.ws.readyState === WebSocket.OPEN,
      serverRssMb: { afterConnect: connectAfter.rssMb, atIdleCheck: readRssMb(main.child.pid) },
    };
    out.idleConnections = idleCheck;
    await closeClient(keepAlive);
  } finally {
    for (const client of [...clients, ...extraClients]) {
      try {
        if (
          client.ws.readyState === WebSocket.OPEN ||
          client.ws.readyState === WebSocket.CONNECTING
        ) {
          client.ws.close();
        }
      } catch {
        // Ignore close errors during cleanup.
      }
    }
    await sleep(400);
    for (const client of [...clients, ...extraClients]) {
      if (client.ws.readyState !== WebSocket.CLOSED) {
        try {
          client.ws.terminate();
        } catch {
          // Ignore cleanup errors.
        }
      }
    }
  }

  return out;
}

async function testOutageFast(tempRoot) {
  const proxy = createFaultProxy("fail");
  await proxy.start();
  const dir = path.join(tempRoot, "outage-fast");
  const port = await getFreePort();
  const server = startServer({
    label: "outage-fast",
    port,
    dbPath: path.join(dir, "data.sqlite"),
    logPath: path.join(dir, "server.log"),
    envExtra: { __proxyPort: proxy.port },
    useProxyEnv: true,
  });
  const out = {};
  try {
    await waitForHealth(server.base, 20000);
    const warmFeed = await waitForFeedAttempt(server.base, "standings", 10000);
    await sleep(300);
    if (proxy.totalSince(0) === 0) {
      throw new Error("Outage proxy was not used by the server. Check NODE_USE_ENV_PROXY support.");
    }
    const feedAfterWarm = await requestJson(server.base, "/api/status", { timeoutMs: 10000 });
    out.warmup = {
      proxyCallsDuringWarmup: proxy.totalSince(0),
      standingsFeed: warmFeed,
      statusFeeds: summarizeStatusFeeds(feedAfterWarm.json),
    };

    const endpoints = [
      "/api/sheets/standings",
      "/api/sheets/standings/football",
      "/api/scenarios/football",
      "/api/espn/scores?sportId=football",
      "/api/news?schoolId=toledo",
      "/api/news",
      "/api/schools/toledo/site-schedule?sportId=football",
      "/api/import/mac-calendar",
      "/api/highlights",
      "/api/fetch-podcast-rss",
      "/api/fan-blogs",
      "/api/health",
    ];
    const ips = makeIpGenerator("10.30");
    const results = [];
    for (const urlPath of endpoints) {
      const response = await requestJson(server.base, urlPath, {
        headers: { "x-forwarded-for": ips() },
        timeoutMs: 30000,
      });
      results.push({
        path: urlPath,
        status: response.status,
        ms: response.ms,
        timedOut: response.timedOut,
        error: response.error,
        bytes: response.bytes,
        body: summarizeBody(response.json) ?? response.snippet,
      });
    }
    out.endpoints = results;

    // Fresh date key avoids the failure cache from the call above. This
    // measures whether simultaneous score reads share one provider request.
    const now = new Date();
    const dateKey = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(
      now.getDate(),
    ).padStart(2, "0")}`;
    const beforeBurst = proxy.entries.length;
    const burstIps = makeIpGenerator("10.31");
    const scorePath = `/api/espn/scores?sportId=football&date=${dateKey}`;
    const burst = await runJsonBurst({
      base: server.base,
      count: 40,
      concurrency: 40,
      pathFor: () => scorePath,
      headersFor: () => ({ "x-forwarded-for": burstIps() }),
      timeoutMs: 20000,
    });
    const burstProxyEntries = proxy.entriesSince(beforeBurst);
    out.scoreBurst = {
      ...burst,
      providerProxyCalls: burstProxyEntries.length,
      providerProxyTally: tallyProxyEntries(burstProxyEntries),
    };

    const statusAfter = await requestJson(server.base, "/api/status", { timeoutMs: 10000 });
    out.statusAfterTests = summarizeStatusFeeds(statusAfter.json);
    out.proxyTotalCalls = proxy.totalSince(0);
    out.serverLogErrorCounts = countBy(
      readTail(server.logPath, 400)
        .filter((line) => /error|failed|unavailable/i.test(line))
        .map((line) => line.replace(/\d+ms|\d{4}-\d\d-\d\dT[^\s]+/g, "").slice(0, 80)),
    );
  } finally {
    await server.stop();
    await proxy.close();
  }
  return out;
}

async function testOutageHang(tempRoot) {
  const proxy = createFaultProxy("hang");
  await proxy.start();
  const dir = path.join(tempRoot, "outage-hang");
  const port = await getFreePort();
  const server = startServer({
    label: "outage-hang",
    port,
    dbPath: path.join(dir, "data.sqlite"),
    logPath: path.join(dir, "server.log"),
    envExtra: { __proxyPort: proxy.port },
    useProxyEnv: true,
  });
  const out = {};
  let probe = null;
  try {
    await waitForHealth(server.base, 20000);
    await sleep(700);
    if (proxy.totalSince(0) === 0) {
      throw new Error("Hanging outage proxy was not used by the server.");
    }
    const startupProxy = proxy.entriesSince(0);
    out.startup = {
      proxyCalls: startupProxy.length,
      proxyTally: tallyProxyEntries(startupProxy),
      serverAliveAfterStartup: (await requestJson(server.base, "/api/health", { timeoutMs: 2000 }))
        .status,
    };
    probe = startHealthProbe(server.base, 150);

    const now = new Date();
    const dateKey = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(
      now.getDate(),
    ).padStart(2, "0")}`;
    const beforeTests = proxy.entries.length;
    const groups = [
      {
        name: "standingsAll",
        count: 5,
        concurrency: 5,
        path: "/api/sheets/standings",
        ipPrefix: "10.40",
      },
      {
        name: "standingsFootball",
        count: 30,
        concurrency: 30,
        path: "/api/sheets/standings/football",
        ipPrefix: "10.41",
      },
      {
        name: "scenariosFootball",
        count: 2,
        concurrency: 2,
        path: "/api/scenarios/football",
        ipPrefix: "10.42",
      },
      {
        name: "scoresFootball",
        count: 30,
        concurrency: 30,
        path: `/api/espn/scores?sportId=football&date=${dateKey}`,
        ipPrefix: "10.43",
      },
      {
        name: "newsToledo",
        count: 20,
        concurrency: 20,
        path: "/api/news?schoolId=toledo",
        ipPrefix: "10.44",
      },
      {
        name: "macCalendar",
        count: 20,
        concurrency: 20,
        path: "/api/import/mac-calendar",
        ipPrefix: "10.45",
      },
      {
        name: "schoolScheduleToledo",
        count: 5,
        concurrency: 5,
        path: "/api/schools/toledo/site-schedule?sportId=football",
        ipPrefix: "10.46",
      },
      {
        name: "podcastRss",
        count: 1,
        concurrency: 1,
        path: "/api/fetch-podcast-rss",
        ipPrefix: "10.47",
      },
      {
        name: "highlights",
        count: 1,
        concurrency: 1,
        path: "/api/highlights",
        ipPrefix: "10.48",
      },
      {
        name: "fanBlogs",
        count: 1,
        concurrency: 1,
        path: "/api/fan-blogs",
        ipPrefix: "10.49",
      },
    ];

    const started = performance.now();
    const results = await Promise.all(
      groups.map(async (group) => {
        const ips = makeIpGenerator(group.ipPrefix);
        const burst = await runJsonBurst({
          base: server.base,
          count: group.count,
          concurrency: group.concurrency,
          pathFor: () => group.path,
          headersFor: () => ({ "x-forwarded-for": ips() }),
          timeoutMs: 30000,
        });
        return [group.name, { ...group, ...burst }];
      }),
    );
    const elapsedMs = performance.now() - started;
    out.allGroupsElapsedMs = round(elapsedMs);
    out.groups = Object.fromEntries(results);

    const groupProxy = proxy.entriesSince(beforeTests);
    out.providerProxyCallsDuringGroups = groupProxy.length;
    out.providerProxyTallyDuringGroups = tallyProxyEntries(groupProxy);

    const health = await requestJson(server.base, "/api/health", { timeoutMs: 5000 });
    const status = await requestJson(server.base, "/api/status", { timeoutMs: 10000 });
    out.afterGroups = {
      healthStatus: health.status,
      healthMs: health.ms,
      statusFeeds: summarizeStatusFeeds(status.json),
      serverRssMb: readRssMb(server.child.pid),
      serverLogTail: readTail(server.logPath, 12).map((line) => line.slice(0, 200)),
      proxyCalls: proxy.totalSince(0),
    };
    out.healthProbe = await probe.stop(800);
    probe = null;
  } finally {
    if (probe) await probe.stop(300);
    await server.stop();
    await proxy.close();
  }
  return out;
}

async function testBaseline(main) {
  const health = await requestJson(main.base, "/api/health", { timeoutMs: 5000 });
  const warmFeed = await waitForFeedAttempt(main.base, "standings", 30000);
  const statusResult = await requestJson(main.base, "/api/status", { timeoutMs: 5000 });
  return {
    health: { status: health.status, ms: health.ms, body: health.json },
    standingsWarmup: warmFeed,
    status: summarizeStatusFeeds(statusResult.json),
    serverRssMb: readRssMb(main.child.pid),
  };
}

function printSummary(results) {
  const tests = results.tests || {};
  console.log("\n=== Mobile MACtion stress test summary ===");
  const rate = tests.rateLimits;
  if (rate) {
    console.log(
      `Rate limit: global API first 429 at request ${rate.globalApi?.first429?.requestNumber} ` +
        `(limit ${rate.globalApi?.limitHeader}/min per IP); ` +
        `game-stats first 429 at ${rate.gameStatsRoute?.first429?.requestNumber} ` +
        `(limit ${rate.gameStatsRoute?.first429?.limitHeader}/min); ` +
        `security first 429 at ${rate.securityRoute?.first429?.requestNumber} ` +
        `(limit ${rate.securityRoute?.first429?.limitHeader}/min).`,
    );
  }
  const cap = tests.httpCapacity;
  if (cap) {
    console.log("HTTP /api/health ramp:");
    for (const level of cap.healthChecks?.levels || []) {
      console.log(
        `  c=${level.concurrency}: ${level.requestsPerSecond} req/s, ` +
          `p50 ${level.latencyMs.p50Ms}ms, p95 ${level.latencyMs.p95Ms}ms, ` +
          `p99 ${level.latencyMs.p99Ms}ms, max ${level.latencyMs.maxMs}ms, statuses ${JSON.stringify(level.statusCounts)}`,
      );
    }
    console.log(
      `Roster load: ${cap.roster?.requestsPerSecond} req/s, p95 ${cap.roster?.latencyMs?.p95Ms}ms, ` +
        `statuses ${JSON.stringify(cap.roster?.statusCounts)}; ` +
        `status load: ${cap.status?.requestsPerSecond} req/s, p95 ${cap.status?.latencyMs?.p95Ms}ms.`,
    );
  }
  const db = tests.databaseWrites;
  if (db) {
    console.log(
      `DB writes: ${db.writesPerSecond} writes/s (${db.requests} requests), ` +
        `p95 ${db.latencyMs.p95Ms}ms, statuses ${JSON.stringify(db.statusCounts)}.`,
    );
  }
  const lock = tests.databaseLock?.externalWriteLock;
  if (lock) {
    console.log(
      `DB lock: POST status ${lock.lockedPost.status} after ${lock.lockedPost.ms}ms; ` +
        `health probe max ${lock.healthProbeDuringLock?.latencyMs?.maxMs}ms; ` +
        `recovery write ${lock.afterRelease?.recoveryWriteStatus}.`,
    );
  }
  const body = tests.requestBodyLimit;
  if (body) {
    console.log(
      `Body limit: 80 KiB -> ${body.smallBody.status}, 130 KiB -> ${body.oversizedBody.status}, ` +
        `malformed JSON -> ${body.malformedJson.status}.`,
    );
  }
  const ws = tests.webSocket;
  if (ws) {
    console.log(
      `WebSocket: ${ws.connections?.connected}/${ws.connections?.requested} connected; ` +
        `per-IP cap ${JSON.stringify(ws.connectionLimits?.perIp)}; ` +
        `attempt cap ${JSON.stringify(ws.connectionLimits?.attemptsPerIp)}.`,
    );
    console.log(
      `  small flood ${ws.pingFloodSmall?.messagesAcknowledged}/${ws.pingFloodSmall?.messagesSent} ` +
        `acked, rate-limit errors ${ws.pingFloodSmall?.rateLimitErrors}, ` +
        `close codes ${JSON.stringify(ws.pingFloodSmall?.closeCodes)} (health max ` +
        `${ws.pingFloodSmall?.healthProbe?.latencyMs?.maxMs}ms).`,
    );
    console.log(
      `  large flood ${ws.pingFloodLarge?.messagesAcknowledged}/${ws.pingFloodLarge?.messagesSent} ` +
        `acked, rate-limit errors ${ws.pingFloodLarge?.rateLimitErrors} (health max ` +
        `${ws.pingFloodLarge?.healthProbe?.latencyMs?.maxMs}ms); ` +
        `idle open ${ws.idleConnections?.stillOpen}/${ws.idleConnections?.idleConnections}, ` +
        `kept-alive open ${ws.idleConnections?.keptAliveSocketOpen}.`,
    );
    for (const item of ws.largePayloads || []) {
      console.log(
        `  ${item.payloadMb} MiB payload: accepted=${item.accepted}, ` +
          `outcome=${item.result?.outcome}${item.result?.code ? ` code ${item.result.code}` : ""}, ` +
          `RSS after ${item.serverRssMb?.after} MB.`,
      );
    }
  }
  const fast = tests.outageFast;
  if (fast) {
    console.log(
      `Fast 502 outage: score burst ${JSON.stringify(fast.scoreBurst?.statusCounts)}, ` +
        `provider calls ${fast.scoreBurst?.providerProxyCalls} for ` +
        `${fast.scoreBurst?.requests} requests.`,
    );
  }
  const hang = tests.outageHang;
  if (hang) {
    console.log(
      `Hanging provider: groups took ${hang.allGroupsElapsedMs}ms; ` +
        `proxy tally ${JSON.stringify(hang.providerProxyTallyDuringGroups)}.`,
    );
    for (const [name, group] of Object.entries(hang.groups || {})) {
      console.log(
        `  ${name}: statuses ${JSON.stringify(group.statusCounts)}, ` +
          `p95 ${group.latencyMs?.p95Ms}ms, timeouts=${group.statusCounts?.timeout ?? 0}`,
      );
    }
  }
  if (results.errors?.length) {
    console.log(`Harness errors: ${results.errors.length}`);
    for (const error of results.errors) console.log(`  ${error.test}: ${error.error}`);
  }
}

async function main() {
  if (!SKIP_BUILD) {
    console.log("[stress] Building production bundle...");
    const npm = process.platform === "win32" ? "npm.cmd" : "npm";
    const build = spawnSync(npm, ["run", "build"], { cwd: ROOT, stdio: "inherit" });
    if (build.status !== 0) {
      throw new Error(`npm run build failed with exit code ${build.status}`);
    }
  }
  if (!fs.existsSync(SERVER_ENTRY)) {
    throw new Error("dist/index.js is missing. Run npm run build first.");
  }

  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "maction-stress-"));
  const runTag = makeRunTag();
  const gitHead = spawnSync("git", ["rev-parse", "--short", "HEAD"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  const results = {
    meta: {
      startedAt: new Date().toISOString(),
      node: process.version,
      platform: `${os.platform()} ${os.release()} ${os.arch()}`,
      cpus: os.cpus().length,
      totalMemoryMb: Math.round(os.totalmem() / 1024 / 1024),
      gitHead: gitHead.status === 0 ? gitHead.stdout.trim() : null,
      serverEntry: "dist/index.js",
      settings: {
        wsClientCount: WS_CLIENT_COUNT,
        wsIdleMs: WS_IDLE_MS,
        wsHeartbeatIntervalMs: 1000,
        wsIdleTimeoutMs: 4000,
        httpHealthConcurrency: [10, 50, 100, 250, 500],
      },
      notes: [
        "Loopback test on one machine; client and server share the same CPU.",
        "Outage servers send outbound requests to a local fault proxy, not real providers.",
        "The harness changes no app code; all DBs, logs and backups are in a temp directory.",
        "The main server lowers WebSocket heartbeat (1 s) and idle timeout (4 s) for the idle check; production defaults are 30 s and 300 s.",
      ],
    },
    tests: {},
    errors: [],
  };

  const run = async (name, fn) => {
    console.log(`\n[stress] ${name}...`);
    const started = Date.now();
    try {
      results.tests[name] = await fn();
      console.log(`[stress] ${name} done in ${((Date.now() - started) / 1000).toFixed(1)}s`);
    } catch (error) {
      results.errors.push({ test: name, error: error?.stack || String(error) });
      results.tests[name] = { error: error?.message || String(error) };
      console.error(`[stress] ${name} FAILED: ${error?.message || error}`);
    }
  };

  let mainServer = null;
  try {
    const mainDir = path.join(tempRoot, "main");
    const mainPort = await getFreePort();
    mainServer = startServer({
      label: "main",
      port: mainPort,
      dbPath: path.join(mainDir, "data.sqlite"),
      logPath: path.join(mainDir, "server.log"),
      // Short limits so idle cleanup is visible in the 65 s idle check.
      envExtra: {
        WS_HEARTBEAT_INTERVAL_MS: "1000",
        WS_IDLE_TIMEOUT_MS: "4000",
      },
    });
    await waitForHealth(mainServer.base, 20000);
    results.tests.baseline = await testBaseline(mainServer);
    results.tests.baseline.serverLogBytes = readFileSize(mainServer.logPath);

    await run("rateLimits", () => testRateLimits(mainServer));
    await run("httpCapacity", () => testHttpCapacity(mainServer));
    await run("databaseWrites", () => testDatabaseWrites(mainServer, runTag));
    await run("databaseLock", () => testDatabaseLock(mainServer, runTag));
    await run("requestBodyLimit", () => testRequestBodyLimit(mainServer, runTag));
    await run("webSocket", () => testWebSocket(mainServer, runTag));

    results.tests.baseline.afterAllMainTests = {
      serverAlive: mainServer.child.exitCode === null,
      exitInfo: mainServer.exitInfo,
      health: await requestJson(mainServer.base, "/api/health", { timeoutMs: 5000 }),
      serverRssMb: readRssMb(mainServer.child.pid),
      serverLogBytes: readFileSize(mainServer.logPath),
      serverLogTail: readTail(mainServer.logPath, 8).map((line) => line.slice(0, 200)),
    };
    await mainServer.stop();
    mainServer = null;

    await run("outageFast", () => testOutageFast(tempRoot));
    await run("outageHang", () => testOutageHang(tempRoot));
  } finally {
    if (mainServer) await mainServer.stop();
  }

  results.meta.finishedAt = new Date().toISOString();
  results.meta.durationSeconds = round(
    (Date.parse(results.meta.finishedAt) - Date.parse(results.meta.startedAt)) / 1000,
    1,
  );
  results.meta.tempDirRemoved = true;

  try {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  } catch {
    // Keep going if a temp log is still open.
  }

  if (OUT_PATH) {
    const resolved = path.resolve(ROOT, OUT_PATH);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    fs.writeFileSync(resolved, `${JSON.stringify(results, null, 2)}\n`);
    console.log(`\nJSON report written to ${resolved}`);
  }

  printSummary(results);
  if (results.errors.length > 0) {
    console.error(`\n${results.errors.length} harness test(s) could not complete. See above.`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error("[stress] Fatal harness error:", error);
  process.exitCode = 1;
});
