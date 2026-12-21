import type { GameStatus } from "@shared/schema";

/**
 * Turn provider status text into one of the app's real game states.
 * Never use the clock to guess a final result.
 */

export interface StatusFields {
  state?: string | null;
  completed?: boolean | null;
  name?: string | null;
  description?: string | null;
  detail?: string | null;
  shortDetail?: string | null;
  gameState?: string | null;
}

export interface MappedGameStatus {
  status: GameStatus;
  statusDetail?: string;
}

function cleanStatusText(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

const STATUS_TEXT: Record<Exclude<GameStatus, "final" | "live" | "scheduled">, RegExp> = {
  cancelled: /\bcancell?ed\b/i,
  postponed: /\bpostponed\b/i,
  suspended: /\bsuspended\b/i,
  delayed: /\bdelayed\b/i,
};

export function statusLabel(status: GameStatus): string {
  switch (status) {
    case "final":
      return "Final";
    case "live":
      return "Live";
    case "scheduled":
      return "Scheduled";
    case "postponed":
      return "Postponed";
    case "cancelled":
      return "Canceled";
    case "delayed":
      return "Delayed";
    case "suspended":
      return "Suspended";
  }
}

/**
 * Read status text from a feed item. When an abnormal state is present, keep
 * the provider's short description (for example, "Delayed - Weather").
 */
export function mapGameStatus(fields: StatusFields, fallback: GameStatus = "scheduled"): MappedGameStatus {
  const combined = [
    cleanStatusText(fields.name),
    cleanStatusText(fields.description),
    cleanStatusText(fields.detail),
    cleanStatusText(fields.shortDetail),
    cleanStatusText(fields.gameState),
    cleanStatusText(fields.state),
  ]
    .filter(Boolean)
    .join(" | ");
  // Provider names often look like STATUS_POSTPONED or STATUS_DELAYED.
  const words = combined.replace(/[_-]+/g, " ");

  for (const status of ["cancelled", "postponed", "suspended", "delayed"] as const) {
    if (STATUS_TEXT[status].test(words)) {
      const detail =
        cleanStatusText(fields.description) ||
        cleanStatusText(fields.detail) ||
        cleanStatusText(fields.shortDetail) ||
        cleanStatusText(fields.gameState) ||
        statusLabel(status);
      return { status, statusDetail: detail };
    }
  }

  const state = (fields.state ?? "").toLowerCase().trim();
  const gameState = (fields.gameState ?? "").toLowerCase().trim();
  const finalText = /\b(final|complete|completed|game over|full time|final\/ot|final\/\d*ot)\b/i.test(
    words,
  );

  if (fields.completed === true || state === "post" || gameState === "final" || gameState === "complete") {
    // "post" can also mean a game was canceled or postponed. Those checks are
    // above. If the feed explicitly says it is not complete, do not call it final.
    if (fields.completed !== false) {
      const detail = cleanStatusText(fields.description) || cleanStatusText(fields.detail) || undefined;
      return { status: "final", ...(detail && detail.toLowerCase() !== "final" ? { statusDetail: detail } : {}) };
    }
  }
  if (finalText && fields.completed !== false && fields.state !== "pre" && fields.state !== "in") {
    return { status: "final" };
  }

  if (
    state === "in" ||
    state === "live" ||
    ["live", "in_progress", "in-progress", "inprogress"].includes(gameState) ||
    /\b(live|in progress|halftime|half|overtime|ot|top \d|bot \d|end of)\b/i.test(words)
  ) {
    return { status: "live" };
  }

  if (state === "pre" || ["scheduled", "pre", "pre_game", "pregame"].includes(gameState)) {
    return { status: "scheduled" };
  }

  if (state === "post" && fields.completed !== false) {
    const detail = cleanStatusText(fields.description) || cleanStatusText(fields.detail) || undefined;
    return { status: "final", ...(detail && detail.toLowerCase() !== "final" ? { statusDetail: detail } : {}) };
  }
  return { status: fallback };
}

export function mapEspnGameStatus(
  statusType: {
    state?: string | null;
    completed?: boolean | null;
    name?: string | null;
    description?: string | null;
    detail?: string | null;
    shortDetail?: string | null;
  } | null | undefined,
  fallback: GameStatus = "scheduled",
): MappedGameStatus {
  if (!statusType) return { status: fallback };
  return mapGameStatus(statusType, fallback);
}

export function mapNcaaGameStatus(
  gameState: string | null | undefined,
  fallback: GameStatus = "scheduled",
): MappedGameStatus {
  const raw = cleanStatusText(gameState);
  if (!raw) return { status: fallback };
  const mapped = mapGameStatus({ gameState: raw }, fallback);
  if (mapped.status !== "scheduled" && mapped.status !== fallback) {
    return mapped;
  }
  const state = raw.toLowerCase();
  if (state === "final" || state === "complete" || state === "completed" || state === "final/ot") {
    return { status: "final" };
  }
  if (state === "live" || state === "in_progress" || state === "in-progress") {
    return { status: "live" };
  }
  // Period text such as "1st", "2nd" or a clock means the game is in progress,
  // but only when the provider calls the state live. Otherwise leave it scheduled.
  return { status: fallback };
}

/**
 * A calendar entry has no score state. Only explicit words in its title or
 * description mark a game as postponed, canceled, suspended or delayed.
 */
export function calendarStatusFromText(text: string | null | undefined): MappedGameStatus {
  const value = cleanStatusText(text);
  if (!value) return { status: "scheduled" };
  for (const status of ["cancelled", "postponed", "suspended", "delayed"] as const) {
    if (STATUS_TEXT[status].test(value)) {
      const detailMatch = value.match(
        /\b(?:postponed|cancell?ed|suspended|delayed)(?:\s*[-:]\s*[^.;|]+)?/i,
      );
      return {
        status,
        statusDetail: detailMatch ? detailMatch[0].trim().slice(0, 80) : statusLabel(status),
      };
    }
  }
  return { status: "scheduled" };
}
