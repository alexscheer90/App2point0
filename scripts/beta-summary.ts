#!/usr/bin/env tsx
/**
 * Print a readable beta monitoring summary.
 *
 *   IMPORT_API_KEY=... BETA_API_URL=https://your-service.onrender.com npm run beta:summary
 *   npm run beta:summary -- https://your-service.onrender.com
 *
 * Reads GET /api/beta/summary with the admin key and prints engagement,
 * errors, feedback, feed reliability and API timings as Markdown. The key is
 * never printed.
 */

import { formatBetaSummary } from "../shared/betaSummary";

const base = (process.argv[2] || process.env.BETA_API_URL || process.env.PRODUCTION_API_URL || "").replace(/\/+$/, "");
const key = (process.env.IMPORT_API_KEY || process.env.SMOKE_IMPORT_KEY || "").trim();

if (!base) {
  console.error("Set BETA_API_URL (or pass the base URL as the first argument), for example https://your-service.onrender.com");
  process.exit(1);
}
if (!key) {
  console.error("Set IMPORT_API_KEY to the admin key for this server.");
  process.exit(1);
}

const response = await fetch(`${base}/api/beta/summary`, {
  headers: { "x-import-key": key, Accept: "application/json" },
});

if (!response.ok) {
  const detail = await response.text().catch(() => "");
  console.error(`Summary request failed: HTTP ${response.status}${detail ? ` — ${detail.slice(0, 200)}` : ""}`);
  process.exit(1);
}

const summary = await response.json();
console.log(formatBetaSummary(summary));
