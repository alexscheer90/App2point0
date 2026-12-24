#!/usr/bin/env node
/**
 * API smoke test.
 *
 * Calls the app's read-only API routes against a running server, plus the
 * validation path of the security flag route. Each check names the exact HTTP
 * status codes it expects and the shape of the body, so an error page, an empty
 * "success" or a status below 500 that is still wrong no longer passes.
 *
 * Usage:
 *   node scripts/smoke-api.mjs
 *   SMOKE_BASE_URL=https://api.example.com SMOKE_IMPORT_KEY=... node scripts/smoke-api.mjs
 *   SMOKE_WRITE_SECURITY=1 node scripts/smoke-api.mjs
 *
 * SMOKE_IMPORT_KEY sends the admin key as x-import-key for GET
 * /api/security/flags. Without it that route may answer 200 (local
 * development), 403 (an admin key is set on the server) or 404 (production
 * without a key), and each of those is an expected answer.
 *
 * SMOKE_WRITE_SECURITY=1 adds one security flag with the test device
 * "smoke-test-device-0001" (marked as a debug build). Use it only against a
 * test server or a temporary database.
 *
 * No dependencies: Node 20 or newer has global fetch.
 */

const BASE = (process.env.SMOKE_BASE_URL || "http://localhost:3000").replace(/\/$/, "");
const TIMEOUT_MS = Number(process.env.SMOKE_TIMEOUT_MS || 20000);
const ADMIN_KEY = (process.env.SMOKE_IMPORT_KEY || "").trim();
const WRITE_SECURITY = process.env.SMOKE_WRITE_SECURITY === "1";

// A school and a sport that every route understands.
const SCHOOL = "toledo";
const SPORT = "football";

const results = [];
const skipped = [];

function url(path) {
  return `${BASE}${path}`;
}

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

function expectArray(value, name) {
  return Array.isArray(value) ? null : `${name} is not an array`;
}

function expectObject(value, name) {
  return isObject(value) ? null : `${name} is not an object`;
}

function expectString(value, name) {
  return typeof value === "string" && value.length > 0 ? null : `${name} is not a non-empty string`;
}

function expectErrorBody(body) {
  if (!isObject(body)) return "the error body is not JSON";
  if (typeof body.error === "string" && body.error) return null;
  if (typeof body.message === "string" && body.message) return null;
  return "the error body has no error or message text";
}

/**
 * Call one route and require its expected status codes and body shape.
 * `options`:
 *   statuses  required. Exact HTTP codes that count as a pass for this route.
 *   kind      "json" (default), "xml" or "text".
 *   validate  fn(body, { status }) -> null when the body is right, else what is wrong.
 *   headers, body  extra request values.
 */
async function check(method, path, options = {}) {
  const { statuses = [], kind = "json", validate, headers = {}, body } = options;
  if (!Array.isArray(statuses) || statuses.length === 0) {
    throw new Error(`check(${path}) needs at least one expected status code`);
  }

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
      headers: {
        accept: kind === "json" ? "application/json" : "*/*",
        ...headers,
      },
      body,
    });
    status = response.status;
    const text = await response.text();

    if (!statuses.includes(status)) {
      note = `expected ${statuses.join(" or ")}, got ${status}: ${text.slice(0, 120).replace(/\s+/g, " ")}`;
    } else if (kind === "json") {
      try {
        const parsed = JSON.parse(text);
        const problem = typeof validate === "function" ? validate(parsed, { status }) : null;
        if (problem) note = problem;
        else ok = true;
      } catch {
        note = `body is not JSON: ${text.slice(0, 80).replace(/\s+/g, " ")}`;
      }
    } else if (kind === "xml") {
      if (!text.trim()) note = "empty body";
      else if (!/<(\?xml|rss|feed)/i.test(text)) note = "body does not look like RSS or XML";
      else ok = true;
    } else {
      if (!text.trim()) note = "empty body";
      else ok = true;
    }
  } catch (error) {
    note = error?.name === "AbortError" ? `timed out after ${TIMEOUT_MS}ms` : String(error?.message || error);
  } finally {
    clearTimeout(timer);
  }

  const ms = Date.now() - started;
  results.push({ method, path, status, ms, ok, note });
  const label = ok ? "PASS" : "FAIL";
  console.log(
    `${label}  ${String(status).padStart(3)}  ${String(ms).padStart(6)}ms  ${method} ${path}` +
      (note ? `\n        ${note}` : ""),
  );
  return { status, ok };
}

