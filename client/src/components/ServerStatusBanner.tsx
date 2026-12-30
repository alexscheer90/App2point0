import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { RefreshCw, WifiOff } from "lucide-react";
import { subscribeServerStatus, type ServerStatusEvent } from "../lib/http";

/**
 * A small status strip for a Render cold start or a lost connection.
 * It hides itself when a request succeeds again, and "Try again" refetches
 * the active screen data.
 */
export default function ServerStatusBanner() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<ServerStatusEvent>({ state: "online" });
  const [browserOffline, setBrowserOffline] = useState(
    typeof navigator !== "undefined" && navigator.onLine === false,
  );

  useEffect(() => subscribeServerStatus(setStatus), []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onOffline = () => setBrowserOffline(true);
    const onOnline = () => {
      setBrowserOffline(false);
      void queryClient.refetchQueries({ type: "active" });
    };
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, [queryClient]);

  const offline = browserOffline || status.state === "offline";
  if (!offline && status.state === "online") return null;

  const retrying = !offline && status.state === "retrying";
  const text = offline
    ? "You are offline. Some data may be old."
    : retrying
      ? "The server is waking up. Retrying automatically…"
      : "The server did not answer. Some data may be old.";

  return (
    <div
      className="flex items-center justify-between gap-2 border-b border-amber-300 bg-amber-50 px-3 py-2 text-[11px] font-medium leading-4 text-amber-900"
      role="status"
      aria-live="polite"
    >
      <span className="flex min-w-0 items-center gap-1.5">
        {offline ? (
          <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${retrying ? "animate-spin" : ""}`} aria-hidden="true" />
        )}
        <span>{text}</span>
      </span>
      <button
        type="button"
        onClick={() => void queryClient.refetchQueries({ type: "active" })}
        className="shrink-0 rounded-md border border-amber-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
      >
        Try again
      </button>
    </div>
  );
}
