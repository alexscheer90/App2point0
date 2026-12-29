import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { apiUrl } from "../lib/apiBase";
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
 * Show an update pop-up when a newer app version is out. The server returns
 * the newest version at /api/app-version. When the server asks for a required
 * update, the pop-up has no "Not now" button.
 */
export default function UpdateDialog() {
  const [notice, setNotice] = useState<AppUpdateNotice | null>(null);
  const [decision, setDecision] = useState<UpdateDecision>("none");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (APP_VERSION === "dev" || APP_VERSION === "0.0.0") return;
    let cancelled = false;

    fetch(apiUrl("/api/app-version"), { cache: "no-store" })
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

  const required = decision === "required";

  const openStore = () => {
    if (!isNative) {
      window.location.reload();
      return;
    }
    const url = isAndroid ? notice.androidUrl : notice.iosUrl;
    window.open(url, "_system");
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
              Installed version {APP_VERSION}. Newest version {notice.latestVersion}.
            </span>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          {!required && (
            <AlertDialogCancel onClick={() => setOpen(false)}>Not now</AlertDialogCancel>
          )}
          <AlertDialogAction
            onClick={openStore}
            className="bg-macgreenDark text-white hover:bg-macgreen"
          >
            {isNative ? "Update now" : "Refresh"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
