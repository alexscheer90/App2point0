import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Game } from "@shared/schema";
import { wsUrl } from "../lib/apiBase";

/**
 * Live scores for the games on the Scores page.
 *
 * The server watches the scoreboard of any sport that has a game in progress
 * (or one that starts soon) and sends each change as a `scoresUpdate` message.
 * We write the changed game into the daily scores cache, so the list redraws
 * without a new request to a provider.
 */
export function useLiveBoardScores() {
  const queryClient = useQueryClient();

  useEffect(() => {
    let socket: WebSocket | null = null;
    let stopped = false;
    let retry: number | undefined;

    const connect = () => {
      if (stopped) return;
      socket = new WebSocket(wsUrl());

      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data?.type !== "scoresUpdate" || !data?.game?.id) return;
          const update = data.game as Game;

          queryClient.setQueriesData<Game[]>({ queryKey: ["espn-daily-scores"] }, (old) => {
            if (!Array.isArray(old)) return old;
            let found = false;
            const next = old.map((game) => {
              if (game.id !== update.id) return game;
              found = true;
              return { ...game, ...update };
            });
            return found ? next : old;
          });
        } catch {
          // A message we do not use.
        }
      };

      socket.onclose = () => {
        if (stopped) return;
        // A dropped socket must not stop the scores for the rest of the visit.
        retry = window.setTimeout(connect, 3000);
      };

      socket.onerror = () => {
        // onclose follows and handles the reconnect.
      };
    };

    connect();

    return () => {
      stopped = true;
      if (retry) window.clearTimeout(retry);
      socket?.close();
    };
  }, [queryClient]);
}

export default useLiveBoardScores;
