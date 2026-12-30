import { useCallback, useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { apiUrl } from "../lib/apiBase";
import { fetchWithRetry } from "../lib/http";
import {
  isAllowedTesterUrl,
  updateDecision,
  type AppUpdateNotice,
  type UpdateDecision,
  type UpdatePlatform,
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
const RAW_APP_BUILD = __APP_BUILD__ || "";
/**
 * Marker compiled into the web bundle so release checks can prove the
 * embedded frontend build number matches the signed app's build number.
 * Vite replaces __APP_BUILD__ at build time, so this becomes one literal.
 */
export const APP_BUILD_TAG = "mobile-maction-build:" + (__APP_BUILD__ || "");
const APP_BUILD = /^\d+$/.test(RAW_APP_BUILD.trim())
  ? Number(RAW_APP_BUILD.trim())
  : null;
const isNative = Capacitor.isNativePlatform();
const platform: UpdatePlatform = Capacitor.getPlatform() === "android"
  ? "android"
  : Capacitor.getPlatform() === "ios"
    ? "ios"
    : "web";
/** Check again when the app returns from a long time in the background. */
const RECHECK_AFTER_MS = 15 * 60 * 1000;

/**
 * Show an update notice when the server says a newer version or build is
 * available to this audience.
 *
 * - Beta (TestFlight / Google Play testing): no mandatory update and no public
 *   store link. If a valid testing invite URL is configured, the dialog opens
 *   that. Otherwise it has only OK.
 * - Public store: shows the store action on a phone and Refresh on the web.
 * - A failed or unavailable version endpoint never blocks the app.
 * - The check runs again when the app returns to the foreground after at
 *   least 15 minutes in the background.
 */
export default function UpdateDialog() {
  const [notice, setNotice] = useState<AppUpdateNotice | null>(null);
  const [decision, setDecision] = useState<UpdateDecision>("none");
  const [open, setOpen] = useState(false);
  const requestIdRef = useRef(0);
  const lastCheckRef = useRef(0);
  const dismissedKeyRef = useRef<string | null>(null);

  const noticeKey = (data: AppUpdateNotice) =>
    `${data.latestVersion ?? ""}:${data.latestBuild ?? ""}:${data.channel}`;

  const checkForUpdate = useCallback(async () => {
    if (APP_VERSION === "dev" || APP_VERSION === "0.0.0") return;
    const requestId = ++requestIdRef.current;
    lastCheckRef.current = Date.now();

    const params = new URLSearchParams({
      channel: "beta",
      platform,
      version: APP_VERSION,
    });
    if (APP_BUILD !== null) params.set("build", String(APP_BUILD));

    try {
      const response = await fetchWithRetry(apiUrl(`/api/app-version?${params.toString()}`), {
        cache: "no-store",
        attempts: 3,
        timeoutMs: 8_000,
        retryDelayMs: 1_500,
        maxDelayMs: 6_000,
        reportStatus: false,
      });
      if (!response.ok) return;
      const data = (await response.json()) as AppUpdateNotice | null;
      if (requestId !== requestIdRef.current || !data?.latestVersion) return;
      // A web beta has no separate build to install; the server returns null.
      if (data.channel !== "public" && !isNative) return;
      const nextDecision = updateDecision(APP_VERSION, data, APP_BUILD);
      if (nextDecision === "none") return;
      if (
        nextDecision === "optional" &&
        dismissedKeyRef.current === noticeKey(data)
      ) {
        return;
      }
      setNotice(data);
      setDecision(nextDecision);
      setOpen(true);
    } catch {
      // A failed check must never block the app.
    }
  }, []);

  useEffect(() => {
    if (APP_VERSION === "dev" || APP_VERSION === "0.0.0") return;
    void checkForUpdate();

    const checkOnReturn = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastCheckRef.current < RECHECK_AFTER_MS) return;
      void checkForUpdate();
    };
    document.addEventListener("visibilitychange", checkOnReturn);
    window.addEventListener("focus", checkOnReturn);
    return () => {
      requestIdRef.current += 1;
      document.removeEventListener("visibilitychange", checkOnReturn);
      window.removeEventListener("focus", checkOnReturn);
    };
  }, [checkForUpdate]);

  if (!notice || decision === "none") return null;

  // Beta downloads only come from TestFlight or Play testing. Never open a
  // public store page during beta, even if an old response had a link.
  const beta = notice.channel !== "public";
  if (beta && !isNative) return null;
  const required = decision === "required" && !beta;
  const storeUrl =
    !beta && isNative
      ? platform === "android"
        ? notice.androidUrl
        : notice.iosUrl
      : null;
  const canOpenStore = !beta && isNative && Boolean(storeUrl);
  const canRefreshWeb = !beta && !isNative;
  const testerUrl =
    beta &&
    isNative &&
    notice.testerUrl &&
    isAllowedTesterUrl(notice.testerUrl, platform)
      ? notice.testerUrl
      : null;
  const canOpenTester = Boolean(testerUrl);
  const buildText =
    notice.latestBuild !== null ? ` (build ${notice.latestBuild})` : "";
  const installedBuildText = APP_BUILD !== null ? ` (build ${APP_BUILD})` : "";
  const betaProgram = platform === "android" ? "Google Play testing" : "TestFlight";

  const dismiss = () => {
    dismissedKeyRef.current = noticeKey(notice);
    setOpen(false);
  };

  const handleAction = () => {
    if (canOpenTester && testerUrl) {
      window.open(testerUrl, "_system");
      setOpen(false);
      return;
    }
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
        if (next) {
          setOpen(true);
        } else if (!required) {
          dismiss();
        }
      }}
    >
      <AlertDialogContent className="max-w-[calc(100%-2rem)] rounded-2xl">
        <span data-app-build={APP_BUILD_TAG} className="hidden" aria-hidden="true" />
        <AlertDialogHeader>
          <AlertDialogTitle>
            {required ? "Your app needs an update" : beta ? "Beta update available" : "Update available"}
          </AlertDialogTitle>
          <AlertDialogDescription className="space-y-2">
            <span className="block">{notice.message}</span>
            <span className="block text-xs">
              {beta
                ? `Installed version ${APP_VERSION}${installedBuildText}. ${betaProgram} build ${notice.latestVersion}${buildText}.`
                : `Installed version ${APP_VERSION}${installedBuildText}. Newest version ${notice.latestVersion}${buildText}.`}
            </span>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          {!required && !beta && (
            <AlertDialogCancel onClick={dismiss}>Not now</AlertDialogCancel>
          )}
          {canOpenStore || canRefreshWeb || canOpenTester ? (
            <AlertDialogAction
              onClick={handleAction}
              className="bg-macgreenDark text-white hover:bg-macgreen"
            >
              {canOpenTester
                ? platform === "android"
                  ? "Open Play testing"
                  : "Open TestFlight"
                : canRefreshWeb
                  ? "Refresh"
                  : "Update now"}
            </AlertDialogAction>
          ) : (
            <AlertDialogAction
              onClick={() => setOpen(false)}
              className="bg-macgreenDark text-white hover:bg-macgreen"
            >
              OK
            </AlertDialogAction>
          )}
          {!required && beta && canOpenTester && (
            <AlertDialogCancel onClick={dismiss}>Not now</AlertDialogCancel>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
