import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { apiUrl } from "../lib/apiBase";
import { fetchWithRetry } from "../lib/http";
import {
  updateDecision,
  type AppUpdateNotice,
  type UpdateDecision,
} from "@shared/appUpdate";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const APP_VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";
const isNative = Capacitor.isNativePlatform();
const isAndroid = Capacitor.getPlatform() === "android";

/**
 * Show an update pop-up when the server says a newer version is available.
 * The app sends ?channel=beta. During beta the notice has no store links and
 * no mandatory update, so a TestFlight tester is never sent to an unavailable
 * public App Store page. A failed check never blocks the app.
 */
export default function UpdateDialog() {
  const [notice, setNotice] = useState<AppUpdateNotice | null>(null);
  const [decision, setDecision] = useState<UpdateDecision>("none");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (APP_VERSION === "dev" || APP_VERSION === "0.0.0") return;
    let cancelled = false;
    const platform = isAndroid ? "android" : isNative ? "ios" : "web";
    const url = apiUrl(
      `/api/app-version?channel=beta&platform=${platform}&version=${encodeURIComponent(APP_VERSION)}`,
    );

    fetchWithRetry(url, {
      cache: "no-store",
      attempts: 3,
      timeoutMs: 8_000,
      retryDelayMs: 1_500,
      maxDelayMs: 6_000,
      reportStatus: false,
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: AppUpdateNotice | null) => {
        if (cancelled || !data?.latestVersion) return;
        const nextDecision = updateDecision(APP_VERSION, data);
        if (nextDecision === "none") return;
        setNotice(data);
        setDecision(nextDecision);
        setOpen(true);
      })
      .catch(() => {
        // A failed check must never block the app.
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (!notice || decision === "none") return null;

  // Beta downloads only come from TestFlight or a beta invite. Never open a
  // public store page during beta, even if an old response had a link.
  const beta = notice.channel !== "public";
  const required = decision === "required" && !beta;
  const storeUrl = isAndroid ? notice.androidUrl : notice.iosUrl;
  const canOpenStore = !beta && isNative && Boolean(storeUrl);
  const canRefreshWeb = !beta && !isNative;

  const handleAction = () => {
    if (canOpenStore && storeUrl) {
      window.open(storeUrl, "_system");
      return;
    }
    if (canRefreshWeb) {
      window.location.reload();
      return;
    }
    setOpen(false);
  };

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !required) setOpen(false);
      }}
    >
      <AlertDialogContent className="max-w-[calc(100%-2rem)] rounded-2xl">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {required ? "Your app needs an update" : "Update available"}
          </AlertDialogTitle>
          <AlertDialogDescription className="space-y-2">
            <span className="block">{notice.message}</span>
            <span className="block text-xs">
              {beta
                ? `Installed version ${APP_VERSION}. TestFlight beta version ${notice.latestVersion}.`
                : `Installed version ${APP_VERSION}. Newest version ${notice.latestVersion}.`}
            </span>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          {!required && !beta && (
            <AlertDialogCancel onClick={() => setOpen(false)}>Not now</AlertDialogCancel>
          )}
          {canOpenStore || canRefreshWeb ? (
            <AlertDialogAction
              onClick={handleAction}
              className="bg-macgreenDark text-white hover:bg-macgreen"
            >
              {canRefreshWeb ? "Refresh" : "Update now"}
            </AlertDialogAction>
          ) : (
            <AlertDialogAction
              onClick={() => setOpen(false)}
              className="bg-macgreenDark text-white hover:bg-macgreen"
            >
              OK
            </AlertDialogAction>
          )}
          {!required && beta && canOpenStore && (
            <AlertDialogCancel onClick={() => setOpen(false)}>Not now</AlertDialogCancel>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
