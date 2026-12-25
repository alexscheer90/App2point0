#!/usr/bin/env node
/**
 * Production uptime check CLI, called by .github/workflows/uptime-check.yml.
 *
 * Exits 0 without an error when PRODUCTION_API_URL is not set, matching the
 * workflow's skip behavior before the backend is deployed. Otherwise exits 1
 * when /api/health or /api/status is unhealthy, durable storage is unavailable
 * (even when /api/health still answers HTTP 200), or any feed is down.
 */

import { formatUptimeResult, runUptimeCheck } from "./lib/uptimeChecks.mjs";

function envInt(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;
}

async function main() {
  const configured = (process.env.PRODUCTION_API_URL || "").trim();
  if (!configured) {
    console.log("PRODUCTION_API_URL is not set. Skipping the uptime check.");
    console.log("::notice::Set the repository variable PRODUCTION_API_URL after the backend is deployed.");
    return;
  }

  const result = await runUptimeCheck({
    baseUrl: configured,
    requireHttps: true,
    attempts: envInt("UPTIME_ATTEMPTS", 3),
    timeoutMs: envInt("UPTIME_TIMEOUT_MS", 15_000),
    retryDelayMs: envInt("UPTIME_RETRY_DELAY_MS", 10_000),
  });

  console.log(formatUptimeResult(result));
  if (!result.ok) {
    console.log(`::error::${result.reasons.map((item) => `${item.endpoint}: ${item.message}`).join("; ")}`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(`::error::Production uptime check crashed: ${error?.message || error}`);
  process.exitCode = 1;
});
