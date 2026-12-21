import { useCallback, useEffect, useState } from "react";
import { apiUrl, wsUrl } from "../lib/apiBase";

/**
 * The game a user pinned to keep its live score at the top of Scores.
 *
 * The id lives in localStorage so it survives a reload. Pinning also tells the
 * server to watch that game, which then pushes changes over the WebSocket.
 */

export interface LockScreenScore {
  gameId: string;
  sportId: string;
  awayTeam: string;
  homeTeam: string;
  awayScore: number | null;
  homeScore: number | null;
  status:
    | "scheduled"
    | "live"
    | "final"
    | "postponed"
    | "cancelled"
    | "delayed"
    | "suspended";
  statusDetail?: string;
  periodLabel: string;
  clock?: string;
  situation?: string;
  dataSource?: string;
  updatedAt: string;
  stale?: boolean;
}

const STORAGE_KEY = "mac-pinned-game";
const CLIENT_KEY = "mac-client-id-v1";

/** A stable id for this browser tab or phone, so an unfollow removes only this reader. */
function getClientId(): string {
  try {
    const saved = window.localStorage.getItem(CLIENT_KEY);
    if (saved) return saved;
    const created =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `client-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    window.localStorage.setItem(CLIENT_KEY, created);
    return created;
  } catch {
    // Private browsing still gets a per-session id.
    if (!sessionClientId) {
      sessionClientId = `client-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    }
    return sessionClientId;
  }
}

let sessionClientId: string | null = null;

function readPinned(): string | null {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value && value.length > 0 ? value : null;
  } catch {
    return null;
  }
}

function storePinned(gameId: string | null): void {
  try {
    if (gameId) window.localStorage.setItem(STORAGE_KEY, gameId);
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Private browsing can block storage. The session still works in memory.
  }
}

/** Tell the server to watch this game, retrying temporary failures. */
async function followOnServer(gameId: string, clientId: string, attempt = 0): Promise<void> {
  try {
    const response = await fetch(apiUrl("/api/live/follow"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ gameId, clientId }),
    });
    // A missing cached game or a full follow list will not get better with a retry.
    if (response.ok || (response.status >= 400 && response.status < 500)) return;
  } catch {
    // Network error: retry below.
  }
  if (attempt >= 3) return;
  window.setTimeout(() => {
    void followOnServer(gameId, clientId, attempt + 1);
  }, 1000 * 2 ** attempt);
}

export function usePinnedGame() {
  const [pinnedGameId, setPinnedGameId] = useState<string | null>(() => readPinned());

  // A saved pin survives app and server restarts. Tell the server again when
  // this screen opens, so live updates resume without another tap.
  useEffect(() => {
    const saved = readPinned();
    if (!saved) return;
    let cancelled = false;
    const restore = () => {
      if (cancelled) return;
      void followOnServer(saved, getClientId());
    };
    restore();
    window.addEventListener("online", restore);
    return () => {
      cancelled = true;
      window.removeEventListener("online", restore);
    };
  }, []);

  const pin = useCallback(async (gameId: string) => {
    setPinnedGameId(gameId);
    storePinned(gameId);
    void followOnServer(gameId, getClientId());
  }, []);

  const unpin = useCallback(async (gameId?: string) => {
    const target = gameId ?? pinnedGameId;
    setPinnedGameId(null);
    storePinned(null);
    if (!target) return;
    try {
      await fetch(apiUrl("/api/live/unfollow"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gameId: target, clientId: getClientId() }),
      });
    } catch (error) {
      console.error("Could not stop live score updates:", error);
    }
  }, [pinnedGameId]);

  return { pinnedGameId, pin, unpin };
}

/**
 * Live score for the pinned game. It reads the current score once, then listens
 * for WebSocket updates from the server's 15 second poller. The socket
 * reconnects with backoff and catches up when the phone comes back online.
 */
export function usePinnedScore(pinnedGameId: string | null): LockScreenScore | null {
  const [score, setScore] = useState<LockScreenScore | null>(null);

  useEffect(() => {
    if (!pinnedGameId) {
      setScore(null);
      return;
    }

    let active = true;
    let socket: WebSocket | null = null;
    let retry: number | undefined;
    let heartbeat: number | undefined;
    let attempt = 0;
    let openedBefore = false;

    const clearHeartbeat = () => {
      if (heartbeat) {
        window.clearInterval(heartbeat);
        heartbeat = undefined;
      }
    };

    const load = async () => {
      try {
        const response = await fetch(apiUrl(`/api/live/score/${encodeURIComponent(pinnedGameId)}`));
        if (!response.ok) return;
        const payload = await response.json();
        if (active && payload?.score) setScore(payload.score as LockScreenScore);
      } catch (error) {
        console.error("Could not read the pinned score:", error);
      }
    };

    const scheduleRetry = () => {
      if (!active || retry) return;
      const delay = Math.min(30_000, 1_000 * 2 ** attempt) + Math.floor(Math.random() * 300);
      attempt = Math.min(attempt + 1, 6);
      retry = window.setTimeout(() => {
        retry = undefined;
        connect();
      }, delay);
    };

    const connect = () => {
      if (!active) return;
      if (
        socket &&
        (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)
      ) {
        return;
      }
      const current = new WebSocket(wsUrl());
      socket = current;

      current.onopen = () => {
        if (!active || socket !== current) return;
        attempt = 0;
        current.send(JSON.stringify({ type: "subscribe", gameId: pinnedGameId }));
        // Catch up on anything missed while the socket was down.
        if (openedBefore) void load();
        openedBefore = true;
        clearHeartbeat();
        heartbeat = window.setInterval(() => {
          if (current.readyState === WebSocket.OPEN) {
            current.send(JSON.stringify({ type: "PING" }));
          }
        }, 25_000);
      };

      current.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data?.type === "gameUpdate" && data?.gameId === pinnedGameId) {
            // Read the compact payload so the period text comes from one place.
            void load();
          }
        } catch {
          // A message we do not use.
        }
      };

      current.onclose = () => {
        if (socket === current) socket = null;
        clearHeartbeat();
        scheduleRetry();
      };

      current.onerror = () => {
        // onclose follows and handles the reconnect.
      };
    };

    const reconnectNow = () => {
      if (!active) return;
      if (retry) {
        window.clearTimeout(retry);
        retry = undefined;
      }
      attempt = 0;
      if (socket && socket.readyState === WebSocket.OPEN) {
        void load();
        return;
      }
      const staleSocket = socket;
      socket = null;
      if (staleSocket) {
        staleSocket.onclose = null;
        staleSocket.close();
      }
      connect();
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") reconnectNow();
    };

    void load();
    // A slow safety net for the times the socket is asleep (background tabs).
    const timer = window.setInterval(load, 60 * 1000);
    connect();
    window.addEventListener("online", reconnectNow);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      active = false;
      window.clearInterval(timer);
      if (retry) window.clearTimeout(retry);
      clearHeartbeat();
      window.removeEventListener("online", reconnectNow);
      document.removeEventListener("visibilitychange", onVisibility);
      if (socket) {
        socket.onclose = null;
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: "unsubscribe", gameId: pinnedGameId }));
        }
        socket.close();
      }
    };
  }, [pinnedGameId]);

  return score;
}
