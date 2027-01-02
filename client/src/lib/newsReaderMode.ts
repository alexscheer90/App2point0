import type { NewsReaderMode } from "@shared/newsReader";
import { apiUrl } from "./apiBase";

let cachedMode: NewsReaderMode | null = null;
let pendingMode: Promise<NewsReaderMode> | null = null;

/** Last known server reader mode, or null before the first answer. */
export function peekNewsReaderMode(): NewsReaderMode | null {
  return cachedMode;
}

/** Read the server's reader mode. Network errors fail closed to summary mode. */
export async function getNewsReaderMode(): Promise<NewsReaderMode> {
  if (cachedMode) return cachedMode;
  if (!pendingMode) {
    pendingMode = (async () => {
      try {
        const response = await fetch(apiUrl("/api/news/reader-mode"), {
          credentials: "include",
          headers: { Accept: "application/json" },
        });
        if (!response.ok) throw new Error(`Reader mode request failed: ${response.status}`);
        const payload = (await response.json().catch(() => null)) as { mode?: unknown } | null;
        const mode: NewsReaderMode = payload?.mode === "full" ? "full" : "summary";
        cachedMode = mode;
        return mode;
      } catch {
        // Do not cache a failed lookup. The caller opens the publisher page and
        // a later tap can try the config again.
        return "summary" as const;
      } finally {
        pendingMode = null;
      }
    })();
  }
  return pendingMode;
}

/** Start the reader-mode lookup at app launch, before the first article tap. */
export function preloadNewsReaderMode(): void {
  if (!cachedMode && !pendingMode) void getNewsReaderMode();
}
