import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Bell, BellOff, Loader2, Radio, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Game } from "@shared/schema";
import { isLiveActivityFinished } from "@shared/liveActivities";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  followLiveEligibility,
  isNativeLiveActivityPlatform,
  startFollowingGame,
  stopFollowingGame,
  useLiveActivityRecords,
} from "../lib/liveActivities";
import {
  toggleNotificationEvent,
  useNotificationPreferences,
} from "../lib/notificationPreferences";
import { syncNotificationPreferences } from "../lib/pushAlerts";

interface FollowLiveButtonProps {
  game: Game;
  /** primary: full-size action in Game Details. compact: small button inside a score row. */
  variant?: "primary" | "compact";
  /** Show the status message under the button instead of only in a toast. */
  showMessage?: boolean;
  className?: string;
}

/**
 * Follow Live action shared by Scores and Game Details.
 *
 * A phone app starts a native Live Activity (iPhone Lock Screen / Dynamic
 * Island) or an ongoing live notification (Android). The website adds the game
 * to the reader's specific-game notification list instead, because a browser
 * cannot show a native Live Activity. A tap is always required.
 */
export function FollowLiveButton({
  game,
  variant = "primary",
  showMessage = variant === "primary",
  className,
}: FollowLiveButtonProps) {
  const native = isNativeLiveActivityPlatform();
  const records = useLiveActivityRecords();
  const preferences = useNotificationPreferences();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [showDisclosure, setShowDisclosure] = useState(false);

  const following = native
    ? records.some((record) => record.gameId === game.id)
    : preferences.scope.events.includes(game.id);
  const eligibility = followLiveEligibility(game);

  // A game that has just gone final ends any live card on this device. The
  // server also ends it automatically; this keeps the button and browser
  // event list in step without waiting for a push.
  useEffect(() => {
    if (!following) return;
    if (!isLiveActivityFinished(game.status)) return;
    void stopFollowingGame(game.id).catch(() => {});
  }, [following, game.id, game.status]);

  const announce = (text: string, ok: boolean) => {
    if (showMessage) setMessage(text);
    if (!showMessage || !ok || variant === "compact") {
      toast({
        title: ok ? "Follow Live" : "Follow Live unavailable",
        description: text,
      });
    }
  };

  const startNow = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await startFollowingGame(game.id, { game });
      if (result.ok) {
        announce(result.message ?? "Following live.", true);
      } else {
        announce(result.message ?? "Could not start live tracking. Try again.", false);
      }
    } catch {
      announce("Could not update live tracking. Check your connection and try again.", false);
    } finally {
      setBusy(false);
    }
  };

  const handleToggle = async () => {
    if (busy) return;
    if (!following) {
      // First native Live Activity: explain what the server needs before starting.
      let disclosed = false;
      try {
        disclosed = window.localStorage.getItem("mac-live-activity-disclosure-v1") === "accepted";
      } catch {
        disclosed = false;
      }
      if (native && !disclosed) {
        setShowDisclosure(true);
        return;
      }
    }
    setBusy(true);
    setMessage(null);
    try {
      if (following) {
        await stopFollowingGame(game.id);
        announce(
          native
            ? "Live tracking stopped. The game will no longer update on your Lock Screen or notification bar."
            : "Removed this game from your game alerts.",
          true,
        );
      } else {
        const result = await startFollowingGame(game.id, { game });
        if (result.ok) {
          announce(result.message ?? "Following live.", true);
        } else {
          announce(result.message ?? "Could not start live tracking. Try again.", false);
        }
      }
    } catch {
      announce("Could not update live tracking. Check your connection and try again.", false);
    } finally {
      setBusy(false);
    }
  };

  const acceptDisclosure = () => {
    try {
      window.localStorage.setItem("mac-live-activity-disclosure-v1", "accepted");
    } catch {
      // If storage is blocked the explanation is shown again next time.
    }
    setShowDisclosure(false);
    void startNow();
  };

  const disclosure = showDisclosure
    ? createPortal(
        <Dialog open={showDisclosure} onOpenChange={setShowDisclosure}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Before you follow live</DialogTitle>
              <DialogDescription>
                Live scoring on the Lock Screen, Dynamic Island or ongoing notification needs a
                server connection while you follow this game.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2 text-sm text-muted-foreground">
              <p>
                The app sends a random activity ID, this game&apos;s ID, your platform, a separate
                Live Activity push token and a device-held credential to our server. The server
                stores the current score and state for this game so it can send updates while
                the app is closed.
              </p>
              <p>
                It does not send your name, email, account, phone ID or advertising ID. Stop
                following the game at any time to remove the live registration. Apple or Google
                may briefly keep push delivery records under their own policies.
              </p>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowDisclosure(false)}>
                Cancel
              </Button>
              <Button onClick={acceptDisclosure}>Start live tracking</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>,
        document.body,
      )
    : null;

  if (!eligibility.eligible && !following) {
    if (eligibility.reason && variant === "primary" && !eligibility.opensLater) {
      return (
        <p className={cn("text-xs font-medium text-muted-foreground", className)}>
          {eligibility.reason}
        </p>
      );
    }
    if (eligibility.opensLater && variant === "primary" && !following) {
      return (
        <div className={cn("space-y-1", className)}>
          <button
            type="button"
            disabled
            className="gd-btn w-full cursor-not-allowed opacity-60"
            aria-label={`Follow Live: ${eligibility.reason}`}
          >
            <Radio className="h-3.5 w-3.5" aria-hidden="true" />
            Follow Live on game day
          </button>
          <p className="text-xs font-medium text-muted-foreground">{eligibility.reason}</p>
        </div>
      );
    }
    return null;
  }

  if (variant === "compact") {
    return (
      <>
      {disclosure}
      <div className={cn("flex shrink-0 flex-col items-center gap-1", className)}>
        <button
          type="button"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            void handleToggle();
          }}
          disabled={busy}
          aria-pressed={following}
          aria-label={
            following
              ? `Stop following ${game.awayTeamName ?? game.awayTeam ?? "away team"} at ${
                  game.homeTeamName ?? game.homeTeam ?? "home team"
                } live`
              : `Follow ${game.awayTeamName ?? game.awayTeam ?? "away team"} at ${
                  game.homeTeamName ?? game.homeTeam ?? "home team"
                } live`
          }
          title={following ? "Following live. Tap to stop." : "Follow this game live"}
          className={cn(
            "inline-flex min-h-7 items-center gap-1 rounded-full border-2 px-2.5 py-1 text-[10px] font-black uppercase italic tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen focus-visible:ring-offset-1 disabled:opacity-60",
            following
              ? "border-macgreen bg-macgreen text-white"
              : "border-[color:var(--line)] bg-white text-macnavy hover:border-macgreen hover:text-macgreenDark",
          )}
        >
          {busy ? (
            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
          ) : following ? (
            <Square className="h-3 w-3 fill-current" aria-hidden="true" />
          ) : (
            <Radio className="h-3 w-3" aria-hidden="true" />
          )}
          {busy ? "Starting…" : following ? "Following" : "Follow Live"}
        </button>
      </div>
      </>
    );
  }

  return (
    <>
    {disclosure}
    <div className={cn("space-y-1.5", className)}>
      <button
        type="button"
        onClick={() => void handleToggle()}
        disabled={busy}
        aria-pressed={following}
        className={cn(
          "gd-btn w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen focus-visible:ring-offset-2 disabled:opacity-60",
          following ? "gd-btn--primary" : "gd-btn--primary",
        )}
      >
        {busy ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        ) : following ? (
          <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
        ) : (
          <Radio className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        {busy
          ? following
            ? "Stopping…"
            : "Starting…"
          : following
            ? "Stop Following Live"
            : "Follow Live"}
      </button>
      {message && (
        <p
          className="text-xs font-medium text-muted-foreground"
          role="status"
          aria-live="polite"
        >
          {message}
        </p>
      )}
    </div>
    </>
  );
}

