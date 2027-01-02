import { useEffect, useState, useSyncExternalStore } from "react";
import { AlertCircle, ExternalLink, RefreshCw } from "lucide-react";
import { publisherHostLabel } from "@shared/newsReader";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  clearPublisherFailure,
  getPublisherFailure,
  subscribePublisherFailure,
} from "../lib/publisherBrowserCore";
import { openPublisherExternal, openPublisherInApp } from "../lib/publisherBrowser";

/**
 * Shared recovery dialog for any in-app browser launch that fails. Retry is
 * the primary action; opening the phone's external browser stays optional.
 */
export default function PublisherBrowserFailureDialog() {
  const failure = useSyncExternalStore(
    subscribePublisherFailure,
    getPublisherFailure,
    () => null,
  );
  const [retrying, setRetrying] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    setRetrying(false);
    setMessage("");
  }, [failure?.url, failure?.reason]);

  if (!failure) return null;

  const publisher = failure.label || publisherHostLabel(failure.url);
  const retry = async () => {
    setRetrying(true);
    setMessage("");
    const opened = await openPublisherInApp(failure.url);
    setRetrying(false);
    if (opened) {
      clearPublisherFailure();
    } else {
      setMessage("The in-app browser still could not open this page. You can try again or use your external browser.");
    }
  };
  const openExternal = () => {
    setMessage("");
    if (openPublisherExternal(failure.url)) {
      clearPublisherFailure();
    } else {
      setMessage("The external browser could not open this page.");
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) clearPublisherFailure();
      }}
    >
      <DialogContent
        className="max-w-sm"
        role="alertdialog"
        aria-describedby="publisher-browser-failure-description"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertCircle className="h-5 w-5 text-amber-600" aria-hidden="true" />
            Couldn't open article
          </DialogTitle>
          <DialogDescription id="publisher-browser-failure-description">
            The in-app browser could not open this page from{" "}
            <span className="font-semibold">{publisher}</span>. Try again, or
            choose the external browser.
          </DialogDescription>
        </DialogHeader>

        {message && (
          <p className="text-sm text-amber-800" role="alert">
            {message}
          </p>
        )}

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => void retry()}
            disabled={retrying}
            className="gd-btn gd-btn--primary min-h-[44px] disabled:opacity-60"
          >
            <RefreshCw
              className={`h-4 w-4 ${retrying ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            {retrying ? "Trying again…" : "Retry"}
          </button>
          <button
            type="button"
            onClick={openExternal}
            className="gd-btn min-h-[44px]"
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            Open in External Browser
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