function skip(method, path, reason) {
  skipped.push({ method, path, reason });
  console.log(`SKIP   ---       ---  ${method} ${path}\n        ${reason}`);
}

/** Call the same JSON route many times at once and require every answer. */
async function checkBurst(method, path, count, validate) {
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
        let note = "";
        if (response.status !== 200) {
          note = `status ${response.status}`;
        } else {
          try {
            const parsed = JSON.parse(text);
            note = (typeof validate === "function" ? validate(parsed) : null) ?? "";
          } catch {
            note = "body is not JSON";
          }
        }
        return { status: response.status, ok: !note, note };
      } catch (error) {
        return {
          status: 0,
          ok: false,
          note: error?.name === "AbortError" ? "timed out" : String(error?.message || error),
        };
      } finally {
        clearTimeout(timer);
      }
    }),
  );
  const failures = responses.filter((response) => !response.ok);
  const ok = failures.length === 0;
  const status = ok ? 200 : (failures[0]?.status ?? 0);
  const ms = Date.now() - started;
  results.push({
    method,
    path: `${path} (x${count})`,
    status,
    ms,
    ok,
    note: ok ? "" : `${failures.length} of ${count} failed: ${failures[0]?.note ?? "no detail"}`,
  });
  console.log(
    `${ok ? "PASS" : "FAIL"}  ${String(status).padStart(3)}  ${String(ms).padStart(6)}ms  ${method} ${path} x${count}` +
      (ok ? "" : `\n        ${failures.length} of ${count} failed: ${failures[0]?.note ?? "no detail"}`),
  );
}

