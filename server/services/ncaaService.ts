import { getFeedSnapshot, saveFeedSnapshot } from "./feedSnapshotStore";

/**
 * NCAA game box scores.
 *
 * 1. Primary: the public ncaa-api mirror (NCAA_API_BASE), which serves the
 *    current box score shape at /game/:id/boxscore.
 * 2. Fallback: NCAA's own public GraphQL endpoint, using the same persisted
 *    queries the mirror uses. This keeps box scores working if the mirror is
 *    down or returns a 502 for a game that has no box score yet.
 * 3. Last good copy: a successful box score is saved in SQLite. If both live
 *    sources fail, the saved copy is returned marked stale instead of an error.
 *
 * A game that has not started has no box score yet. That case answers 404
 * ("not available yet") instead of 502 ("feed failure").
 */
const NCAA_API_BASE = (process.env.NCAA_API_BASE || "https://ncaa-api.henrygd.me").replace(
  /\/$/,
  "",
);
const NCAA_OFFICIAL_BASE = (process.env.NCAA_OFFICIAL_BASE || "https://sdataprod.ncaa.com").replace(
  /\/$/,
  "",
);
// Each live source gets six seconds, so a total outage stays inside 12 seconds.
const NCAA_BOXSCORE_TIMEOUT_MS = 6_000;

// Public persisted-query hashes for NCAA's public game box score endpoint.
const BOXSCORE_HASHES = {
  TeamStatsBaseball: "5e92118b2f424040aa96067aba6d34e882165aaf02e9e73cb9d69317066c6ae8",
  TeamStatsBasketball: "4a7fa26398db33de3ff51402a90eb5f25acef001cca28d239fe5361315d1419a",
  TeamStatsFieldhockey: "eff2e8b300974fd628e8718bfeb476e8d1897eb2a0fda7f8fdcae5b29ce2e54e",
  TeamStatsFootball: "babb939def47c602a6e81af7aa3f6b35197fb1f1b1a2f2b081f3a3e4924be82e",
  TeamStatsIcehockey: "a4be206372277e685a002162f3caeecbfd9e61905835735d0ea9e48e336cddd4",
  TeamStatsLacrosse: "dfd0e926e92e81c2917b8f4ae564fbdcd5c69cd0441a2a8095b6b09e4cee7c36",
  TeamStatsSoccer: "c9070c4e5a76468a4025896df89f8a7b22be8275c54a22ff79619cbb27d63d7d",
  TeamStatsSoftball: "8fcd4071199071483be215ff66a2e3676f98563e26a7ff1ba113d56ce28a398d",
  TeamStatsVolleyball: "4320484382257c2a7ac3be318db2dee09a7fb74029448825c285d5dbdda365ae",
} as const;

type BoxscoreHash = (typeof BOXSCORE_HASHES)[keyof typeof BOXSCORE_HASHES];

export class NcaaBoxscoreError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.name = "NcaaBoxscoreError";
    this.statusCode = statusCode;
  }
}

export interface BoxscoreHttpResult {
  status: number;
  data: unknown;
}

type BoxscoreHttpGet = (url: string, timeoutMs: number) => Promise<BoxscoreHttpResult>;

