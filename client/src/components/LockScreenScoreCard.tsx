import { Link } from "wouter";
import { PinOff, RefreshCw } from "lucide-react";
import { usePinnedScore } from "../hooks/usePinnedGame";
import { useDevicePlatform } from "../hooks/useDevicePlatform";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";

interface LockScreenScoreCardProps {
  gameId: string;
  onUnpin: () => void;
}

/**
 * The lock screen score, shown inside the app.
 *
 * This card uses the same data a phone widget would draw: team names, scores,
 * period and clock. On iOS it becomes a Live Activity and on Android a live
 * notification (see docs/live-scores.md).
 */
export default function LockScreenScoreCard({ gameId, onUnpin }: LockScreenScoreCardProps) {
  const score = usePinnedScore(gameId);
  const device = useDevicePlatform();

  if (!score) {
    return (
      <div className="mb-6 rounded-2xl bg-macnavy text-white p-4">
        <div className="flex items-center gap-2 text-sm text-white/70">
          <RefreshCw size={14} className="animate-spin" />
          Reading the live score...
        </div>
      </div>
    );
  }

  const isLive = score.status === "live";
  const updated = new Date(score.updatedAt).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });

  return (
    <div className="mb-6">
      <div className="flex items-center justify-between mb-2 px-1">
        <h2 className="font-bold text-sm uppercase tracking-wide text-gray-500">
          Lock screen preview
        </h2>
        <Button variant="ghost" size="sm" className="h-7 px-2 text-gray-500" onClick={onUnpin}>
          <PinOff size={14} className="mr-1" />
          Unpin
        </Button>
      </div>

      <div className="rounded-2xl bg-macnavy text-white p-4 shadow-lg">
        <div className="flex items-center justify-between gap-2 mb-3 text-xs text-white/70">
          <span className="uppercase tracking-wide truncate">
            Mobile #MACtion
            {/* The phone this page runs on, so the widget build knows its target. */}
            <span className="ml-2 normal-case text-white/50">{device.label}</span>
          </span>
          {isLive ? (
            <Badge variant="destructive" className="bg-red-600 animate-pulse">
              LIVE
            </Badge>
          ) : (
            <span>{score.periodLabel}</span>
          )}
        </div>

        <Link href={`/games/${score.gameId}`}>
          <div className="space-y-2 cursor-pointer">
            <div className="flex items-center justify-between">
              <span className="text-base font-semibold truncate mr-3">{score.awayTeam}</span>
              <span className="text-2xl font-bold tabular-nums">
                {score.awayScore ?? "–"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-base font-semibold truncate mr-3">{score.homeTeam}</span>
              <span className="text-2xl font-bold tabular-nums">
                {score.homeScore ?? "–"}
              </span>
            </div>
          </div>
        </Link>

        <div className="mt-3 flex items-center justify-between gap-2 text-xs text-white/70">
          <span className="truncate">
            {isLive ? [score.periodLabel, score.clock].filter(Boolean).join(" · ") : ""}
          </span>
          <span className="truncate">Updated {updated}</span>
        </div>
      </div>
    </div>
  );
}
