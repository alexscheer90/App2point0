import { useEffect, useState } from "react";
import { Database } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatDataUpdateTime } from "@shared/statPresentation";
import { apiUrl } from "../lib/apiBase";
import { fetchWithRetry } from "../lib/http";

interface SourceFeed {
  id: string;
  label: string;
  status: string;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
}

interface SourceStatus {
  feeds?: SourceFeed[];
  playersUpdatedAt?: string | null;
  playersRefreshedAt?: string | null;
}

const FEED_STATUS_STYLES: Record<string, { label: string; badge: string; dot: string }> = {
  ok: {
    label: "OK",
    badge: "border-green-200 bg-green-50 text-green-700",
    dot: "bg-green-600",
  },
  degraded: {
    label: "Degraded",
    badge: "border-amber-200 bg-amber-50 text-amber-700",
    dot: "bg-amber-500",
  },
  down: {
    label: "Down",
    badge: "border-red-200 bg-red-50 text-red-700",
    dot: "bg-red-600",
  },
  unknown: {
    label: "Not checked yet",
    badge: "border-gray-200 bg-gray-50 text-gray-600",
    dot: "bg-gray-400",
  },
};

function feedStatusInfo(status: string) {
  return FEED_STATUS_STYLES[status] ?? FEED_STATUS_STYLES.unknown;
}

/**
 * Hidden diagnostics panel. It is not shown on the Settings page; it opens
 * only after five quick taps on the app version in About. The data is fetched
 * only while the panel is open.
 */
export default function DataSourceDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [sourceStatus, setSourceStatus] = useState<SourceStatus | null>(null);
  const [sourceStatusError, setSourceStatusError] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setSourceStatus(null);
    setSourceStatusError(false);
    fetchWithRetry(apiUrl("/api/status"), { timeoutMs: 15_000 })
      .then((res) => {
        if (!res.ok) throw new Error(`${res.status}`);
        return res.json() as Promise<SourceStatus>;
      })
      .then((data) => {
        if (!active) return;
        setSourceStatus(data);
        setSourceStatusError(false);
      })
      .catch(() => {
        if (active) setSourceStatusError(true);
      });
    return () => {
      active = false;
    };
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <Database className="h-5 w-5" />
            Data Sources
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          {sourceStatusError ? (
            <p className="text-sm text-amber-700">
              Data source status is unavailable right now. Try again later.
            </p>
          ) : !sourceStatus ? (
            <p className="text-sm text-muted-foreground">Loading data source status…</p>
          ) : (
            <>
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs">
                <p className="font-semibold text-macnavy">Player rosters and statistics</p>
                <p className="mt-1 text-gray-600">
                  Last successful data update:{" "}
                  {formatDataUpdateTime(sourceStatus.playersUpdatedAt) || "not recorded"}
                </p>
                <p className="text-gray-600">
                  Last refresh attempt:{" "}
                  {formatDataUpdateTime(sourceStatus.playersRefreshedAt) || "not recorded"}
                </p>
                <p className="mt-1 text-muted-foreground">
                  School rosters and cumulative statistics pages, MAC standings, and
                  school-published wrestling and tennis statistics. A failed refresh keeps the last
                  verified numbers.
                </p>
              </div>
              <div className="space-y-2">
                {(sourceStatus.feeds ?? []).map((feed) => {
                  const info = feedStatusInfo(feed.status);
                  return (
                    <div key={feed.id} className="rounded-lg border border-gray-200 p-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-macnavy">{feed.label}</span>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${info.badge}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${info.dot}`} aria-hidden="true" />
                          {info.label}
                        </span>
                      </div>
                      <div className="mt-1 space-y-0.5 text-muted-foreground">
                        <p>
                          Last attempt:{" "}
                          {formatDataUpdateTime(feed.lastAttemptAt) || "not recorded"}
                        </p>
                        <p>
                          Last success:{" "}
                          {formatDataUpdateTime(feed.lastSuccessAt) || "not recorded"}
                        </p>
                        {feed.status !== "ok" && feed.lastError && (
                          <p className="text-amber-700">Last error: {feed.lastError}</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
