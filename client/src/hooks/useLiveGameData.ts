import { useState, useEffect } from "react";
import { Game } from "@shared/schema";
import { apiUrl, wsUrl } from "../lib/apiBase";
import { fetchWithRetry } from "../lib/http";

interface LiveGameData {
  game: Game | null;
  dataSource: 'espn' | 'sidearm' | 'mac' | null;
  isConnected: boolean;
  isLoading: boolean;
}

/**
 * Hook to subscribe to real-time game updates via WebSocket.
 * The socket reconnects with back-off after a cold start or a dropped
 * connection, and the first REST read retries while Render wakes up.
 */
export function useLiveGameData(gameId: string): LiveGameData {
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [game, setGame] = useState<Game | null>(null);
  const [dataSource, setDataSource] = useState<'espn' | 'sidearm' | 'mac' | null>(null);

  useEffect(() => {
    let disposed = false;
    let socket: WebSocket | null = null;
    let retryTimer: number | null = null;
    let attempt = 0;

    const clearRetry = () => {
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }
    };

    const connect = () => {
      if (disposed) return;
      clearRetry();
      let client: WebSocket;
      try {
        client = new WebSocket(wsUrl());
      } catch {
        scheduleReconnect();
        return;
      }
      socket = client;

      client.onopen = () => {
        if (disposed) {
          client.close();
          return;
        }
        attempt = 0;
        setIsConnected(true);
        client.send(JSON.stringify({ type: "subscribe", gameId }));
      };

      client.onclose = () => {
        if (disposed || socket !== client) return;
        setIsConnected(false);
        scheduleReconnect();
      };

      client.onerror = () => {
        if (disposed || socket !== client) return;
        setIsConnected(false);
      };

      client.onmessage = (event) => {
        if (disposed || socket !== client) return;
        try {
          const data = JSON.parse(event.data);
          if (data.type === "gameUpdate") {
            setGame(data.game);
            setDataSource(data.dataSource);
            setIsLoading(false);
          }
        } catch (error) {
          console.error("Error parsing WebSocket message:", error);
        }
      };
    };

    const scheduleReconnect = () => {
      if (disposed || retryTimer !== null) return;
      attempt += 1;
      const delay = Math.min(2000 * Math.pow(2, Math.min(attempt - 1, 3)), 15000);
      retryTimer = window.setTimeout(() => {
        retryTimer = null;
        connect();
      }, delay);
    };

    const reconnectNow = () => {
      if (disposed) return;
      if (!socket || socket.readyState === WebSocket.CLOSED || socket.readyState === WebSocket.CLOSING) {
        connect();
      }
    };

    window.addEventListener("online", reconnectNow);
    connect();

    // Initial fetch of game data from the REST API
    const fetchInitialData = async () => {
      try {
        const response = await fetchWithRetry(apiUrl(`/api/live-stats/games/${gameId}`), {
          timeoutMs: 15_000,
        });
        if (!response.ok) throw new Error(`Game data request failed: ${response.status}`);
        const data = await response.json();
        if (!disposed && data?.success) {
          setGame(data.data);
          setDataSource(data.source);
        }
      } catch (error) {
        console.error("Error fetching initial game data:", error);
      } finally {
        if (!disposed) setIsLoading(false);
      }
    };

    void fetchInitialData();

    return () => {
      disposed = true;
      window.removeEventListener("online", reconnectNow);
      clearRetry();
      if (socket) {
        socket.onopen = null;
        socket.onclose = null;
        socket.onerror = null;
        socket.onmessage = null;
        if (socket.readyState === WebSocket.OPEN) {
          try {
            socket.send(JSON.stringify({ type: "unsubscribe", gameId }));
          } catch {
            // The socket closed between the check and the send.
          }
        }
        socket.close();
        socket = null;
      }
    };
  }, [gameId]);

  return {
    game,
    dataSource,
    isConnected,
    isLoading,
  };
}
