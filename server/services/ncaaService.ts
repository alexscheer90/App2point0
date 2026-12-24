import axios from "axios";

// The old data.ncaa.com/casablanca files now answer 404. The public ncaa-api
// mirror serves the current NCAA game box score format at /game/:id/boxscore.
const NCAA_API_BASE = (process.env.NCAA_API_BASE || "https://ncaa-api.henrygd.me").replace(
  /\/$/,
  "",
);
const NCAA_BOXSCORE_TIMEOUT_MS = 12_000;

export class NcaaBoxscoreError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.name = "NcaaBoxscoreError";
    this.statusCode = statusCode;
  }
}

export async function fetchNcaaBoxscore(gameId: string) {
  const id = String(gameId ?? "").trim();
  if (!/^\d{1,12}$/.test(id)) {
    throw new NcaaBoxscoreError("A valid NCAA game id is required.", 400);
  }
  const url = `${NCAA_API_BASE}/game/${id}/boxscore`;
  try {
    const response = await axios.get(url, {
      headers: {
        "User-Agent": "App2point0 NCAA proxy",
        Accept: "application/json",
      },
      timeout: NCAA_BOXSCORE_TIMEOUT_MS,
      signal: AbortSignal.timeout(NCAA_BOXSCORE_TIMEOUT_MS),
    });
    if (!response.data || typeof response.data !== "object") {
      throw new NcaaBoxscoreError("The NCAA box score answer was empty.", 502);
    }
    return response.data;
  } catch (error) {
    if (error instanceof NcaaBoxscoreError) throw error;
    if (axios.isAxiosError(error)) {
      const status = error.response?.status;
      if (status === 404) {
        throw new NcaaBoxscoreError("NCAA game box score was not found.", 404);
      }
      throw new NcaaBoxscoreError(
        `The NCAA box score feed did not answer (${status ?? error.code ?? "network error"}).`,
        502,
      );
    }
    throw new NcaaBoxscoreError(
      error instanceof Error ? error.message : "The NCAA box score feed did not answer.",
      502,
    );
  }
}
