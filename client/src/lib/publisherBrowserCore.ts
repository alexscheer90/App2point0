import { isSafePublisherUrl } from "@shared/newsReader";

/** Failure details shown by the shared retry / external-browser dialog. */
export interface PublisherFailure {
  url: string;
  label?: string;
  reason?: "in-app" | "external";
}

let currentFailure: PublisherFailure | null = null;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of Array.from(listeners)) {
    try {
      listener();
    } catch {
      // One broken subscriber must not stop the recovery UI from updating.
    }
  }
}

export function reportPublisherFailure(failure: PublisherFailure): void {
  currentFailure = { ...failure };
  notify();
}

export function clearPublisherFailure(): void {
  if (!currentFailure) return;
  currentFailure = null;
  notify();
}

export function getPublisherFailure(): PublisherFailure | null {
  return currentFailure;
}

export function subscribePublisherFailure(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Run one in-app browser open attempt. A rejected native call or a blocked web
 * tab becomes false so the caller can show Retry and the optional external
 * browser fallback. The app WebView is never navigated to third-party content.
 */
export async function attemptInAppOpen(
  url: unknown,
  opener: (target: string) => Promise<void> | void,
): Promise<boolean> {
  if (!isSafePublisherUrl(url)) return false;
  try {
    await opener(url.trim());
    return true;
  } catch {
    return false;
  }
}