async function defaultGetJson(url: string, timeoutMs: number): Promise<BoxscoreHttpResult> {
  const response = await fetch(url, {
    headers: {
      "User-Agent": "App2point0 NCAA proxy",
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) return { status: response.status, data: null };
  const text = await response.text();
  if (!text.trim()) return { status: response.status, data: null };
  try {
    return { status: response.status, data: JSON.parse(text) };
  } catch {
    throw new NcaaBoxscoreError("The NCAA box score answer was not valid JSON.", 502);
  }
}

let httpGetJson: BoxscoreHttpGet = defaultGetJson;

/** Replace the HTTP reader. Used by checks to simulate mirror and NCAA failures. */
export function setNcaaBoxscoreHttpGetForTests(handler: BoxscoreHttpGet | null): void {
  httpGetJson = handler ?? defaultGetJson;
}

function snapshotKey(gameId: string): string {
  return `ncaa-boxscore:${gameId}`;
}

function isBoxscoreShape(data: unknown): data is Record<string, unknown> {
  if (!data || typeof data !== "object") return false;
  const value = data as { teams?: unknown; teamBoxscore?: unknown };
  return Array.isArray(value.teams) && Array.isArray(value.teamBoxscore);
}

/** True when at least one team box score holds real stats, not just a type name. */
function hasTeamStats(data: Record<string, unknown>): boolean {
  const boxes = Array.isArray(data.teamBoxscore) ? data.teamBoxscore : [];
  return boxes.some((entry) => {
    const stats = (entry as { teamStats?: unknown } | null)?.teamStats;
    if (!stats || typeof stats !== "object") return false;
    return Object.keys(stats as Record<string, unknown>).some((key) => key !== "__typename");
  });
}

function officialBoxscoreUrl(gameId: string, hash: string): string {
  const extensions = encodeURIComponent(
    JSON.stringify({ persistedQuery: { version: 1, sha256Hash: hash } }),
  );
  const variables = encodeURIComponent(
    JSON.stringify({ contestId: gameId, staticTestEnv: null }),
  );
  return `${NCAA_OFFICIAL_BASE}/?extensions=${extensions}&variables=${variables}`;
}

function extractOfficialBoxscore(payload: unknown): {
  data: Record<string, unknown>;
  typeName?: string;
} | null {
  const boxscore = (payload as { data?: { boxscore?: unknown } } | null)?.data?.boxscore;
  if (!boxscore || typeof boxscore !== "object" || Array.isArray(boxscore)) return null;
  const data = boxscore as Record<string, unknown>;
  const boxes = Array.isArray(data.teamBoxscore) ? data.teamBoxscore : [];
  const firstStats = (boxes[0] as { teamStats?: { __typename?: unknown } } | null)?.teamStats;
  const typeName =
    typeof firstStats?.__typename === "string" ? firstStats.__typename : undefined;
  return { data, ...(typeName ? { typeName } : {}) };
}

async function saveFreshBoxscore(gameId: string, data: Record<string, unknown>) {
  await saveFeedSnapshot(snapshotKey(gameId), data, Date.now());
  return data;
}

export async function fetchNcaaBoxscore(gameId: string) {
  const id = String(gameId ?? "").trim();
  if (!/^\d{1,12}$/.test(id)) {
    throw new NcaaBoxscoreError("A valid NCAA game id is required.", 400);
  }

  const errors: string[] = [];
  let pending = false;

  // 1. Public mirror.
  try {
    const result = await httpGetJson(
      `${NCAA_API_BASE}/game/${id}/boxscore`,
      NCAA_BOXSCORE_TIMEOUT_MS,
    );
    if (result.status === 200 && isBoxscoreShape(result.data)) {
      if (hasTeamStats(result.data)) {
        return await saveFreshBoxscore(id, result.data);
      }
      // A valid shape with no stats means the game has not started yet, or the
      // answer is incomplete. Let the official fallback try for real stats.
      pending = true;
    } else if (result.status === 404) {
      errors.push("mirror 404");
    } else {
      errors.push(`mirror ${result.status}`);
    }
  } catch (error) {
    errors.push(error instanceof Error ? error.message : "mirror request failed");
  }

  // 2. Official NCAA GraphQL fallback. Try basketball first, then the sport
  //    named in the empty teamStats type when a different sport is requested.
  const hashes: BoxscoreHash[] = [BOXSCORE_HASHES.TeamStatsBasketball];
  for (let attempt = 0; attempt < hashes.length && attempt < 2; attempt += 1) {
    const hash = hashes[attempt];
    if (!hash) continue;
    try {
      const result = await httpGetJson(officialBoxscoreUrl(id, hash), NCAA_BOXSCORE_TIMEOUT_MS);
      if (result.status !== 200) {
        errors.push(`ncaa ${result.status}`);
        continue;
      }
      const extracted = extractOfficialBoxscore(result.data);
      if (!extracted) {
        errors.push("ncaa empty answer");
        continue;
      }
      if (hasTeamStats(extracted.data)) {
        return await saveFreshBoxscore(id, extracted.data);
      }
      pending = true;
      const typeName = extracted.typeName as keyof typeof BOXSCORE_HASHES | undefined;
      const nextHash = typeName ? BOXSCORE_HASHES[typeName] : undefined;
      if (nextHash && !hashes.includes(nextHash as BoxscoreHash)) {
        hashes.push(nextHash as BoxscoreHash);
      }
    } catch (error) {
      errors.push(error instanceof Error ? error.message : "ncaa request failed");
    }
  }

  // 3. Last verified copy from SQLite.
  const saved = await getFeedSnapshot<Record<string, unknown>>(snapshotKey(id));
  if (saved && isBoxscoreShape(saved.data) && hasTeamStats(saved.data)) {
    return {
      ...saved.data,
      stale: true,
      lastSuccessAt: new Date(saved.fetchedAt).toISOString(),
    };
  }

  if (pending) {
    throw new NcaaBoxscoreError("The NCAA game box score is not available yet.", 404);
  }
  if (errors.length > 0 && errors.every((entry) => entry === "mirror 404" || entry === "ncaa 404")) {
    throw new NcaaBoxscoreError("NCAA game box score was not found.", 404);
  }
  const detail = errors.find((entry) => !entry.includes("404")) ?? errors[0] ?? "network error";
  throw new NcaaBoxscoreError(
    `The NCAA box score feed did not answer (${detail}).`,
    502,
  );
}
