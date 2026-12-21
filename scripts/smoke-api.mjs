#!/usr/bin/env node
/**
 * API smoke test.
 *
 * Calls every read-only API route once against a running server and reports
 * one line per route. A route passes when the server answers with a status
 * below 500 and a body that parses as the type the route promises.
 *
 * Usage:
 *   node scripts/smoke-api.mjs
 *   SMOKE_BASE_URL=https://api.example.com node scripts/smoke-api.mjs
 *
 * No dependencies: Node 20 or newer has global fetch.
 */

const BASE = (process.env.SMOKE_BASE_URL || "http://localhost:3000").replace(/\/$/, "");
const TIMEOUT_MS = Number(process.env.SMOKE_TIMEOUT_MS || 20000);

// A school and a sport that every route understands.
const SCHOOL = "toledo";
const SPORT = "football";

const results = [];
const skipped = [];

function url(path) {
  return `${BASE}${path}`;
}

/**
 * Call one route and record the result.
 * `kind` is what the route promises to answer with:
 *   json  - must parse as JSON
 *   xml   - must be non-empty text (feeds answer with XML)
 *   html  - must be non-empty text (scraped pages answer with HTML)
 *   any   - must answer below 500 with any non-empty body
 */
async function check(method, path, kind = "json") {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  let status = 0;
  let ok = false;
  let note = "";

  try {
    const response = await fetch(url(path), {
      method,
      signal: controller.signal,
      headers: { accept: kind === "json" ? "application/json" : "*/*" },
    });
    status = response.status;
    const text = await response.text();
    const type = response.headers.get("content-type") || "";

    if (status >= 500) {
      note = text.slice(0, 120).replace(/\s+/g, " ");
    } else if (kind === "json") {
      try {
        JSON.parse(text);
        ok = true;
      } catch {
        note = `not JSON (${type || "no content-type"}): ${text.slice(0, 80).replace(/\s+/g, " ")}`;
      }
    } else if (kind === "xml" || kind === "html" || kind === "any") {
      ok = text.trim().length > 0;
      if (!ok) note = "empty body";
    }
  } catch (error) {
    note = error?.name === "AbortError" ? `timed out after ${TIMEOUT_MS}ms` : String(error?.message || error);
  } finally {
    clearTimeout(timer);
  }

  const ms = Date.now() - started;
  results.push({ method, path, kind, status, ms, ok, note });
  const label = ok ? "PASS" : "FAIL";
  console.log(
    `${label}  ${String(status).padStart(3)}  ${String(ms).padStart(6)}ms  ${method} ${path}` +
      (note ? `\n        ${note}` : ""),
  );
}

function skip(method, path, reason) {
  skipped.push({ method, path, reason });
  console.log(`SKIP   ---       ---  ${method} ${path}\n        ${reason}`);
}

/** Call the same JSON route many times at once and require every answer. */
async function checkBurst(method, path, count) {
  const started = Date.now();
  const responses = await Promise.all(
    Array.from({ length: count }, async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      try {
        const response = await fetch(url(path), {
          method,
          signal: controller.signal,
          headers: { accept: "application/json" },
        });
        const text = await response.text();
        let ok = response.status < 500;
        if (ok) {
          try {
            JSON.parse(text);
          } catch {
            ok = false;
          }
        }
        return { status: response.status, ok };
      } catch {
        return { status: 0, ok: false };
      } finally {
        clearTimeout(timer);
      }
    }),
  );
  const ok = responses.every((response) => response.ok);
  const statuses = responses.map((response) => response.status);
  const status = ok ? 200 : (statuses.find((code) => code >= 500 || code === 0) ?? statuses[0] ?? 0);
  const ms = Date.now() - started;
  results.push({
    method,
    path: `${path} (x${count})`,
    kind: "json",
    status,
    ms,
    ok,
    note: ok ? "" : `${responses.filter((response) => !response.ok).length} of ${count} failed`,
  });
  console.log(
    `${ok ? "PASS" : "FAIL"}  ${String(status).padStart(3)}  ${String(ms).padStart(6)}ms  ${method} ${path} x${count}`,
  );
}

