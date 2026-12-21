import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Game } from "@shared/schema";
import { gamesDescribeSameEvent } from "@shared/gameMatching";
import { wsUrl } from "../lib/apiBase";
import type { ScoreFeedResponse } from "./useEspnDailyScores";

/**
 * Live scores for the games on the Scores page.
 *
 * The server watches the scoreboard of any sport that has a game in progress
 * (or one that starts soon) and sends each change as a `scoresUpdate` message.
 * We write the changed game into the daily scores cache, so the list redraws
 * without a new request to a provider. The socket reconnects with backoff and
 * catches up from the API after a drop or when the phone comes back online.
 */
export function useLiveBoardScores() {
  const queryClient = useQueryClient();

  useEffect(() => {
    let socket: WebSocket | null = null;
    let stopped = false;
    let retry: number | undefined;
    let heartbeat: number | undefined;
    let attempt = 0;
    let openedBefore = false;

    const applyUpdate = (data: any) => {
      if (data?.type !== "scoresUpdate" || !data?.game?.id) return;
      const update = data.game as Game;
      queryClient.setQueriesData<ScoreFeedResponse>(
        { queryKey: ["espn-daily-scores"] },
        (old) => {
          if (!old?.games) return old;
          let found = false;
          let games = old.games.map((game) => {
            if (game.id !== update.id) return game;
            found = true;
            return { ...game, ...update, stale: Boolean(update.stale) };
          });
          if (!found) {
            // A provider change can switch the kept id. Match the game by its
            // teams and time, and keep the row's existing id and shared link.
            const index = games.findIndex((game) => gamesDescribeSameEvent(game, update));
            if (index >= 0) {
              found = true;
              games = games.map((game, itemIndex) =>
                itemIndex === index
                  ? { ...game, ...update, id: game.id, stale: Boolean(update.stale) }
                  : game,
              );
            }
          }
          if (!found) return old;
          return {
            ...old,
            games,
            updatedAt:
              typeof data.timestamp === "string" ? data.timestamp : old.updatedAt,
            // One changed game does not prove every feed is healthy. Leave the
            // feed-level stale flag for the next scores refresh to clear.
            stale: old.stale,
          };
        },
      );
    };

    const clearHeartbeat = () => {
      if (heartbeat) {
        window.clearInterval(heartbeat);
        heartbeat = undefined;
      }
    };

    const scheduleRetry = () => {
      if (stopped || retry) return;
      const delay = Math.min(30_000, 1_000 * 2 ** attempt) + Math.floor(Math.random() * 400);
      attempt = Math.min(attempt + 1, 6);
      retry = window.setTimeout(() => {
        retry = undefined;
        connect();
      }, delay);
    };

    const connect = () => {
      if (stopped) return;
      if (
        socket &&
        (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)
      ) {
        return;
      }
      const current = new WebSocket(wsUrl());
      socket = current;

      current.onopen = () => {
        if (socket !== current) return;
        attempt = 0;
        // After a drop, ask the API once for the current scores so nothing
        // missed during the outage stays on screen.
        if (openedBefore) {
          void queryClient.invalidateQueries({ queryKey: ["espn-daily-scores"] });
        }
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
          applyUpdate(JSON.parse(event.data));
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
      if (stopped) return;
      if (retry) {
        window.clearTimeout(retry);
        retry = undefined;
      }
      if (socket && socket.readyState === WebSocket.OPEN) {
        void queryClient.invalidateQueries({ queryKey: ["espn-daily-scores"] });
        return;
      }
      const staleSocket = socket;
      socket = null;
      if (staleSocket) {
        staleSocket.onclose = null;
        staleSocket.close();
      }
      attempt = 0;
      connect();
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") reconnectNow();
    };

    connect();
    window.addEventListener("online", reconnectNow);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      stopped = true;
      if (retry) window.clearTimeout(retry);
      clearHeartbeat();
      window.removeEventListener("online", reconnectNow);
      document.removeEventListener("visibilitychange", onVisibility);
      if (socket) {
        socket.onclose = null;
        socket.close();
      }
    };
  }, [queryClient]);
}

export default useLiveBoardScores;
