import { useEffect, useState } from "react";
import LogoPlate from "@/components/LogoPlate";
import PageHero from "../components/PageHero";
import { Capacitor } from "@capacitor/core";
import { Link } from "wouter";
import { Bell, Database, LayoutGrid, MessageSquare, Star, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import FollowingEditDialog from "@/components/FollowingEditDialog";
import BottomTabsDialog from "@/components/BottomTabsDialog";
import BackLink from "../components/BackLink";
import { useFollowing } from "../hooks/useFollowing";
import { useMacSchools } from "../hooks/useSchool";
import { useMacSports } from "../hooks/useMacSports";
import { sportIcon } from "../data/sportIcons";
import { setFavoriteSchool, useFavoriteSchoolId } from "../lib/favoriteSchool";
import { useBottomTabs } from "../lib/bottomTabs";
import { DEFAULT_SUPPORT_EMAIL } from "@shared/legal";
import { formatDataUpdateTime } from "@shared/statPresentation";
import { apiUrl } from "../lib/apiBase";
import { buildFeedbackMailto } from "../lib/bugReport";
import {
  getBetaConsent,
  setBetaConsent,
  submitBetaFeedback,
} from "../lib/betaMonitoring";
import {
  currentAlertSchools,
  disableGameAlerts,
  enableGameAlerts,
  getGameAlertState,
  sendTestAlert,
  syncGameAlertFollows,
  type GameAlertState,
} from "../lib/pushAlerts";

const APP_VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";
const SUPPORT_EMAIL =
  (import.meta.env.VITE_SUPPORT_EMAIL ?? "").trim() || DEFAULT_SUPPORT_EMAIL;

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

const SettingsPage = () => {
  const [showTeamsModal, setShowTeamsModal] = useState(false);
  const [showBottomTabs, setShowBottomTabs] = useState(false);
  const [alertState, setAlertState] = useState<GameAlertState>({
    enabled: false,
    supported: true,
    blocked: false,
  });
  const [alertReady, setAlertReady] = useState(false);
  const [alertBusy, setAlertBusy] = useState(false);
  const [alertMessage, setAlertMessage] = useState<string | null>(null);
  const [testBusy, setTestBusy] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [betaConsent, setBetaConsentState] = useState(() => getBetaConsent());
  const [feedbackText, setFeedbackText] = useState("");
  const [feedbackBusy, setFeedbackBusy] = useState(false);
  const [feedbackResult, setFeedbackResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [sourceStatus, setSourceStatus] = useState<SourceStatus | null>(null);
  const [sourceStatusError, setSourceStatusError] = useState(false);

  const {
    filterOn,
    toggleFilter,
    schools: followedSchools,
    sports: followedSports,
    toggleSchool,
    toggleSport,
  } = useFollowing();
  const { data: schools } = useMacSchools();
  const { data: sports } = useMacSports();

  const favoriteSchoolId = useFavoriteSchoolId();
  const { tabs: bottomTabs } = useBottomTabs();

  // The favorite school is one of your teams. If it was picked before the two
  // lists were combined, add it to the followed schools once.
  useEffect(() => {
    if (favoriteSchoolId && !followedSchools.includes(favoriteSchoolId)) {
      toggleSchool(favoriteSchoolId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [favoriteSchoolId, followedSchools]);

  const favoriteSchool = favoriteSchoolId
    ? (schools ?? []).find((school) => school.id === favoriteSchoolId) ?? null
    : null;

  const followedSchoolChips = followedSchools
    .map((id) => (schools ?? []).find((school) => school.id === id))
    .filter((school): school is NonNullable<typeof school> => Boolean(school));

  // Show the favorite school first, then the other followed schools.
  const schoolChips = favoriteSchool
    ? [favoriteSchool, ...followedSchoolChips.filter((school) => school.id !== favoriteSchool.id)]
    : followedSchoolChips;

  const sportChips = followedSports
    .map((id) => (sports ?? []).find((sport) => sport.id === id))
    .filter((sport): sport is NonNullable<typeof sport> => Boolean(sport));

  const total =
    new Set([...followedSchools, ...(favoriteSchoolId ? [favoriteSchoolId] : [])]).size +
    followedSports.length;

  // Read the real alert state from the browser or phone (permission and live
  // subscription) when Settings opens.
  useEffect(() => {
    let active = true;
    getGameAlertState()
      .then((state) => {
        if (active) setAlertState(state);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setAlertReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // Feed health and player data timestamps for the Data Sources card.
  useEffect(() => {
    let active = true;
    fetch(apiUrl("/api/status"))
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
  }, []);

  const alertSchoolKey = [...followedSchools, favoriteSchoolId ?? ""].sort().join(",");

  // A change to the followed schools must reach the server for readers who
  // already have alerts on.
  useEffect(() => {
    if (!alertState.enabled) return;
    void syncGameAlertFollows(currentAlertSchools());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alertSchoolKey, alertState.enabled]);

  const handleAlertToggle = async () => {
    if (alertBusy) return;
    setAlertMessage(null);
    setTestResult(null);

    if (alertState.enabled) {
      setAlertBusy(true);
      await disableGameAlerts();
      setAlertState((prev) => ({ ...prev, enabled: false }));
      setAlertBusy(false);
      return;
    }

    const schoolsToAlert = currentAlertSchools();
    if (schoolsToAlert.length === 0) {
      setAlertMessage("Follow a school first.");
      return;
    }

    setAlertBusy(true);
    const result = await enableGameAlerts(schoolsToAlert);
    setAlertBusy(false);
    if (result.ok) {
      setAlertState((prev) => ({ ...prev, enabled: true, blocked: false }));
    } else {
      setAlertMessage(result.message ?? "Could not turn on alerts. Try again.");
    }

    try {
      setAlertState(await getGameAlertState());
    } catch {
      // Keep the state from the action above.
    }
  };

  const handleSendTest = async () => {
    if (testBusy) return;
    setTestResult(null);
    setTestBusy(true);
    const result = await sendTestAlert();
    setTestBusy(false);
    setTestResult(
      result.ok
        ? {
            ok: true,
            text: "Test alert sent. Tap it to open the game and start the radio call.",
          }
        : { ok: false, text: result.message ?? "Could not send the test alert. Try again." },
    );
  };

  const removeSchool = (schoolId: string) => {
    if (favoriteSchoolId === schoolId) setFavoriteSchool(null);
    if (followedSchools.includes(schoolId)) toggleSchool(schoolId);
  };

  const handleBetaConsent = (enabled: boolean) => {
    setBetaConsent(enabled);
    setBetaConsentState(enabled);
  };

  const handleBetaFeedback = async () => {
    if (feedbackBusy || !feedbackText.trim()) return;
    setFeedbackBusy(true);
    setFeedbackResult(null);
    const result = await submitBetaFeedback(feedbackText);
    setFeedbackBusy(false);
    if (result.ok) {
      setFeedbackText("");
      setFeedbackResult({ ok: true, text: "Thank you. Your beta feedback was sent." });
    } else {
      setFeedbackResult({ ok: false, text: result.error ?? "Could not send feedback. Try again." });
    }
  };

  return (
    <div className="pb-6">
      <PageHero
        kicker="Make it yours"
        title="Settings"
        subtitle="Pick your favorite school, follow teams and set alerts. No account is needed."
        watermark="SETTINGS"
      />
      <div className="p-4">
      <BackLink />

      <Card className="mb-4">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between gap-3">
            <CardTitle className="text-lg flex items-center gap-2">
              <Users className="h-5 w-5" />
              My Teams
            </CardTitle>
            <Button variant="outline" size="sm" onClick={() => setShowTeamsModal(true)}>
              Edit teams
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2 rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs text-gray-600">
            <p>
              <span className="inline-flex items-center gap-1 font-semibold text-macnavy">
                <Star
                  size={12}
                  className="fill-current text-macgreen"
                  aria-hidden="true"
                />
                Favorite school
              </span>{" "}
              is one school. It leads Today and stands out in Scores, Standings and News.
            </p>
            <p>
              <span className="font-semibold text-macnavy">Followed teams</span> can be several
              schools and sports. They get game alerts and are used by the optional "Show only my
              teams" filter. A favorite school is also followed.
            </p>
          </div>

          {total === 0 ? (
            <p className="text-sm text-muted-foreground">
              No teams picked yet. Tap Edit teams to pick schools and sports.
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              {schoolChips.map((school) => (
                <span
                  key={`school-${school.id}`}
                  className="flex items-center gap-1 rounded-full border pl-1 pr-1.5 py-0.5 text-xs"
                  style={{ borderColor: `${school.primaryColor}66`, backgroundColor: `${school.primaryColor}0F` }}
                >
                  <LogoPlate size="xs" src={school.logoUrl} teamName={school.name} />
                  {school.id === favoriteSchoolId && (
                    <Star
                      role="img"
                      aria-label="Favorite school"
                      className="h-3 w-3 shrink-0 fill-current text-macgreen"
                    />
                  )}
                  <span className="max-w-[9rem] truncate">{school.name}</span>
                  <button
                    type="button"
                    onClick={() => removeSchool(school.id)}
                    aria-label={`Remove ${school.name} from my teams`}
                    className="rounded-full p-0.5 text-muted-foreground hover:bg-black/5"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}

              {sportChips.map((sport) => (
                <span
                  key={`sport-${sport.id}`}
                  className="flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-xs"
                  style={{ borderColor: "rgb(var(--mac-green-rgb) / 0.4)", backgroundColor: "var(--team-wash)" }}
                >
                  <span aria-hidden="true">{sportIcon(sport.id)}</span>
                  <span className="max-w-[9rem] truncate">{sport.displayName || sport.name}</span>
                  <button
                    type="button"
                    onClick={() => toggleSport(sport.id)}
                    aria-label={`Remove ${sport.displayName || sport.name} from my teams`}
                    className="rounded-full p-0.5 text-muted-foreground hover:bg-black/5"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="border-t pt-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium">Show only my teams</p>
                <p className="text-sm text-muted-foreground">
                  {total === 0
                    ? "Pick teams to turn this on."
                    : "Leave it off to see the whole conference. Turn it on to show only your followed teams in Scores and News."}
                </p>
              </div>
              <Switch
                checked={filterOn && total > 0}
                onCheckedChange={() => toggleFilter()}
                disabled={total === 0}
                aria-label="Show only my teams"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="mb-4">
        <CardHeader className="pb-2">
          <CardTitle className="text-lg flex items-center gap-2">
            <Bell className="h-5 w-5" />
            Game Alerts
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-medium">Game-start alerts</p>
              <p className="text-sm text-muted-foreground">
                Get an alert when a school you follow starts a football, men's or women's
                basketball, baseball or softball game. Tap the alert to open the game and start
                the radio call.
              </p>
            </div>
            <Switch
              checked={alertState.enabled}
              onCheckedChange={() => void handleAlertToggle()}
              disabled={
                alertBusy ||
                !alertReady ||
                !alertState.supported ||
                (!alertState.enabled && schoolChips.length === 0)
              }
              aria-label="Game-start alerts"
            />
          </div>

          {alertReady && !alertState.supported && (
            <p className="text-sm text-amber-700">
              Alerts are not available for this app build yet.
            </p>
          )}
          {alertReady && alertState.supported && alertState.blocked && !alertState.enabled && (
            <p className="text-sm text-amber-700">
              Notifications are blocked. Turn them on in your phone or browser settings, then
              try again.
            </p>
          )}
          {alertReady &&
            alertState.supported &&
            schoolChips.length === 0 &&
            !alertState.enabled && (
              <p className="text-sm text-muted-foreground">
                Follow a school first. Alerts use the schools in My Teams.
              </p>
            )}
          {alertMessage && (
            <p className="text-sm text-amber-700" role="status">
              {alertMessage}
            </p>
          )}
          {alertState.enabled && schoolChips.length === 0 && (
            <p className="text-sm text-amber-700">
              Follow a school to start getting alerts.
            </p>
          )}
          {alertState.enabled && schoolChips.length > 0 && (
            <p className="text-sm text-muted-foreground">
              On for the schools you follow. Radio plays in the app when a stream is ready.
            </p>
          )}

          <div className="border-t pt-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium">Send test alert</p>
                <p className="text-sm text-muted-foreground">
                  {alertState.enabled
                    ? "Sends an alert to this device now. It opens a game with a radio stream."
                    : "Turn on game-start alerts to send a test."}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="shrink-0"
                onClick={() => void handleSendTest()}
                disabled={!alertReady || !alertState.enabled || alertBusy || testBusy}
              >
                {testBusy ? "Sending…" : "Send test alert"}
              </Button>
            </div>
            {testResult && (
              <p
                className={`mt-2 text-sm ${testResult.ok ? "text-green-700" : "text-amber-700"}`}
                role="status"
              >
                {testResult.text}
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      <Card className="mb-4">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between gap-3">
            <CardTitle className="text-lg flex items-center gap-2">
              <LayoutGrid className="h-5 w-5" />
              Bottom Bar
            </CardTitle>
            <Button
              variant="outline"
              size="sm"
              className="shrink-0"
              onClick={() => setShowBottomTabs(true)}
              aria-label="Edit bottom bar"
            >
              Edit
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Pick the four shortcuts shown at the bottom of the app. More stays on the right for
            every other section.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {bottomTabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <span
                  key={tab.id}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs font-medium text-macnavy"
                >
                  <Icon className="h-3.5 w-3.5 text-gray-500" aria-hidden="true" />
                  {tab.name}
                </span>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Card className="mb-4">
        <CardHeader className="pb-2">
          <CardTitle className="text-lg flex items-center gap-2">
            <Database className="h-5 w-5" />
            Data Sources
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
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
                  School rosters and cumulative statistics pages, MAC standings, and school-published
                  wrestling and tennis statistics. A failed refresh keeps the last verified numbers.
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
                        <p>Last attempt: {formatDataUpdateTime(feed.lastAttemptAt) || "not recorded"}</p>
                        <p>Last success: {formatDataUpdateTime(feed.lastSuccessAt) || "not recorded"}</p>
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
        </CardContent>
      </Card>

      <Card className="mb-4">
        <CardHeader className="pb-2">
          <CardTitle className="text-lg flex items-center gap-2">
            <MessageSquare className="h-5 w-5" />
            Beta Program
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-medium">Share anonymous beta diagnostics</p>
              <p className="text-sm text-muted-foreground">
                Off by default. When on, the app sends a random beta ID (kept only as a one-way
                hash on the server), your platform, app version, a broad screen category and error
                details. This helps count active beta users, see which features are used and fix
                crashes. No name, email, phone ID or advertising ID is sent. Turn it off to
                delete the beta ID from this device.
              </p>
            </div>
            <Switch
              checked={betaConsent}
              onCheckedChange={handleBetaConsent}
              aria-label="Share anonymous beta diagnostics"
            />
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Read the details in{" "}
            <Link href="/legal" className="font-medium text-macnavy underline">
              Privacy &amp; Support
            </Link>
            .
          </p>

          <div className="border-t pt-4">
            <label htmlFor="beta-feedback" className="font-medium">
              Send beta feedback
            </label>
            <p className="mt-1 text-sm text-muted-foreground">
              Tell us what broke or what would help. Your message is stored on our server with
              your platform, app version and screen category. Please do not include personal
              information.
            </p>
            <textarea
              id="beta-feedback"
              value={feedbackText}
              onChange={(event) => setFeedbackText(event.target.value)}
              rows={3}
              maxLength={2000}
              placeholder="What happened?"
              className="mt-2 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-macnavy focus:outline-none focus:ring-2 focus:ring-macnavy/20"
            />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                onClick={() => void handleBetaFeedback()}
                disabled={feedbackBusy || !feedbackText.trim()}
              >
                {feedbackBusy ? "Sending…" : "Submit feedback"}
              </Button>
              {feedbackResult && (
                <p
                  className={`text-sm ${feedbackResult.ok ? "text-green-700" : "text-amber-700"}`}
                  role="status"
                >
                  {feedbackResult.text}
                </p>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-lg">About</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div>
            <p className="font-medium">Mobile MACtion</p>
            <p className="text-sm text-muted-foreground">Version {APP_VERSION}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <a
                href={buildFeedbackMailto({
                  email: SUPPORT_EMAIL,
                  version: APP_VERSION,
                  platform: Capacitor.getPlatform(),
                  pathname:
                    typeof window !== "undefined" ? window.location.pathname : undefined,
                  viewport:
                    typeof window !== "undefined"
                      ? `${window.innerWidth}x${window.innerHeight}`
                      : undefined,
                })}
              >
                Send feedback
              </a>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/legal">Privacy &amp; Support</Link>
            </Button>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Send feedback opens your email app with the app version, platform and screen size
            filled in. You can edit or remove them before you send.
          </p>
        </CardContent>
      </Card>

      <FollowingEditDialog open={showTeamsModal} onOpenChange={setShowTeamsModal} />
      <BottomTabsDialog open={showBottomTabs} onOpenChange={setShowBottomTabs} />
      </div>
    </div>
  );
};

export default SettingsPage;
