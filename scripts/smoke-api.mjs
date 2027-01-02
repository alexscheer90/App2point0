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
 * /api/security/flags and for the admin import routes. With a key, the smoke
 * test also checks that imports reject missing or wrong keys, reject a URL
 * outside the allowlist, and accept one real standings import and one real
 * school RSS import. Without it, GET /api/security/flags may answer 200
 * (local development), 403 (an admin key is set on the server) or 404
 * (production without a key), and the import routes are skipped.
 *
 * The NCAA boxscore check discovers a completed game id from the public NCAA
 * scoreboard mirror. A game that has not started has no box score yet, so the
 * check never picks one. Set SMOKE_NCAA_BOXSCORE_ID to use a specific game.
 *
 * SMOKE_WRITE_SECURITY=1 adds one security flag with the test device
 * "smoke-test-device-0001" (marked as a debug build). Use it only against a
 * test server or a temporary database.
 *
 * SMOKE_READ_ONLY=1 skips the one accepted crash report write. Use it against
 * the production API without SMOKE_IMPORT_KEY or SMOKE_WRITE_SECURITY.
 *
 * No dependencies: Node 20 or newer has global fetch.
 */

const BASE = (process.env.SMOKE_BASE_URL || "http://localhost:3000").replace(/\/$/, "");
const TIMEOUT_MS = Number(process.env.SMOKE_TIMEOUT_MS || 20000);
const ADMIN_KEY = (process.env.SMOKE_IMPORT_KEY || "").trim();
const WRITE_SECURITY = process.env.SMOKE_WRITE_SECURITY === "1";
const READ_ONLY = process.env.SMOKE_READ_ONLY === "1";
const SMOKE_NCAA_BOXSCORE_ID = (process.env.SMOKE_NCAA_BOXSCORE_ID || "").trim();
const STANDINGS_IMPORT_URL = "https://getsomemaction.com/standings.aspx?path=football";
const RSS_IMPORT_URL = "https://utrockets.com/rss?path=general";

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
 *   validate  fn(body, { status, headers }) -> null when the body is right, else what is wrong.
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
        const problem = typeof validate === "function" ? validate(parsed, { status, headers: response.headers }) : null;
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

/** OPTIONS preflight with an Origin, verifying the exact CORS response. */
async function checkCorsPreflight(path, origin, options) {
  const { statuses = [], expectAllowOrigin = true } = options;
  const started = Date.now();
  let status = 0;
  let ok = false;
  let note = "";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url(path), {
      method: "OPTIONS",
      signal: controller.signal,
      headers: {
        Origin: origin,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type, x-live-activity-secret",
      },
    });
    status = response.status;
    const allowOrigin = response.headers.get("access-control-allow-origin");
    const allowedHeaders = (response.headers.get("access-control-allow-headers") || "")
      .toLowerCase()
      .split(",")
      .map((value) => value.trim());
    if (!statuses.includes(status)) {
      note = `expected ${statuses.join(" or ")}, got ${status}`;
    } else if (expectAllowOrigin) {
      if (allowOrigin !== origin) note = `Access-Control-Allow-Origin is ${allowOrigin || "missing"}`;
      else if (!allowedHeaders.includes("x-live-activity-secret"))
        note = "Access-Control-Allow-Headers lacks x-live-activity-secret";
      else if (!allowedHeaders.includes("content-type"))
        note = "Access-Control-Allow-Headers lacks content-type";
      else if (!(response.headers.get("access-control-allow-methods") || "").includes("POST"))
        note = "Access-Control-Allow-Methods lacks POST";
      else ok = true;
    } else if (allowOrigin !== null) {
      note = `Access-Control-Allow-Origin must be absent, got ${allowOrigin}`;
    } else {
      ok = true;
    }
    await response.text();
  } catch (error) {
    note = error?.name === "AbortError" ? `timed out after ${TIMEOUT_MS}ms` : String(error?.message || error);
  } finally {
    clearTimeout(timer);
  }
  const ms = Date.now() - started;
  results.push({ method: "OPTIONS", path: `${path} [${origin}]`, status, ms, ok, note });
  console.log(
    `${ok ? "PASS" : "FAIL"}  ${String(status).padStart(3)}  ${String(ms).padStart(6)}ms  OPTIONS ${path} [${origin}]` +
      (note ? `\n        ${note}` : ""),
  );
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