/** Read one JSON route and return its body, or null when it failed. */
async function readJson(path) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url(path), { signal: controller.signal });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  console.log(`Smoke testing ${BASE}\n`);

  // Simple, self-contained routes first.
  await check("GET", "/api/health");
  await check("GET", "/api/status");
  await check("GET", `/api/schools/${SCHOOL}/players?sportId=${SPORT}`);
  await check("GET", "/api/sheets/standings");
  await check("GET", `/api/sheets/standings/${SPORT}`);
  await check("GET", "/api/scenarios/football");
  await check("GET", "/api/scenarios/mbball");
  await check("GET", "/api/scenarios/wbball");
  await check("GET", `/api/espn/game-stats?sportId=${SPORT}`);

  // Feed routes that answer with XML on purpose.
  await check("GET", "/api/fetch-podcast-rss", "xml");

  // Slower routes that reach the school and conference sites.
  await check("GET", "/api/news?schoolId=" + SCHOOL);
  await check("GET", "/api/news");
  await check("GET", "/api/highlights");
  await check("GET", `/api/schools/${SCHOOL}/site-schedule?sportId=${SPORT}`);
  await check("GET", `/api/espn/scores?sportId=${SPORT}`);

  // The calendar answers with games, so it also gives us a real game id.
  await check("GET", "/api/import/mac-calendar");
  const calendar = await readJson("/api/import/mac-calendar");
  const games = Array.isArray(calendar?.data) ? calendar.data : [];
  const game = games.find((item) => item && typeof item.id === "string");

  if (game) {
    await check("GET", `/api/games/${encodeURIComponent(game.id)}`);
    await check("GET", `/api/live/score/${encodeURIComponent(game.id)}`);
    await check("GET", `/api/live-stats/data-sources/${encodeURIComponent(game.id)}/${SPORT}`);
    await check("GET", `/api/live-stats/game-data/${encodeURIComponent(game.id)}/${SPORT}`);
  } else {
    skip("GET", "/api/games/:gameId", "no game id came back from /api/import/mac-calendar");
    skip("GET", "/api/live/score/:gameId", "no game id came back from /api/import/mac-calendar");
    skip("GET", "/api/live-stats/data-sources/:gameId/:sport", "no game id came back from /api/import/mac-calendar");
    skip("GET", "/api/live-stats/game-data/:gameId/:sport", "no game id came back from /api/import/mac-calendar");
  }

  // Many readers at the same time share the server work and all get JSON.
  await checkBurst("GET", `/api/espn/scores?sportId=${SPORT}`, 20);
  if (game) {
    await checkBurst("GET", `/api/games/${encodeURIComponent(game.id)}`, 12);
  }

  // A full article needs a real story URL from the news feed.
  const news = await readJson("/api/news?schoolId=" + SCHOOL);
  const story = Array.isArray(news) ? news.find((item) => item?.url) : null;
  if (story) {
    await check("GET", `/api/news/article?url=${encodeURIComponent(story.url)}`);
  } else {
    skip("GET", "/api/news/article?url=", "the news feed returned no story URL");
  }

  // Routes that need a value this test cannot invent.
  skip("GET", "/api/ncaa/game/:gameId/boxscore", "needs an NCAA game id, which only a live game exposes");
  skip(
    "GET",
    "/api/import/standings/:sportId?url=",
    "admin-only route; needs IMPORT_API_KEY and an allowlisted standings URL",
  );

  // POST routes change state, so the smoke test leaves them alone.
  skip("POST", "/api/import", "writes imported data");

  const passed = results.filter((item) => item.ok).length;
  const failed = results.length - passed;

  console.log(`\n${"-".repeat(64)}`);
  console.log(`Passed: ${passed}   Failed: ${failed}   Skipped: ${skipped.length}`);
  if (failed) {
    console.log("Failing routes:");
    for (const item of results.filter((entry) => !entry.ok)) {
      console.log(`  ${item.method} ${item.path} -> ${item.status || "no response"}${item.note ? ` (${item.note})` : ""}`);
    }
  }
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error("Smoke test crashed:", error);
  process.exit(1);
});
