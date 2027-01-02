import { useEffect, useState } from "react";
import { Bell, Clock, Filter, Trash2, Volume2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import LogoPlate from "@/components/LogoPlate";
import { useMacSchools } from "../hooks/useSchool";
import { useMacSports } from "../hooks/useMacSports";
import { useFollowing } from "../hooks/useFollowing";
import { useFavoriteSchoolId } from "../lib/favoriteSchool";
import { macSchools } from "../data/macSchools";
import { macSports } from "../data/macSports";
import { sportIcon } from "../data/sportIcons";
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_FREQUENCIES,
  NOTIFICATION_FREQUENCY_INFO,
  isValidClockTime,
  type NotificationCategory,
  type NotificationFrequency,
} from "@shared/notifications";
import {
  getNotificationPreferences,
  getServerNotificationPreferences,
  notificationScopeProblem,
  saveNotificationPreferences,
  useNotificationPreferences,
  type NotificationPreferences,
} from "../lib/notificationPreferences";
import {
  currentAlertSchools,
  disableGameAlerts,
  enableGameAlerts,
  getGameAlertState,
  sendTestAlert,
  syncNotificationPreferences,
  type GameAlertState,
} from "../lib/pushAlerts";

/**
 * Notification Preferences section in Settings.
 *
 * The master switch is the only control that asks the phone or browser for
 * notification permission. Every category can be adjusted before or after it
 * is on; while it is on, changes are saved locally at once and synced to the
 * server after a short pause. The theme and card styling match Settings.
 */
