import { ExternalLink, BookOpen } from "lucide-react";
import { openPublisherExternal, openPublisherInApp } from "../lib/publisherBrowser";

interface PublisherBrowserActionsProps {
  url: string;
  label: string;
  /** Called before the in-app browser opens, for example to close a dialog. */
  onOpenInApp?: () => void;
  /** Use the primary label "Read full story" instead of "Open publisher page". */
  readLabel?: boolean;
}

/**
 * Shared publisher-page controls: in-app browser by default, with an optional
 * external-browser button. The article share button stays separate.
 */
export default function PublisherBrowserActions({
  url,
  label,
  onOpenInApp,
  readLabel = true,
}: PublisherBrowserActionsProps) {
  const openInside = () => {
    onOpenInApp?.();
    void openPublisherInApp(url);
  };

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={openInside}
        className="gd-btn gd-btn--primary min-h-[44px] w-full"
      >
        <BookOpen className="h-4 w-4" aria-hidden="true" />
        {readLabel ? `Read full story on ${label}` : `Open on ${label}`}
      </button>
      <button
        type="button"
        onClick={() => openPublisherExternal(url)}
        className="gd-btn min-h-[44px] w-full"
      >
        <ExternalLink className="h-4 w-4" aria-hidden="true" />
        Open in External Browser
      </button>
    </div>
  );
}
