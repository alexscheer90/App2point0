import { Link } from "wouter";
import { PinOff, RefreshCw } from "lucide-react";
import { usePinnedScore } from "../hooks/usePinnedGame";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { gameStatusLabel, isAbnormalStatus } from "../lib/liveMoments";

interface LockScreenScoreCardProps {
  gameId: string;
  onUnpin: () => void;
}

/**
 * A pinned live score, shown at the top of Scores inside the app.
 *
 * The phone lock-screen widgets are not built yet, so this screen calls itself
 * a pinned score rather than a lock-screen score. The data shape is the same
 * one a future widget can read from /api/live/score/:gameId.
 */
export default function LockScreenScoreCard({ gameId, onUnpin }: LockScreenScoreCardProps) {
  const score = usePinnedScore(gameId);

  if (!score) {
    return (
      <div className="mb-6 rounded-2xl bg-macnavy text-white p-4">
        <div className="flex items-center gap-2 text-sm text-white/70">
          <RefreshCw size={14} className="animate-spin" />
          Reading the pinned score...
        </div>
      </div>
    );
  }

  const isLive = score.status === "live";
  const abnormal = isAbnormalStatus(score.status);
  const updatedTime = score.updatedAt ? new Date(score.updatedAt) : null;
  const updated =
    updatedTime && Number.isFinite(updatedTime.getTime())
      ? updatedTime.toLocaleTimeString("en-US", {
          hour: "numeric",
          minute: "2-digit",
          second: "2-digit",
        })
      : "";

  return (
    <div className="mb-6">
      <div className="flex items-center justify-between mb-2 px-1">
        <h2 className="font-bold text-sm uppercase tracking-wide text-gray-500">
          Pinned score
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
          </span>
          <span className="flex shrink-0 items-center gap-1.5">
            {score.stale && (
              <Badge className="bg-amber-400 text-amber-950 hover:bg-amber-400">STALE</Badge>
            )}
            {isLive ? (
              <Badge variant="destructive" className="bg-red-600 animate-pulse">
                LIVE
              </Badge>
            ) : abnormal ? (
              <span className="font-semibold text-amber-200">
                {gameStatusLabel(score.status)}
              </span>
            ) : (
              <span>{score.periodLabel}</span>
            )}
          </span>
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

        {abnormal && score.statusDetail && (
          <p className="mt-3 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs text-amber-100">
            {score.statusDetail}
          </p>
        )}

        {score.stale && (
          <p className="mt-3 text-xs text-amber-200">
            The live feed did not answer. Showing the last verified score.
          </p>
        )}

        <div className="mt-3 flex items-center justify-between gap-2 text-xs text-white/70">
          <span className="truncate">
            {isLive ? [score.periodLabel, score.clock].filter(Boolean).join(" · ") : ""}
          </span>
          <span className="truncate">{updated ? `Updated ${updated}` : ""}</span>
        </div>
      </div>
    </div>
  );
}