export default function NotificationPreferencesCard() {
  const prefs = useNotificationPreferences();
  const { data: schools } = useMacSchools();
  const { data: sports } = useMacSports();
  const { schools: followedSchools } = useFollowing();
  const favoriteSchoolId = useFavoriteSchoolId();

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
  const [showSchools, setShowSchools] = useState(false);

  const fullMembers = (schools && schools.length > 0 ? schools : macSchools).filter(
    (school) => !school.affiliate,
  );
  const allSports = sports && sports.length > 0 ? sports : macSports;
  const followedCount = new Set([
    ...followedSchools,
    ...(favoriteSchoolId ? [favoriteSchoolId] : []),
  ]).size;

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

  // Permission can change in phone or browser settings while the app is in
  // the background. Refresh when the reader returns and resync or withdraw
  // the server copy to match the new permission state.
  useEffect(() => {
    const refreshPermission = () => {
      if (document.visibilityState === "hidden") return;
      getGameAlertState()
        .then((state) => {
          setAlertState(state);
          if (getNotificationPreferences().enabled) void syncNotificationPreferences();
        })
        .catch(() => {});
    };
    document.addEventListener("visibilitychange", refreshPermission);
    window.addEventListener("focus", refreshPermission);
    return () => {
      document.removeEventListener("visibilitychange", refreshPermission);
      window.removeEventListener("focus", refreshPermission);
    };
  }, []);

  // Followed schools and the favorite are part of the server copy when the
  // reader keeps them in scope, so include them in the sync key.
  const syncKey = JSON.stringify({
    preferences: getServerNotificationPreferences(prefs),
    followed: [...followedSchools].sort(),
    favorite: favoriteSchoolId ?? "",
  });

  useEffect(() => {
    if (!alertState.enabled) return;
    const timer = window.setTimeout(() => {
      void syncNotificationPreferences();
    }, 700);
    return () => window.clearTimeout(timer);
  }, [syncKey, alertState.enabled]);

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

    const problem = notificationScopeProblem({ ...prefs, enabled: true });
    if (problem) {
      setAlertMessage(problem);
      return;
    }

    setAlertBusy(true);
    const result = await enableGameAlerts(currentAlertSchools());
    setAlertBusy(false);
    if (result.ok) {
      setAlertState((prev) => ({ ...prev, enabled: true, blocked: false }));
    } else {
      setAlertMessage(result.message ?? "Could not turn on notifications. Try again.");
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

  const update = (next: NotificationPreferences) => {
    saveNotificationPreferences(next);
    setAlertMessage(null);
  };

  const setCategory = (id: NotificationCategory, value: boolean) => {
    update({ ...prefs, categories: { ...prefs.categories, [id]: value } });
  };

  const updateScope = (patch: Partial<NotificationPreferences["scope"]>) => {
    update({ ...prefs, scope: { ...prefs.scope, ...patch } });
  };

  const toggleScopeSchool = (id: string) => {
    const schoolsInScope = prefs.scope.schools.includes(id)
      ? prefs.scope.schools.filter((value) => value !== id)
      : [...prefs.scope.schools, id];
    updateScope({ schools: schoolsInScope });
  };

  const toggleScopeSport = (id: string) => {
    if (prefs.scope.sports.length === 0) {
      updateScope({ sports: [id] });
      return;
    }
    const next = prefs.scope.sports.includes(id)
      ? prefs.scope.sports.filter((value) => value !== id)
      : [...prefs.scope.sports, id];
    // An empty pick list means all sports.
    updateScope({ sports: next });
  };

  const removeEvent = (gameId: string) => {
    updateScope({ events: prefs.scope.events.filter((value) => value !== gameId) });
  };

  const setFrequency = (frequency: NotificationFrequency) => {
    update({ ...prefs, frequency });
  };

  const setQuietTime = (field: "start" | "end", value: string) => {
    if (!isValidClockTime(value)) return;
    update({ ...prefs, quietHours: { ...prefs.quietHours, [field]: value } });
  };

  const selectedCategories = NOTIFICATION_CATEGORIES.filter(
    (category) => prefs.categories[category.id],
  ).length;
  const scopeProblem = alertState.enabled ? notificationScopeProblem(prefs) : null;

  return (
    <Card className="mb-4">
      <CardHeader className="pb-2">
        <CardTitle className="text-lg flex items-center gap-2">
          <Bell className="h-5 w-5" />
          Notifications
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-medium">Push notifications</p>
            <p className="text-sm text-muted-foreground">
              Get alerts for the teams, sports and games you choose. Off until you turn it on.
              Tap an alert to open the matching game, school or story.
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Before you turn this on: the app sends this device&apos;s notification delivery
              token or browser push address, its platform, a one-way subscription ID and the
              alert preferences you choose to our server. Turning notifications off removes that
              subscription from the server. No name, email or account is sent.
            </p>
          </div>
          <Switch
            checked={alertState.enabled}
            onCheckedChange={() => void handleAlertToggle()}
            disabled={alertBusy || !alertReady || !alertState.supported}
            aria-label="Push notifications"
          />
        </div>

        {!alertReady && <p className="text-sm text-muted-foreground">Checking notification permissions…</p>}
        {alertReady && !alertState.supported && (
          <p className="text-sm text-amber-700">
            Notifications are not available yet. The server push service is not configured.
          </p>
        )}
        {alertReady && alertState.supported && alertState.blocked && !alertState.enabled && (
          <p className="text-sm text-amber-700">
            Notifications are blocked. Turn them on in your phone or browser settings, then try
            again.
          </p>
        )}
        {alertMessage && (
          <p className="text-sm text-amber-700" role="status">
            {alertMessage}
          </p>
        )}
        {scopeProblem && (
          <p className="text-sm text-amber-700" role="status">
            {scopeProblem}
          </p>
        )}
        {alertState.enabled && (
          <p className="text-sm text-muted-foreground">
            On for {selectedCategories} {selectedCategories === 1 ? "type" : "types"} of alerts.
            Changes save on this device and sync automatically.
          </p>
        )}

        <div className="border-t pt-3">
          <h3 className="mb-2 text-sm font-black italic uppercase tracking-wide text-macnavy">
            What to send
          </h3>
          <p className="mb-2 text-xs text-muted-foreground">
            Each type can be turned on or off on its own. Newer alert types start off.
          </p>
          <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
            {NOTIFICATION_CATEGORIES.map((category, index) => (
              <div
                key={category.id}
                className={`flex items-start justify-between gap-3 px-3 py-2.5 ${
                  index > 0 ? "border-t border-gray-100" : ""
                }`}
              >
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                    {category.label}
                    {category.newIn210 && (
                      <span className="rounded-full bg-green-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-macgreenDark">
                        New
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-muted-foreground">{category.description}</p>
                </div>
                <Switch
                  checked={prefs.categories[category.id]}
                  onCheckedChange={(checked) => setCategory(category.id, checked)}
                  aria-label={category.label}
                />
              </div>
            ))}
          </div>
        </div>

        <div className="border-t pt-3">
          <h3 className="mb-2 flex items-center gap-1.5 text-sm font-black italic uppercase tracking-wide text-macnavy">
            <Filter className="h-4 w-4" aria-hidden="true" />
            Where to send it
          </h3>
          <div className="space-y-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">Followed and favorite schools</p>
                <p className="text-xs text-muted-foreground">
                  {followedCount > 0
                    ? `Use the ${followedCount} ${followedCount === 1 ? "school" : "schools"} in My Teams. Changes there stay in step.`
                    : "No schools followed yet. Pick schools under My Teams or choose schools below."}
                </p>
              </div>
              <Switch
                checked={prefs.scope.includeFollowed}
                onCheckedChange={(checked) => updateScope({ includeFollowed: checked })}
                aria-label="Followed and favorite schools"
              />
            </div>

            <div className="flex items-start justify-between gap-3 border-t border-gray-200 pt-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">Conference-wide coverage</p>
                <p className="text-xs text-muted-foreground">
                  Get alerts that involve any MAC school, not just the schools you pick.
                </p>
              </div>
              <Switch
                checked={prefs.scope.conferenceWide}
                onCheckedChange={(checked) => updateScope({ conferenceWide: checked })}
                aria-label="Conference-wide coverage"
              />
            </div>

            <div className="border-t border-gray-200 pt-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-medium">Specific schools</p>
                  <p className="text-xs text-muted-foreground">
                    {prefs.scope.schools.length > 0
                      ? `${prefs.scope.schools.length} selected in addition to followed teams.`
                      : "No extra schools selected."}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 shrink-0"
                  onClick={() => setShowSchools((shown) => !shown)}
                  aria-expanded={showSchools}
                >
                  {showSchools ? "Done" : "Pick schools"}
                </Button>
              </div>
              {showSchools && (
                <div className="grid grid-cols-2 gap-1.5">
                  {fullMembers.map((school) => {
                    const on = prefs.scope.schools.includes(school.id);
                    return (
                      <button
                        key={school.id}
                        type="button"
                        onClick={() => toggleScopeSchool(school.id)}
                        aria-pressed={on}
                        className="flex min-h-10 items-center gap-2 rounded-lg border-2 p-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen"
                        style={{
                          borderColor: on ? school.primaryColor : "#d5dde8",
                          backgroundColor: on ? `${school.primaryColor}10` : "white",
                        }}
                      >
                        <LogoPlate size="xs" src={school.logoUrl} teamName={school.name} />
                        <span className="min-w-0 flex-1 truncate text-xs font-semibold">
                          {school.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="border-t border-gray-200 pt-3">
              <p className="text-sm font-medium">Sports</p>
              <p className="mb-2 text-xs text-muted-foreground">
                {prefs.scope.sports.length === 0
                  ? "All sports are included. Pick sports to narrow alerts."
                  : `${prefs.scope.sports.length} ${prefs.scope.sports.length === 1 ? "sport" : "sports"} selected.`}
              </p>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => updateScope({ sports: [] })}
                  aria-pressed={prefs.scope.sports.length === 0}
                  className={`min-h-8 rounded-full border px-2.5 py-1 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen ${
                    prefs.scope.sports.length === 0
                      ? "border-macgreen bg-macgreen text-white"
                      : "border-gray-200 bg-white text-macnavy"
                  }`}
                >
                  All sports
                </button>
                {allSports.map((sport) => {
                  const on =
                    prefs.scope.sports.length > 0 && prefs.scope.sports.includes(sport.id);
                  return (
                    <button
                      key={sport.id}
                      type="button"
                      onClick={() => toggleScopeSport(sport.id)}
                      aria-pressed={on}
                      className={`flex min-h-8 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen ${
                        on
                          ? "border-macgreen bg-macgreen text-white"
                          : "border-gray-200 bg-white text-macnavy"
                      }`}
                    >
                      <span aria-hidden="true">{sportIcon(sport.id)}</span>
                      {sport.displayName || sport.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-gray-200 pt-3">
              <p className="text-sm font-medium">Specific games</p>
              <p className="mb-2 text-xs text-muted-foreground">
                Follow a game from its page or from Scores to add it here. These alerts work even
                if the school or sport is outside your other picks.
              </p>
              {prefs.scope.events.length === 0 ? (
                <p className="text-xs text-muted-foreground">No specific games followed yet.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {prefs.scope.events.map((gameId) => (
                    <span
                      key={gameId}
                      className="flex items-center gap-1 rounded-full border border-gray-200 bg-white py-0.5 pl-2.5 pr-1 text-xs font-medium"
                    >
                      <span className="max-w-[11rem] truncate">{gameId}</span>
                      <button
                        type="button"
                        onClick={() => removeEvent(gameId)}
                        aria-label={`Remove game ${gameId} from specific game alerts`}
                        className="hit-area rounded-full p-1 text-muted-foreground hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="border-t pt-3">
          <h3 className="mb-2 flex items-center gap-1.5 text-sm font-black italic uppercase tracking-wide text-macnavy">
            <Clock className="h-4 w-4" aria-hidden="true" />
            When and how often
          </h3>
          <div className="space-y-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
            <div>
              <p className="mb-1.5 text-sm font-medium">Notification frequency</p>
              <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Notification frequency">
                {NOTIFICATION_FREQUENCIES.map((frequency) => {
                  const info = NOTIFICATION_FREQUENCY_INFO[frequency];
                  const on = prefs.frequency === frequency;
                  return (
                    <button
                      key={frequency}
                      type="button"
                      onClick={() => setFrequency(frequency)}
                      aria-pressed={on}
                      title={info.description}
                      className={`min-h-9 rounded-lg border px-2 py-1.5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen ${
                        on
                          ? "border-macgreen bg-macgreen text-white"
                          : "border-gray-200 bg-white text-macnavy"
                      }`}
                    >
                      {info.label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-xs text-muted-foreground">
                {NOTIFICATION_FREQUENCY_INFO[prefs.frequency].description}
              </p>
            </div>

            <div className="border-t border-gray-200 pt-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">Quiet hours</p>
                  <p className="text-xs text-muted-foreground">
                    Pause alerts during this time. Alerts outside these hours arrive normally.
                  </p>
                </div>
                <Switch
                  checked={prefs.quietHours.enabled}
                  onCheckedChange={(checked) =>
                    update({ ...prefs, quietHours: { ...prefs.quietHours, enabled: checked } })
                  }
                  aria-label="Quiet hours"
                />
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <label className="text-xs font-medium text-gray-600">
                  Start
                  <input
                    type="time"
                    aria-label="Quiet hours start"
                    value={prefs.quietHours.start}
                    disabled={!prefs.quietHours.enabled}
                    onChange={(event) => setQuietTime("start", event.target.value)}
                    className="mt-1 min-h-9 w-full rounded-lg border border-gray-300 bg-white px-2 text-sm text-gray-900 disabled:opacity-60"
                  />
                </label>
                <label className="text-xs font-medium text-gray-600">
                  End
                  <input
                    type="time"
                    aria-label="Quiet hours end"
                    value={prefs.quietHours.end}
                    disabled={!prefs.quietHours.enabled}
                    onChange={(event) => setQuietTime("end", event.target.value)}
                    className="mt-1 min-h-9 w-full rounded-lg border border-gray-300 bg-white px-2 text-sm text-gray-900 disabled:opacity-60"
                  />
                </label>
              </div>
              <p className="mt-1.5 text-[11px] text-muted-foreground">
                Times use this device&apos;s time zone ({prefs.quietHours.timeZone}).
              </p>
            </div>
          </div>
        </div>

        <div className="border-t pt-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 font-medium">
                <Volume2 className="h-4 w-4" aria-hidden="true" />
                Send test alert
              </p>
              <p className="text-sm text-muted-foreground">
                {alertState.enabled
                  ? "Sends an alert to this device now. It opens a real game with a radio stream."
                  : "Turn on push notifications to send a test."}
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
  );
}