/** Read one JSON route and return its body, or null when it did not answer 200. */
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

  // --- Server health and status -------------------------------------------
  await check("GET", "/api/health", {
    statuses: [200],
    validate: (body) =>
      expectObject(body, "body") ??
      (body.ok === true ? null : "ok is not true") ??
      (typeof body.uptime === "number" ? null : "uptime is not a number") ??
      expectString(body.version, "version"),
  });
  await check("GET", "/api/status", {
    statuses: [200],
    validate: (body) =>
      expectObject(body, "body") ??
      (body.ok === true ? null : "ok is not true") ??
      expectArray(body.feeds, "feeds") ??
      expectObject(body.storage, "storage") ??
      expectObject(body.securityFlags, "securityFlags") ??
      (typeof body.securityFlags.total === "number" ? null : "securityFlags.total is not a number") ??
      (typeof body.securityFlags.devices === "number"
        ? null
        : "securityFlags.devices is not a number"),
  });

  // --- Rosters, standings and scenarios ------------------------------------
  await check("GET", `/api/schools/${SCHOOL}/players?sportId=${SPORT}`, {
    statuses: [200],
    validate: (body) => {
      const arrayError = expectArray(body, "players");
      if (arrayError) return arrayError;
      if (body.length === 0) return "no players came back for Toledo football";
      const bad = body.find(
        (player) =>
          !isObject(player) ||
          !player.schoolId ||
          !player.sportId ||
          !player.name ||
          player.sportId !== SPORT,
      );
      return bad ? "a player is missing schoolId, sportId, name or has the wrong sport" : null;
    },
  });

  await check("GET", "/api/sheets/standings", {
    statuses: [200],
    validate: (body) =>
      expectObject(body, "body") ??
      (body.success === true ? null : "success is not true") ??
      expectObject(body.data, "data") ??
      expectString(body.updatedAt, "updatedAt") ??
      (Array.isArray(body.data?.[SPORT]) && body.data[SPORT].length > 0
        ? null
        : `data.${SPORT} is empty or missing`),
  });
  await check("GET", `/api/sheets/standings/${SPORT}`, {
    statuses: [200],
    validate: (body) => {
      if (!isObject(body) || body.success !== true) return "success is not true";
      const arrayError = expectArray(body.data, "data");
      if (arrayError) return arrayError;
      if (body.data.length === 0) return `no ${SPORT} standings came back`;
      const bad = body.data.find(
        (entry) =>
          !isObject(entry) ||
          typeof entry.schoolId !== "string" ||
          !isObject(entry.conference) ||
          typeof entry.conference.wins !== "number" ||
          typeof entry.conference.losses !== "number",
      );
      return bad ? "a standings row is missing schoolId or conference wins/losses" : null;
    },
  });
  await check("GET", "/api/sheets/standings/not-a-sport", {
    statuses: [404],
    validate: expectErrorBody,
  });

  for (const sportId of ["football", "mbball", "wbball"]) {
    await check("GET", `/api/scenarios/${sportId}`, {
      statuses: [200],
      validate: (body) =>
        expectObject(body, "body") ??
        (body.success === true ? null : "success is not true") ??
        (body.sportId === sportId ? null : `sportId is not ${sportId}`) ??
        expectArray(body.games, "games") ??
        expectArray(body.dataIssues, "dataIssues") ??
        (typeof body.verifiedAgainstStandings === "boolean"
          ? null
          : "verifiedAgainstStandings is not a boolean") ??
        expectObject(body.rules, "rules") ??
        expectArray(body.rules?.tiebreakerSteps, "rules.tiebreakerSteps"),
    });
  }

  await check("GET", `/api/espn/game-stats?sportId=${SPORT}`, {
    statuses: [200],
    validate: (body) =>
      expectObject(body, "body") ??
      expectArray(body.players, "players") ??
      ("teams" in body ? null : "teams is missing"),
  });

  // --- Feeds that answer with XML or lists ---------------------------------
  await check("GET", "/api/fetch-podcast-rss", {
    statuses: [200],
    kind: "xml",
  });

  await check("GET", "/api/fan-blogs", {
    statuses: [200],
    validate: (body) =>
      expectObject(body, "body") ??
      expectArray(body.sources, "sources") ??
      (body.sources.length === 2 ? null : `expected 2 fan blog sources, got ${body.sources.length}`) ??
      expectArray(body.posts, "posts") ??
      expectArray(body.sourceStatus, "sourceStatus") ??
      (body.sourceStatus.every(
        (status) =>
          isObject(status) &&
          typeof status.id === "string" &&
          typeof status.name === "string" &&
          ["live", "stale", "unavailable"].includes(status.state) &&
          (status.lastSuccessAt === null || typeof status.lastSuccessAt === "string"),
      )
        ? null
        : "a sourceStatus entry is missing id, name, lastSuccessAt or has an unknown state") ??
      (typeof body.stale === "boolean" ? null : "stale is not a boolean") ??
      expectArray(body.unavailableSources, "unavailableSources"),
  });
  const fanBlogs = await readJson("/api/fan-blogs");
  const firstFanPost = Array.isArray(fanBlogs?.posts)
    ? fanBlogs.posts.find((post) => post?.sourceId && post?.slug)
    : null;
  if (firstFanPost) {
    await check(
      "GET",
      `/api/fan-blogs/${encodeURIComponent(firstFanPost.sourceId)}/${encodeURIComponent(firstFanPost.slug)}`,
      {
        statuses: [200],
        validate: (body) =>
          expectObject(body, "body") ??
          expectObject(body.post, "post") ??
          (body.post?.slug === firstFanPost.slug ? null : "the post slug does not match") ??
          (typeof body.post?.url === "string" && body.post.url.startsWith("https://")
            ? null
            : "the post has no original https URL") ??
          expectArray(body.post?.blocks, "post.blocks"),
      },
    );
  } else {
    skip(
      "GET",
      "/api/fan-blogs/:sourceId/:slug",
      "no live fan blog post came back to open; the routes are covered offline by scripts/verify-fan-blogs.ts",
    );
  }
  await check("GET", "/api/fan-blogs/not-a-blog/not-a-post", {
    statuses: [404],
    validate: expectErrorBody,
  });

  await check("GET", `/api/news?schoolId=${SCHOOL}`, {
    statuses: [200],
    validate: (body) => expectArray(body, "news"),
  });
  await check("GET", "/api/news", {
    statuses: [200],
    validate: (body) => expectArray(body, "news"),
  });
  await check("GET", "/api/highlights", {
    statuses: [200],
    validate: (body) =>
      expectObject(body, "body") ??
      expectArray(body.videos, "videos") ??
      expectString(body.updatedAt, "updatedAt"),
  });
  await check("GET", `/api/schools/${SCHOOL}/site-schedule?sportId=${SPORT}`, {
    statuses: [200],
    validate: (body) =>
      expectObject(body, "body") ??
      (body.schoolId === SCHOOL ? null : `schoolId is not ${SCHOOL}`) ??
      (body.sportId === SPORT ? null : `sportId is not ${SPORT}`) ??
      expectArray(body.games, "games"),
  });
  await check("GET", `/api/espn/scores?sportId=${SPORT}`, {
    statuses: [200],
    validate: (body) =>
      expectObject(body, "body") ??
      expectArray(body.games, "games") ??
      expectArray(body.feeds, "feeds") ??
      (typeof body.stale === "boolean" ? null : "stale is not a boolean") ??
      (typeof body.unavailable === "boolean" ? null : "unavailable is not a boolean"),
  });

  // The calendar answers with games, so it also gives us a real game id.
  await check("GET", "/api/import/mac-calendar", {
    statuses: [200],
    validate: (body) =>
      expectObject(body, "body") ??
      expectArray(body.data, "data") ??
      (typeof body.stale === "boolean" ? null : "stale is not a boolean") ??
      ("lastSuccessAt" in body ? null : "lastSuccessAt is missing"),
  });
  const calendar = await readJson("/api/import/mac-calendar");
  const games = Array.isArray(calendar?.data) ? calendar.data : [];
  const game = games.find((item) => item && typeof item.id === "string");

  if (game) {
    await check("GET", `/api/games/${encodeURIComponent(game.id)}`, {
      statuses: [200],
      validate: (body) =>
        expectObject(body, "body") ??
        expectString(body.id, "id") ??
        (body.homeTeamId && body.awayTeamId ? null : "homeTeamId or awayTeamId is missing"),
    });
    await check("GET", `/api/live/score/${encodeURIComponent(game.id)}`, {
      statuses: [200],
      validate: (body) =>
        expectObject(body, "body") ?? expectObject(body.score, "score"),
    });
  } else {
    skip("GET", "/api/games/:gameId", "no game id came back from /api/import/mac-calendar");
    skip("GET", "/api/live/score/:gameId", "no game id came back from /api/import/mac-calendar");
  }
  await check("GET", "/api/games/does-not-exist-smoke", {
    statuses: [404],
    validate: expectErrorBody,
  });

  // Many readers at the same time share the server work and all get JSON.
  await checkBurst(
    "GET",
    `/api/espn/scores?sportId=${SPORT}`,
    20,
    (body) => (Array.isArray(body?.games) ? null : "games is missing"),
  );
  if (game) {
    await checkBurst(
      "GET",
      `/api/games/${encodeURIComponent(game.id)}`,
      12,
      (body) => expectObject(body, "body"),
    );
  }

  // A full article needs a real story URL from the news feed.
  const news = await readJson(`/api/news?schoolId=${SCHOOL}`);
  const story = Array.isArray(news) ? news.find((item) => item?.url) : null;
  if (story) {
    await check("GET", `/api/news/article?url=${encodeURIComponent(story.url)}`, {
      statuses: [200, 422],
      validate: (body, { status }) => {
        if (status === 422) return expectErrorBody(body);
        return (
          expectObject(body, "body") ??
          expectString(body.title, "title") ??
          expectString(body.url, "url") ??
          expectArray(body.blocks, "blocks")
        );
      },
    });
  } else {
    skip("GET", "/api/news/article?url=", "the news feed returned no story URL");
  }

  // --- Security flags -------------------------------------------------------
  // Bad bodies must be rejected and must not save anything.
  await check("POST", "/api/security/flags", {
    statuses: [400],
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      deviceId: "bad",
      platform: "ios",
      findings: [{ check: "jailbreak", detectedAt: "not-a-date" }],
    }),
    validate: expectErrorBody,
  });
  await check("POST", "/api/security/flags", {
    statuses: [400],
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      deviceId: "smoke-test-device-0001",
      platform: "web",
      findings: [{ check: "jailbreak", detectedAt: new Date().toISOString() }],
    }),
    validate: expectErrorBody,
  });
  await check("POST", "/api/security/flags", {
    statuses: [400],
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      deviceId: "smoke-test-device-0001",
      platform: "ios",
      findings: [
        { check: "root", detectedAt: new Date().toISOString() },
        { check: "root", detectedAt: new Date().toISOString() },
      ],
    }),
    validate: expectErrorBody,
  });

  const securityHeaders = ADMIN_KEY ? { "x-import-key": ADMIN_KEY } : {};
  await check("GET", "/api/security/flags", {
    statuses: ADMIN_KEY ? [200] : [200, 403, 404],
    headers: securityHeaders,
    validate: (body, { status }) => {
      if (status !== 200) return expectErrorBody(body);
      return (
        expectObject(body, "body") ??
        expectArray(body.flags, "flags") ??
        expectObject(body.summary, "summary") ??
        (typeof body.summary.total === "number" ? null : "summary.total is not a number") ??
        (typeof body.summary.devices === "number" ? null : "summary.devices is not a number") ??
        (typeof body.summary.production === "number" && typeof body.summary.debug === "number"
          ? null
          : "summary.production or summary.debug is missing")
      );
    },
  });

  if (WRITE_SECURITY) {
    const smokeDevice = "smoke-test-device-0001";
    await check("POST", "/api/security/flags", {
      statuses: [200, 201],
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        deviceId: smokeDevice,
        platform: "ios",
        appVersion: "smoke",
        debugBuild: true,
        findings: [{ check: "debugger", detectedAt: new Date().toISOString() }],
      }),
      validate: (body) =>
        expectObject(body, "body") ??
        (body.ok === true ? null : "ok is not true") ??
        expectArray(body.ids, "ids"),
    });
    if (ADMIN_KEY) {
      await check("GET", "/api/security/flags?limit=10", {
        statuses: [200],
        headers: securityHeaders,
        validate: (body) => {
          const arrayError = expectArray(body?.flags, "flags");
          if (arrayError) return arrayError;
          return body.flags.some((flag) => flag && flag.deviceId === smokeDevice)
            ? null
            : `the ${smokeDevice} flag is not in the admin list`;
        },
      });
    }
  }

  // Routes that need a value this test cannot invent, or that change data.
  skip("GET", "/api/ncaa/game/:gameId/boxscore", "needs an NCAA game id, which only a live game exposes");
  skip(
    "GET",
    "/api/import/standings/:sportId?url=",
    "admin-only route; needs IMPORT_API_KEY and an allowlisted standings URL",
  );
  skip("POST", "/api/import", "writes imported data");
  skip(
    "GET",
    "/api/live-stats/data-sources/:gameId/:sport",
    "legacy route: needs a game loaded in its in-memory cache, which the score path does not fill",
  );
  skip(
    "GET",
    "/api/live-stats/game-data/:gameId/:sport",
    "legacy route: needs a game loaded in its in-memory cache, which the score path does not fill",
  );

  const passed = results.filter((item) => item.ok).length;
  const failed = results.length - passed;

  console.log(`\n${"-".repeat(64)}`);
  console.log(`Passed: ${passed}   Failed: ${failed}   Skipped: ${skipped.length}`);
  if (failed) {
    console.log("Failing routes:");
    for (const item of results.filter((entry) => !entry.ok)) {
      console.log(
        `  ${item.method} ${item.path} -> ${item.status || "no response"}${item.note ? ` (${item.note})` : ""}`,
      );
    }
  }
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error("Smoke test crashed:", error);
  process.exit(1);
});
