#!/usr/bin/env node
/**
 * Scheduled sports refresh orchestrator.
 *
 *   npm run refresh:sports
 *   npm run refresh:sports -- --date=2027-09-15 --dry-run
 *   npm run refresh:sports -- --force
 *
 * - Uses the sport calendar to pick due sports (active / approaching / out of
 *   season cadence) so historical databases are not downloaded every run.
 * - Runs the existing refresh pipeline with REFRESH_DUE and SCHEDULED_REFRESH=1.
 *   The pipeline invokes every supplemental importer (RoN, SwimCloud, TFRRS,
 *   Golfstat/Clippd links, Sidearm, wrestling, rowing, tennis, affiliates).
 * - Holds a file lock so two refresh jobs cannot overlap (the workflow also
 *   uses GitHub Actions concurrency).
 * - Preserves the last verified generated data when the refresh fails: the
 *   fetch script validates before writing, and this script records the failure
 *   in internal monitoring without changing statistics.
 */
import { spawn } from "node:child_process";
import { readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  buildRefreshPlan,
  resolveReferenceDate,
} from "./lib/seasonCalendar.mjs";
import {
  applyRunToState,
  collectStatKeysBySport,
  createRunMetrics,
  formatDataHealthMarkdown,
  loadMonitoringState,
  saveMonitoringState,
} from "./lib/dataMonitoring.mjs";
import { parsePlayersFile } from "./lib/generatedDataValidation.mjs";
import { acquireRefreshLock, refreshLockPath } from "./lib/refreshLock.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const SUMMARY_PATH = path.join(ROOT, "scripts", ".refresh-summary.json");
const OUT_PLAYERS = path.join(ROOT, "server/data/macPlayers.ts");

function argValue(prefix) {
  const found = process.argv.find((arg) => arg.startsWith(prefix));
  return found ? found.slice(prefix.length) : null;
}

const dryRun = process.argv.includes("--dry-run") || process.argv.includes("--plan");
const force = process.argv.includes("--force");
const dateArg = argValue("--date=");
const referenceDate = resolveReferenceDate(dateArg || process.env.SPORTS_REFERENCE_DATE);
const referenceIso = referenceDate.toISOString().slice(0, 10);

if (dryRun) {
  const state = await loadMonitoringState();
  const plan = buildRefreshPlan(referenceDate, state, { force });
  console.log(JSON.stringify(plan, null, 2));
  process.exit(0);
}

const stateBefore = await loadMonitoringState();
const plan = buildRefreshPlan(referenceDate, stateBefore, { force });

const lock = await acquireRefreshLock(refreshLockPath(ROOT));
if (!lock.acquired) {
  console.log(`Refresh skipped: another refresh job holds the lock (${lock.owner}).`);
  process.exit(0);
}

let exitCode = 0;
let failureMessage = null;
try {
  if (plan.dueSports.length === 0) {
    console.log(`No sports due on ${referenceIso}; all cadences are current.`);
    const next = applyRunToState(stateBefore, {
      runAt: new Date().toISOString(),
      referenceDate: referenceIso,
      metrics: createRunMetrics(),
      coverage: null,
      workflow: "scheduled",
      dueSports: [],
      ok: true,
    });
    await saveMonitoringState(next);
    await writeFile(path.join(ROOT, "docs/data-refresh-status.md"), formatDataHealthMarkdown(next));
    process.exit(0);
  }

  console.log(`Refresh plan for ${referenceIso}: ${plan.dueSports.join(", ")}`);
  try {
    await unlink(SUMMARY_PATH);
  } catch {
    // No old summary.
  }
  const child = spawn(process.execPath, [path.join(ROOT, "scripts/fetch-mac-stats.mjs")], {
    cwd: ROOT,
    stdio: "inherit",
    env: {
      ...process.env,
      SPORTS_REFERENCE_DATE: referenceIso,
      REFRESH_DUE: plan.dueSports.join(","),
      SCHEDULED_REFRESH: "1",
      REFRESH_SUMMARY_PATH: SUMMARY_PATH,
    },
  });
  exitCode = await new Promise((resolve) => {
    child.on("exit", (code, signal) => resolve(signal ? 1 : code ?? 1));
    child.on("error", (error) => {
      failureMessage = error.message;
      resolve(1);
    });
  });

  let summary = null;
  try {
    summary = JSON.parse(await readFile(SUMMARY_PATH, "utf8"));
  } catch {
    summary = null;
  }

  const runAt = new Date().toISOString();
  const state = await loadMonitoringState();
  if (exitCode === 0 && summary) {
    let statKeysBySport = null;
    try {
      const playersSource = await readFile(OUT_PLAYERS, "utf8");
      statKeysBySport = collectStatKeysBySport(parsePlayersFile(playersSource));
    } catch {
      statKeysBySport = null;
    }
    const next = applyRunToState(state, {
      runAt,
      referenceDate: referenceIso,
      metrics: summary.metrics,
      coverage: summary.coverage,
      statKeysBySport,
      workflow: "scheduled",
      dueSports: plan.dueSports,
      ok: true,
    });
    await saveMonitoringState(next);
    await writeFile(path.join(ROOT, "docs/data-refresh-status.md"), formatDataHealthMarkdown(next));
    if (next.alerts.coverageDrops.length > 0) {
      console.warn(
        `ALERT: ${next.alerts.coverageDrops.length} unexpected coverage decrease(s) recorded in internal monitoring:`,
      );
      for (const drop of next.alerts.coverageDrops) {
        console.warn(`  - ${drop.scope}: ${drop.previous} -> ${drop.current}`);
      }
    }
    console.log("Internal data-refresh monitoring updated.");
  } else {
    const message = failureMessage || `refresh pipeline exited with code ${exitCode}`;
    const next = applyRunToState(state, {
      runAt,
      referenceDate: referenceIso,
      metrics: summary?.metrics || createRunMetrics(),
      coverage: summary?.coverage || null,
      workflow: "scheduled",
      dueSports: plan.dueSports,
      ok: false,
      error: message,
    });
    await saveMonitoringState(next);
    await writeFile(path.join(ROOT, "docs/data-refresh-status.md"), formatDataHealthMarkdown(next));
    console.error(`Refresh failed without replacing verified statistics: ${message}`);
    if (exitCode === 0) exitCode = 1;
  }
} finally {
  await lock.release();
  try {
    await unlink(SUMMARY_PATH);
  } catch {
    // Ignore cleanup.
  }
}

process.exit(exitCode);