/**
 * Add or remove one game from the reader's notification list. This is the
 * specific-game control for readers who want alerts but not a Live Activity.
 */
export function GameAlertButton({ game, className }: { game: Game; className?: string }) {
  const preferences = useNotificationPreferences();
  const [busy, setBusy] = useState(false);
  const following = preferences.scope.events.includes(game.id);

  const handleToggle = () => {
    if (busy) return;
    setBusy(true);
    try {
      const next = toggleNotificationEvent(game.id);
      if (preferences.enabled) void syncNotificationPreferences().catch(() => {});
      let text: string;
      if (!next) {
        text = "Removed this game from your game alerts.";
      } else if (!preferences.enabled) {
        text = "Saved for this game. Turn on notifications in Settings to receive alerts.";
      } else if (!Object.values(preferences.categories).some(Boolean)) {
        text = "Saved for this game. Choose at least one notification type in Settings.";
      } else {
        text = "Game alerts are on for this game.";
      }
      toast({
        title: next ? "Game alerts on" : "Game alerts off",
        description: text,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      disabled={busy}
      aria-pressed={following}
      aria-label={
        following
          ? `Turn off game alerts for ${game.awayTeamName ?? game.awayTeam ?? "away team"} at ${
              game.homeTeamName ?? game.homeTeam ?? "home team"
            }`
          : `Turn on game alerts for ${game.awayTeamName ?? game.awayTeam ?? "away team"} at ${
              game.homeTeamName ?? game.homeTeam ?? "home team"
            }`
      }
      className={cn(
        "gd-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen focus-visible:ring-offset-2 disabled:opacity-60",
        following && "gd-btn--primary",
        className,
      )}
    >
      {following ? (
        <Bell className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <BellOff className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      {following ? "Game alerts on" : "Game alerts"}
    </button>
  );
}

export default FollowLiveButton;