/** Pick a completed NCAA game id for the boxscore check. */
async function discoverNcaaGameId() {
  if (SMOKE_NCAA_BOXSCORE_ID) return SMOKE_NCAA_BOXSCORE_ID;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    // Look back from yesterday. Today's board can hold only games that have
    // not started yet, and those games have no box score to return.
    for (let daysBack = 1; daysBack <= 5; daysBack += 1) {
      const day = new Date(Date.now() - daysBack * 24 * 60 * 60 * 1000);
      const datePath = `${day.getUTCFullYear()}/${String(day.getUTCMonth() + 1).padStart(2, "0")}/${String(day.getUTCDate()).padStart(2, "0")}`;
      if (controller.signal.aborted) break;
      try {
        const response = await fetch(
          `https://ncaa-api.henrygd.me/scoreboard/basketball-men/d1/${datePath}`,
          { signal: controller.signal, headers: { accept: "application/json" } },
        );
        if (!response.ok) continue;
        const payload = await response.json();
        const finalGame = Array.isArray(payload?.games)
          ? payload.games
              .map((entry) => entry?.game)
              .find(
                (game) =>
                  game?.gameID && String(game?.gameState || "").toLowerCase() === "final",
              )
          : null;
        if (finalGame?.gameID) return String(finalGame.gameID);
      } catch {
        // Try an earlier day, then the fallback id below.
      }
    }
  } finally {
    clearTimeout(timer);
  }
  return "6459218";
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
      expectString(body.version, "version") ??
      expectObject(body.storage, "storage") ??
      (body.storage?.durable === true ? null : "storage.durable is not true"),
  });
  // Beta must never send an old install to a public store page.
  const checkBetaUpdate = (body) =>
    expectObject(body, "body") ??
    (body.channel === "beta" ? null : "channel is not beta") ??
    expectString(body.serverVersion, "serverVersion") ??
    (body.minVersion === null ? null : "minVersion is not null in beta") ??
    (body.mandatoryUpdatesEnabled === false ? null : "mandatoryUpdatesEnabled is not false") ??
    (body.iosUrl === null ? null : "iosUrl is not null in beta") ??
    (body.androidUrl === null ? null : "androidUrl is not null in beta") ??
    (body.latestVersion === null ||
    (typeof body.latestVersion === "string" && body.latestVersion.length > 0)
      ? null
      : "latestVersion is not null or a version string") ??
    (body.latestVersion === null || body.latestVersion === body.testerVersion
      ? null
      : "latestVersion does not match testerVersion");
  // Existing 2.0.2 and 2.1.0 beta installs must stay functional after the 2.1.1 backend.
  await check("GET", "/api/app-version?channel=beta&platform=ios&version=2.0.2", {
    statuses: [200],
    validate: checkBetaUpdate,
  });
  await check("GET", "/api/app-version?channel=beta&platform=android&version=2.1.0", {
    statuses: [200],
    validate: checkBetaUpdate,
  });
  await check("GET", "/api/app-version?channel=beta&platform=ios&version=2.1.1", {
    statuses: [200],
    validate: checkBetaUpdate,
  });
  await check("GET", "/api/app-version", {
    statuses: [200],
    validate: checkBetaUpdate,
  });
  await check("GET", "/api/status", {
    statuses: [200],
    validate: (body) =>
      expectObject(body, "body") ??
      (body.ok === true ? null : "ok is not true") ??
      expectArray(body.feeds, "feeds") ??
      expectString(body.playersUpdatedAt, "playersUpdatedAt") ??
      (Number.isNaN(Date.parse(body.playersUpdatedAt)) ? "playersUpdatedAt is not a date" : null) ??
      expectString(body.playersRefreshedAt, "playersRefreshedAt") ??
      (Number.isNaN(Date.parse(body.playersRefreshedAt)) ? "playersRefreshedAt is not a date" : null) ??
      (Date.parse(body.playersRefreshedAt) >= Date.parse(body.playersUpdatedAt)
        ? null
        : "playersRefreshedAt is earlier than playersUpdatedAt") ??
      expectObject(body.storage, "storage") ??
      (body.storage?.durable === true ? null : "storage.durable is not true") ??
      ("securityFlags" in body
        ? "securityFlags must not be returned by the public status route"
        : null),
  });

  // --- Rosters, standings and scenarios ------------------------------------
  await check("GET", `/api/schools/${SCHOOL}/players?sportId=${SPORT}`, {
    statuses: [200],
    validate: (body, { headers }) => {
      const updatedAt = headers.get("x-players-updated-at") || "";
      if (!updatedAt || Number.isNaN(Date.parse(updatedAt))) {
        return "X-Players-Updated-At header is missing or not a date";
      }
      const refreshedAt = headers.get("x-players-refreshed-at") || "";
      if (!refreshedAt || Number.isNaN(Date.parse(refreshedAt))) {
        return "X-Players-Refreshed-At header is missing or not a date";
      }
      if (Date.parse(refreshedAt) < Date.parse(updatedAt)) {
        return "X-Players-Refreshed-At is earlier than X-Players-Updated-At";
      }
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

  // --- NCAA box score ------------------------------------------------------
  await check("GET", "/api/ncaa/game/not-a-game/boxscore", {
    statuses: [400],
    validate: expectErrorBody,
  });
  const ncaaGameId = await discoverNcaaGameId();
  await check("GET", `/api/ncaa/game/${encodeURIComponent(ncaaGameId)}/boxscore`, {
    statuses: [200],
    validate: (body) => {
      if (!isObject(body)) return "the boxscore is not a JSON object";
      const teams = Array.isArray(body.teams) ? body.teams : null;
      const boxes = Array.isArray(body.teamBoxscore) ? body.teamBoxscore : null;
      if (!teams || teams.length < 2) return "the boxscore has no two teams";
      if (!boxes || boxes.length < 2) return "the boxscore has no two team box scores";
      if (boxes.some((box) => !isObject(box) || !isObject(box.teamStats))) {
        return "a team box score has no teamStats";
      }
      return null;
    },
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
  // The full news feed fetches every school provider on a cold server and the
  // route intentionally returns 503 with Retry-After after 4.5 seconds while
  // that work finishes. Give a slow runner time to fill the cache, then keep
  // the normal strict 200 and array-shape check below.
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(url("/api/news?limit=1"), {
        headers: { accept: "application/json" },
        signal: controller.signal,
      });
      await response.text();
      if (response.status === 200) break;
      if (response.status !== 503) break;
    } catch {
      // A timeout or reset is retried below; the strict check reports failure.
    } finally {
      clearTimeout(timer);
    }
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  await check("GET", "/api/news", {
    statuses: [200],
    validate: (body) => expectArray(body, "news"),
  });
  // The highlights feed is YouTube's public RSS feed. It can be down while
  // the rest of the API is healthy, so a structured 503 with Retry-After is a
  // valid answer here; a 200 must carry a real video list and its success time.
  const highlightsCheck = await check("GET", "/api/highlights", {
    statuses: [200, 503],
    validate: (body, { status, headers }) => {
      if (!isObject(body)) return "the body is not a JSON object";
      if (status === 200) {
        return (
          expectArray(body.videos, "videos") ??
          (body.videos.length > 0 ? null : "videos is empty") ??
          expectString(body.updatedAt, "updatedAt") ??
          (typeof body.stale === "boolean" ? null : "stale is not a boolean") ??
          (typeof body.unavailable === "boolean" ? null : "unavailable is not a boolean")
        );
      }
      const retryAfter = headers.get("retry-after");
      return (
        expectErrorBody(body) ??
        expectArray(body.videos, "videos") ??
        (body.unavailable === true ? null : "unavailable is not true") ??
        (body.stale === true ? null : "stale is not true") ??
        (body.updatedAt === null || typeof body.updatedAt === "string"
          ? null
          : "updatedAt is not null or a string") ??
        (body.lastSuccessAt === null || typeof body.lastSuccessAt === "string"
          ? null
          : "lastSuccessAt is not null or a string") ??
        (typeof body.error === "string" && body.error.length > 0
          ? null
          : "the outage body has no error text") ??
        (retryAfter && /^\d+$/.test(retryAfter) ? null : "503 has no Retry-After seconds")
      );
    },
  });
  if (highlightsCheck.status === 503) {
    console.log(
      "       note: the YouTube highlights feed was unavailable; /api/highlights returned the documented 503 with Retry-After.",
    );
  }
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

  // --- Admin imports --------------------------------------------------------
  function validateImportRows(body, extra) {
    return (
      expectObject(body, "body") ??
      (body.success === true ? null : "success is not true") ??
      expectArray(body.data, "data") ??
      (body.data.length > 0 ? null : "data is empty") ??
      (body.count === body.data.length ? null : "count does not match data.length") ??
      (isObject(body.data[0]) ? null : "a data row is not an object") ??
      (typeof extra === "function" ? extra(body.data) : null)
    );
  }

  if (ADMIN_KEY) {
    const adminHeaders = { "x-import-key": ADMIN_KEY };
    const jsonAdminHeaders = { ...adminHeaders, "Content-Type": "application/json" };
    const standingsImportPath = `/api/import/standings/football?url=${encodeURIComponent(STANDINGS_IMPORT_URL)}`;

    await check("GET", standingsImportPath, {
      statuses: [403],
      validate: expectErrorBody,
    });
    await check("GET", standingsImportPath, {
      statuses: [403],
      headers: { "x-import-key": "wrong-smoke-key" },
      validate: expectErrorBody,
    });
    await check("GET", "/api/import/standings/football", {
      statuses: [400],
      headers: adminHeaders,
      validate: expectErrorBody,
    });
    await check("GET", `/api/import/standings/football?url=${encodeURIComponent("https://example.com/standings")}`, {
      statuses: [403],
      headers: adminHeaders,
      validate: expectErrorBody,
    });
    await check("GET", standingsImportPath, {
      statuses: [200],
      headers: adminHeaders,
      validate: (body) =>
        validateImportRows(body, (rows) =>
          isObject(rows[0].conference) && typeof rows[0].conference.wins === "number"
            ? isObject(rows[0].overall)
              ? null
              : "the first standings row has no overall record"
            : "the first standings row has no numeric conference wins",
        ),
    });

    await check("POST", "/api/import", {
      statuses: [403],
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: RSS_IMPORT_URL, type: "rss" }),
      validate: expectErrorBody,
    });
    await check("POST", "/api/import", {
      statuses: [400],
      headers: jsonAdminHeaders,
      body: JSON.stringify({}),
      validate: expectErrorBody,
    });
    await check("POST", "/api/import", {
      statuses: [403],
      headers: jsonAdminHeaders,
      body: JSON.stringify({ url: "https://example.com/feed", type: "rss" }),
      validate: expectErrorBody,
    });
    await check("POST", "/api/import", {
      statuses: [200],
      headers: jsonAdminHeaders,
      body: JSON.stringify({ url: STANDINGS_IMPORT_URL, type: "standings", sportId: SPORT }),
      validate: (body) => validateImportRows(body),
    });
    await check("POST", "/api/import", {
      statuses: [200],
      headers: jsonAdminHeaders,
      body: JSON.stringify({ url: RSS_IMPORT_URL, type: "rss", schoolId: SCHOOL }),
      validate: (body) =>
        validateImportRows(
          body,
          (rows) =>
            rows[0].schoolId === SCHOOL
              ? null
              : `the imported story schoolId is not ${SCHOOL}`,
        ),
    });
  } else {
    skip(
      "GET",
      "/api/import/standings/:sportId?url=",
      "set SMOKE_IMPORT_KEY to the server's IMPORT_API_KEY to run the authorized standings import checks",
    );
    skip(
      "POST",
      "/api/import",
      "set SMOKE_IMPORT_KEY to the server's IMPORT_API_KEY to run the authorized general import checks",
    );
  }

  // --- Legacy live-statistics routes ---------------------------------------
  // The current app does not call these two routes and the live score path no
  // longer fills their private cache. Check their public error contract so a
  // removed or broken route is still noticed.
  for (const legacyPath of [
    "/api/live-stats/data-sources/unknown-smoke-game/football",
    "/api/live-stats/game-data/unknown-smoke-game/football",
  ]) {
    await check("GET", legacyPath, {
      statuses: [404],
      validate: (body) =>
        expectObject(body, "body") ??
        (body.success === false ? null : "success is not false") ??
        expectErrorBody(body),
    });
  }

  // --- Push notifications and Live Activities ------------------------------
  // Read-only configuration shape plus invalid requests that must not write.
  await check("GET", "/api/push/config", {
    statuses: [200],
    validate: (body) =>
      expectObject(body, "body") ??
      expectObject(body.platforms, "platforms") ??
      (typeof body.platforms.web === "boolean" ? null : "platforms.web is not a boolean") ??
      (typeof body.platforms.android === "boolean" ? null : "platforms.android is not a boolean") ??
      (typeof body.platforms.ios === "boolean" ? null : "platforms.ios is not a boolean") ??
      (body.platforms.web === true ? null : "platforms.web is not true") ??
      (typeof body.webPushPublicKey === "string" && body.webPushPublicKey.length >= 20
        ? null
        : "webPushPublicKey is missing"),
  });
  for (const pushPath of ["/api/push/subscribe", "/api/push/unsubscribe", "/api/push/test"]) {
    await check("POST", pushPath, {
      statuses: [400],
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
      validate: expectErrorBody,
    });
  }
  await check("POST", "/api/live-activities/start", {
    statuses: [400],
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
    validate: expectErrorBody,
  });
  await check("GET", "/api/live-activities/short", {
    statuses: [400],
    validate: expectErrorBody,
  });
  // Cross-origin preflight from both phone shells must allow the Live Activity
  // credential header. Unlisted browser origins stay blocked.
  for (const origin of ["capacitor://localhost", "https://localhost"]) {
    await checkCorsPreflight("/api/live-activities/start", origin, {
      statuses: [204],
      expectAllowOrigin: true,
    });
  }
  await checkCorsPreflight("/api/live-activities/start", "https://evil.example.com", {
    statuses: [403],
    expectAllowOrigin: false,
  });

  // --- Beta monitoring ------------------------------------------------------
  // Public writes validate their body; bad requests must save nothing.
  await check("POST", "/api/beta/events", {
    statuses: [400],
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
    validate: expectErrorBody,
  });
  await check("POST", "/api/beta/crash", {
    statuses: [400],
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      platform: "web",
      appVersion: "smoke",
      screen: "settings",
      message: "",
    }),
    validate: expectErrorBody,
  });
  await check("POST", "/api/beta/feedback", {
    statuses: [400],
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      platform: "web",
      appVersion: "smoke",
      screen: "settings",
      message: "   ",
    }),
    validate: expectErrorBody,
  });

  // A crash report must not keep sensitive text. The server redacts it even
  // when the app already did. This accepted write is skipped in read-only runs.
  if (READ_ONLY) {
    skip("POST", "/api/beta/crash", "accepted crash report write skipped by SMOKE_READ_ONLY=1");
  } else {
    await check("POST", "/api/beta/crash", {
      statuses: [202],
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        platform: "web",
        appVersion: "smoke",
        screen: "settings",
        message: "smoke-redaction-check user tester@example.com token=abc123 https://example.com/path?secret=1",
        stack: "Error: smoke-redaction-check\n at https://example.com/app.js?token=xyz 10.0.0.1",
      }),
      validate: (body) => expectObject(body, "body") ?? (body.ok === true ? null : "ok is not true"),
    });
  }

  const betaAdminHeaders = { "x-import-key": ADMIN_KEY };
  if (ADMIN_KEY) {
    await check("GET", "/api/beta/metrics", {
      statuses: [403],
      validate: expectErrorBody,
    });
    await check("GET", "/api/beta/metrics", {
      statuses: [403],
      headers: { "x-import-key": "wrong-smoke-key" },
      validate: expectErrorBody,
    });
    await check("GET", "/api/beta/metrics", {
      statuses: [200],
      headers: betaAdminHeaders,
      validate: (body) =>
        expectObject(body, "body") ??
        (body.ok === true ? null : "ok is not true") ??
        (typeof body.activeToday === "number" ? null : "activeToday is not a number") ??
        (typeof body.monthlyActive === "number" ? null : "monthlyActive is not a number") ??
        expectArray(body.dailyActive, "dailyActive") ??
        (body.dailyActive.length === 30 ? null : "dailyActive does not have 30 days") ??
        expectArray(body.featureUsage, "featureUsage") ??
        expectObject(body.retention, "retention") ??
        expectObject(body.retention?.d1, "retention.d1") ??
        expectObject(body.retention?.d7, "retention.d7") ??
        expectObject(body.api, "api") ??
        expectArray(body.api?.routes, "api.routes") ??
        (typeof body.crashCount === "number" ? null : "crashCount is not a number") ??
        (typeof body.feedbackCount === "number" ? null : "feedbackCount is not a number"),
    });
    if (READ_ONLY) {
      skip("GET", "/api/beta/crashes", "admin crash check needs the smoke crash write; not used with SMOKE_READ_ONLY=1");
    } else await check("GET", "/api/beta/crashes", {
      statuses: [200],
      headers: betaAdminHeaders,
      validate: (body) => {
        const shape =
          expectObject(body, "body") ??
          (body.ok === true ? null : "ok is not true") ??
          expectArray(body.crashes, "crashes");
        if (shape) return shape;
        const crash = body.crashes.find((row) => String(row?.message || "").includes("smoke-redaction-check"));
        if (!crash) return "the smoke crash report was not stored";
        if (String(crash.message).includes("tester@example.com")) return "crash message kept an email address";
        if (!String(crash.message).includes("[email]")) return "crash message did not mark the email";
        if (String(crash.message).includes("secret=1") || String(crash.message).includes("abc123")) {
          return "crash message kept a token or query value";
        }
        if (String(crash.stack || "").includes("10.0.0.1") || String(crash.stack || "").includes("token=xyz")) {
          return "crash stack kept an IP address or token";
        }
        return null;
      },
    });
    await check("GET", "/api/beta/summary", {
      statuses: [403],
      validate: expectErrorBody,
    });
    await check("GET", "/api/beta/summary", {
      statuses: [200],
      headers: betaAdminHeaders,
      validate: (body) =>
        expectObject(body, "body") ??
        (body.ok === true ? null : "ok is not true") ??
        expectObject(body.engagement, "engagement") ??
        (typeof body.engagement?.activeToday === "number" ? null : "engagement.activeToday is not a number") ??
        (typeof body.engagement?.monthlyActive === "number" ? null : "engagement.monthlyActive is not a number") ??
        expectObject(body.engagement?.retention, "engagement.retention") ??
        expectArray(body.engagement?.featureUsage, "engagement.featureUsage") ??
        expectObject(body.errors, "errors") ??
        (typeof body.errors?.crashCount === "number" ? null : "errors.crashCount is not a number") ??
        expectArray(body.errors?.recentCrashes, "errors.recentCrashes") ??
        expectObject(body.feedback, "feedback") ??
        (typeof body.feedback?.feedbackCount === "number" ? null : "feedback.feedbackCount is not a number") ??
        expectArray(body.feedback?.recentFeedback, "feedback.recentFeedback") ??
        expectArray(body.feeds, "feeds") ??
        expectObject(body.feedSummary, "feedSummary") ??
        (typeof body.feedSummary?.ok === "number" ? null : "feedSummary.ok is not a number") ??
        expectObject(body.api, "api"),
    });
    await check("GET", "/api/beta/feedback", {
      statuses: [200],
      headers: betaAdminHeaders,
      validate: (body) =>
        expectObject(body, "body") ??
        (body.ok === true ? null : "ok is not true") ??
        expectArray(body.feedback, "feedback"),
    });
    await check("GET", "/api/operations/diagnostics", {
      statuses: [403],
      validate: expectErrorBody,
    });
    await check("GET", "/api/operations/diagnostics", {
      statuses: [403],
      headers: { "x-import-key": "wrong-smoke-key" },
      validate: expectErrorBody,
    });
    await check("GET", "/api/operations/diagnostics", {
      statuses: [200],
      headers: betaAdminHeaders,
      validate: (body) => {
        const shape =
          expectObject(body, "body") ??
          (body.ok === true ? null : "ok is not true") ??
          expectString(body.version, "version") ??
          (body.version && body.version !== "0.0.0" ? null : "version is missing or 0.0.0") ??
          expectObject(body.runtime, "runtime") ??
          expectObject(body.memory, "memory") ??
          (typeof body.runtime?.uptimeSeconds === "number" ? null : "runtime.uptimeSeconds is not a number") ??
          expectObject(body.storage, "storage") ??
          (body.storage?.durable === true ? null : "storage.durable is not true") ??
          (typeof body.storage?.databaseSizeBytes === "number" ? null : "storage.databaseSizeBytes is not a number") ??
          expectObject(body.storage?.backups, "storage.backups") ??
          expectObject(body.api, "api") ??
          expectArray(body.api?.routes, "api.routes") ??
          expectObject(body.errors, "errors") ??
          (typeof body.errors?.count === "number" ? null : "errors.count is not a number") ??
          expectArray(body.errors?.recent, "errors.recent") ??
          expectArray(body.feeds, "feeds") ??
          expectObject(body.feedSummary, "feedSummary") ??
          expectObject(body.push, "push") ??
          expectObject(body.push?.platforms, "push.platforms") ??
          expectObject(body.push?.apns, "push.apns") ??
          (typeof body.push?.apns?.keyValid === "boolean" ? null : "push.apns.keyValid is not a boolean") ??
          expectObject(body.liveActivities, "liveActivities") ??
          expectObject(body.liveActivities?.counts, "liveActivities.counts") ??
          (typeof body.liveActivities?.counts?.active === "number" ? null : "liveActivities.counts.active is not a number") ??
          expectObject(body.liveActivities?.counters, "liveActivities.counters") ??
          expectObject(body.engagement, "engagement") ??
          expectObject(body.engagement?.subscriptions, "engagement.subscriptions") ??
          (typeof body.engagement?.subscriptions?.total === "number" ? null : "engagement.subscriptions.total is not a number") ??
          expectObject(body.engagement?.notificationDelivery, "engagement.notificationDelivery") ??
          expectObject(body.engagement?.beta, "engagement.beta") ??
          expectArray(body.engagement?.appVersionAdoption, "engagement.appVersionAdoption");
        if (shape) return shape;
        const route = body.api.routes[0];
        if (route && (typeof route.p50Ms !== "number" || typeof route.p95Ms !== "number" || typeof route.p99Ms !== "number")) {
          return "API route metrics are missing p50/p95/p99";
        }
        const text = JSON.stringify(body);
        for (const forbidden of ["pushToken", "activitySecretHash", "privateKey", "BEGIN PRIVATE KEY"]) {
          if (text.includes(forbidden)) return `diagnostics leaked ${forbidden}`;
        }
        return null;
      },
    });
    await check("GET", "/api/operations/data-health", {
      statuses: [403],
      validate: expectErrorBody,
    });
    await check("GET", "/api/operations/data-health", {
      statuses: [200],
      headers: betaAdminHeaders,
      validate: (body) => {
        const shape =
          expectObject(body, "body") ??
          (body.ok === true ? null : "ok is not true") ??
          expectObject(body.providers, "providers") ??
          expectObject(body.sports, "sports") ??
          expectObject(body.lastRun, "lastRun") ??
          expectObject(body.alerts, "alerts") ??
          expectObject(body.sourceAuthorization, "sourceAuthorization") ??
          (body.sourceAuthorization?.flowrestling?.authorization === "restricted_not_authorized"
            ? null
            : "authorization status is missing") ??
          expectArray(body.alerts?.coverageDrops, "alerts.coverageDrops") ??
          expectArray(body.alerts?.missingInstitutions, "alerts.missingInstitutions");
        if (shape) return shape;
        const text = JSON.stringify(body);
        for (const forbidden of ["/workspace", "GH_TOKEN", "SLACK", "password", "secret"]) {
          if (text.toLowerCase().includes(forbidden.toLowerCase())) {
            return `data health leaked ${forbidden}`;
          }
        }
        return null;
      },
    });
  } else {
    skip("GET", "/api/beta/metrics", "set SMOKE_IMPORT_KEY to run the admin beta metrics check");
    skip("GET", "/api/beta/crashes", "set SMOKE_IMPORT_KEY to run the admin crash report check");
    skip("GET", "/api/beta/feedback", "set SMOKE_IMPORT_KEY to run the admin feedback check");
    skip("GET", "/api/beta/summary", "set SMOKE_IMPORT_KEY to run the admin beta summary check");
    skip("GET", "/api/operations/diagnostics", "set SMOKE_IMPORT_KEY to run the admin operations diagnostics check");
    skip("GET", "/api/operations/data-health", "set SMOKE_IMPORT_KEY to run the admin data health check");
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
