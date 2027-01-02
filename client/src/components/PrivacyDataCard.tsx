import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Shield, Trash2, RefreshCw, Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { DEFAULT_SUPPORT_EMAIL } from "@shared/legal";
import {
  getBetaConsent,
  setBetaConsent,
  betaConsentNeedsRenewal,
} from "../lib/betaMonitoring";
import {
  getSecurityReportConsent,
  setSecurityReportConsent,
  securityConsentNeedsRenewal,
} from "../lib/securityChecks";
import {
  clearCachedContent,
  listLocalPreferenceCategories,
  requestServerDeletion,
  resetPersonalizationPreferences,
  type LocalPreferenceCategory,
} from "../lib/privacyControls";
import { getLiveActivityRecords, stopFollowingGame, stopAllFollowingGames, useLiveActivityRecords } from "../lib/liveActivities";

const SUPPORT_EMAIL =
  (import.meta.env.VITE_SUPPORT_EMAIL ?? "").trim() || DEFAULT_SUPPORT_EMAIL;

export default function PrivacyDataCard() {
  const { toast } = useToast();
  const [betaConsent, setBetaConsentState] = useState(() => getBetaConsent());
  const [securityConsent, setSecurityConsentState] = useState(() => getSecurityReportConsent());
  const [categories, setCategories] = useState<LocalPreferenceCategory[]>(() => listLocalPreferenceCategories());
  const [deleting, setDeleting] = useState(false);
  const [deletionMessage, setDeletionMessage] = useState<string | null>(null);
  const liveRecords = useLiveActivityRecords();

  const refreshCategories = () => setCategories(listLocalPreferenceCategories());

  const handleBeta = (enabled: boolean) => {
    setBetaConsent(enabled);
    setBetaConsentState(enabled);
    refreshCategories();
  };

  const handleSecurity = (enabled: boolean) => {
    setSecurityReportConsent(enabled);
    setSecurityConsentState(enabled);
    refreshCategories();
  };

  const handleClearCache = () => {
    const removed = clearCachedContent();
    refreshCategories();
    toast({
      title: "Cached athletic content cleared",
      description: `${removed} saved item${removed === 1 ? "" : "s"} removed. Your teams and preferences were not changed.`,
    });
  };

  const handleResetPersonalization = () => {
    if (!window.confirm("Reset favorite school, followed teams, team filter and bottom bar shortcuts? Notification subscriptions and consents are kept.")) {
      return;
    }
    resetPersonalizationPreferences();
    refreshCategories();
    toast({
      title: "Personalization reset",
      description: "Favorite school, followed teams, filter and shortcuts were reset. Server data was not changed.",
    });
  };

  const handleDeleteServerData = async () => {
    if (!window.confirm("Delete eligible server-held data for this installation? This cannot be undone.")) {
      return;
    }
    setDeleting(true);
    setDeletionMessage(null);
    const result = await requestServerDeletion();
    setDeleting(false);
    if (result.status === "deleted") {
      const removed = result.deleted;
      const summary = `Removed ${removed.pushSubscriptions} subscription(s), ${removed.liveActivities} Live Activity registration(s), ${removed.betaUsageRows} beta usage row(s) and ${removed.securityFlags} security report(s).`;
      setDeletionMessage(summary);
      refreshCategories();
      toast({ title: "Server data deleted", description: summary });
    } else {
      setDeletionMessage(result.message);
      toast({ title: result.status === "pending" ? "Deletion pending" : "Deletion unavailable", description: result.message });
    }
  };

  const handleStopLive = async (activityId: string) => {
    await stopFollowingGame(activityId);
    refreshCategories();
  };

  const handleStopAllLive = async () => {
    await stopAllFollowingGames();
    refreshCategories();
  };

  return (
    <Card className="mb-4">
      <CardHeader className="pb-2">
        <CardTitle className="text-lg flex items-center gap-2">
          <Shield className="h-5 w-5" />
          Privacy &amp; Data
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/legal">Privacy Policy</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/legal">Terms of Use</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <a href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Mobile MACtion privacy request")}`}>
              Contact Privacy Support
            </a>
          </Button>
        </div>

        <div className="space-y-2">
          <p className="font-medium">Optional beta diagnostics</p>
          <p className="text-sm text-muted-foreground">
            Off by default. When on, the app sends a random beta ID kept only as a one-way hash on the server, your platform, app version, a broad screen category and redacted error details. No name, email, phone ID or advertising ID is sent. Turn it off to delete the beta ID from this device and remove queued reports.
          </p>
          {betaConsentNeedsRenewal() && (
            <p className="text-xs text-amber-700">
              The disclosure changed since you opted in. Turn this off and on again to renew consent.
            </p>
          )}
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm">Share optional beta diagnostics</span>
            <Switch
              checked={betaConsent}
              onCheckedChange={handleBeta}
              aria-label="Share optional beta diagnostics"
            />
          </div>
        </div>

        <div className="space-y-2 border-t pt-4">
          <p className="font-medium">Optional device security reports</p>
          <p className="text-sm text-muted-foreground">
            Off by default. The phone apps still check on the device for jailbreak, root and debugger signs; nothing leaves the device unless you turn this on. When on, a failed check sends a one-way installation identifier, platform, check name, app version, build type and time. Reports are kept up to 30 days.
          </p>
          {securityConsentNeedsRenewal() && (
            <p className="text-xs text-amber-700">
              The disclosure changed since you opted in. Turn this off and on again to renew consent.
            </p>
          )}
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm">Share optional device security reports</span>
            <Switch
              checked={securityConsent}
              onCheckedChange={handleSecurity}
              aria-label="Share optional device security reports"
            />
          </div>
        </div>

        <div className="space-y-2 border-t pt-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="font-medium">Followed Live Activities</p>
              <p className="text-sm text-muted-foreground">
                {liveRecords.length === 0
                  ? "No games are being followed live on this device."
                  : `${liveRecords.length} game${liveRecords.length === 1 ? "" : "s"} followed live. Each stores a local activity credential.`}
              </p>
            </div>
            {liveRecords.length > 0 && (
              <Button variant="outline" size="sm" onClick={() => void handleStopAllLive()}>
                Stop all
              </Button>
            )}
          </div>
          {liveRecords.length > 0 && (
            <ul className="space-y-2">
              {liveRecords.map((record) => (
                <li key={record.activityId} className="flex items-center justify-between gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm">
                  <span className="min-w-0 truncate">{record.gameId}</span>
                  <Button variant="ghost" size="sm" onClick={() => void handleStopLive(record.activityId)}>
                    <Bell className="h-4 w-4" />
                    Stop
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-2 border-t pt-4">
          <p className="font-medium">Locally stored preference categories</p>
          <p className="text-sm text-muted-foreground">
            These values stay on this device. Clearing them does not delete server-held data.
          </p>
          <ul className="space-y-1 text-xs text-muted-foreground">
            {categories.map((category) => (
              <li key={category.key} className="flex items-start justify-between gap-2">
                <span className="font-medium text-macnavy">{category.label}</span>
                <span className="text-right">{category.detail}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-2 border-t pt-4">
          <p className="font-medium">Local actions</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" className="whitespace-normal text-left" onClick={handleClearCache}>
              <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
              Clear cached athletic content
            </Button>
            <Button variant="outline" size="sm" className="whitespace-normal text-left" onClick={handleResetPersonalization}>
              Reset personalization preferences
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Clearing cached content removes saved scores, schedules and news. Resetting personalization removes favorite school, followed teams, team filter and bottom bar shortcuts. Neither changes server data or consents.
          </p>
        </div>

        <div className="space-y-2 border-t pt-4">
          <p className="font-medium">Server-held data for this installation</p>
          <p className="text-sm text-muted-foreground">
            Send your device-held installation credential over HTTPS to remove push subscriptions, Live Activity registrations, beta usage rows and security reports tied to this installation. Crash reports and feedback hold no installation ID and cannot be matched to one installation. Clearing local data alone does not delete server data.
          </p>
          <Button variant="destructive" size="sm" className="max-w-full whitespace-normal text-left" onClick={() => void handleDeleteServerData()} disabled={deleting}>
            <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            {deleting ? "Deleting..." : "Delete eligible server-held data"}
          </Button>
          {deletionMessage && (
            <p className="text-xs text-muted-foreground" role="status">
              {deletionMessage}
            </p>
          )}
        </div>

        <div className="space-y-2 border-t pt-4">
          <p className="font-medium">Notification preferences</p>
          <p className="text-sm text-muted-foreground">
            Alert types, teams, games, frequency and quiet hours are managed in the Notification Preferences card above. Turning notifications off removes the subscription from the server when it is reachable.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

