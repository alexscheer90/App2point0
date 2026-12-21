import { useQuery } from "@tanstack/react-query";
import { Activity, RefreshCw } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { apiUrl } from "../lib/apiBase";
import { formatTimeAgo } from "./UpdatedAt";

interface FeedHealth {
  id: string;
  label: string;
  status: "unknown" | "ok" | "degraded" | "down";
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  consecutiveFailures: number;
  lastError: string | null;
}

interface StatusPayload {
  ok: boolean;
  now: string;
  feeds: FeedHealth[];
  broken: number;
  errorCount?: number;
  lastErrorAt?: string | null;
  storage?: { durable: boolean };
}

async function fetchStatus(signal?: AbortSignal): Promise<StatusPayload> {
  const response = await fetch(apiUrl("/api/status"), { signal });
  if (!response.ok) throw new Error(`Status request failed: ${response.status}`);
  return (await response.json()) as StatusPayload;
}

const STATUS_STYLE: Record<FeedHealth["status"], { dot: string; text: string; label: string }> = {
  ok: { dot: "bg-macgreen", text: "text-macgreenDark", label: "OK" },
  degraded: { dot: "bg-amber-500", text: "text-amber-700", label: "One failed check" },
  down: { dot: "bg-red-600", text: "text-red-700", label: "Down — retrying" },
  unknown: { dot: "bg-gray-300", text: "text-gray-500", label: "No data yet" },
};

/** Shows which outside data feeds are working, and when each last answered. */
export default function DataStatusCard() {
  const { data, isLoading, isError, refetch, isFetching, dataUpdatedAt } = useQuery<StatusPayload>({
    queryKey: ["/api/status"],
    queryFn: ({ signal }) => fetchStatus(signal),
    staleTime: 30 * 1000,
    refetchInterval: 60 * 1000,
  });

  return (
    <Card className="mb-4">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Activity className="h-5 w-5" />
            Data Status
          </CardTitle>
          <Button
            variant="outline"
            size="sm"
            className="shrink-0"
            onClick={() => void refetch()}
            disabled={isFetching}
          >
            <RefreshCw className={`mr-1 h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Live checks of the outside sources the app reads. A feed with two failed checks in a row
          is marked down until it answers again.
        </p>

        {!isLoading && data?.storage && !data.storage.durable && (
          <p
            className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900"
            role="status"
          >
            Durable storage is not available on the server (Node 24 or newer is required). Alert
            records may not survive a restart.
          </p>
        )}

        {isLoading ? (
          <p className="text-sm text-muted-foreground">Checking data sources…</p>
        ) : isError || !data ? (
          <p className="text-sm text-amber-700" role="status">
            Could not read data status. The app still works; check the connection and try again.
          </p>
        ) : (
          <>
            <ul className="divide-y divide-gray-100">
              {data.feeds.map((feed) => {
                const style = STATUS_STYLE[feed.status];
                return (
                  <li key={feed.id} className="flex items-start justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-macnavy">{feed.label}</p>
                      <p className="text-xs text-gray-500">
                        {feed.status === "unknown"
                          ? "Not checked yet"
                          : feed.lastSuccessAt
                            ? `Last good data ${formatTimeAgo(feed.lastSuccessAt)}`
                            : "No good data since server start"}
                      </p>
                      {feed.status !== "ok" && feed.lastError && (
                        <p className={`mt-0.5 text-xs ${style.text}`}>{feed.lastError}</p>
                      )}
                    </div>
                    <span className={`inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold ${style.text}`}>
                      <span className={`h-2 w-2 rounded-full ${style.dot}`} aria-hidden="true" />
                      {style.label}
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="text-xs text-gray-500">
              Status checked {formatTimeAgo(dataUpdatedAt)}.
              {typeof data.errorCount === "number" ? ` Server error log: ${data.errorCount} saved.` : ""}
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
