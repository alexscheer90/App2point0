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
  status: "scheduled" | "live" | "final" | "postponed" | "cancelled";
  periodLabel: string;
  clock?: string;
  situation?: string;
  dataSource?: string;
  updatedAt: string;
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

export function usePinnedGame() {
  const [pinnedGameId, setPinnedGameId] = useState<string | null>(() => readPinned());

  const pin = useCallback(async (gameId: string) => {
    setPinnedGameId(gameId);
    storePinned(gameId);
    try {
      await fetch(apiUrl("/api/live/follow"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gameId, clientId: getClientId() }),
      });
    } catch (error) {
      console.error("Could not start live score updates:", error);
    }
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
 * for WebSocket updates from the server's 15 second poller.
 */
export function usePinnedScore(pinnedGameId: string | null): LockScreenScore | null {
  const [score, setScore] = useState<LockScreenScore | null>(null);

  useEffect(() => {
    if (!pinnedGameId) {
      setScore(null);
      return;
    }

    let active = true;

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

    void load();
    // A slow safety net for the times the socket is asleep (background tabs).
    const timer = window.setInterval(load, 60 * 1000);

    const socket = new WebSocket(wsUrl());

    socket.onopen = () => {
      socket.send(JSON.stringify({ type: "subscribe", gameId: pinnedGameId }));
    };

    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data?.type === "gameUpdate" && data?.gameId === pinnedGameId) {
          // Re-read the compact payload so the period text comes from one place.
          void load();
        }
      } catch {
        // A message we do not use.
      }
    };

    return () => {
      active = false;
      window.clearInterval(timer);
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: "unsubscribe", gameId: pinnedGameId }));
      }
      socket.close();
    };
  }, [pinnedGameId]);

  return score;
}
