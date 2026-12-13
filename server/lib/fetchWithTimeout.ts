/**
 * fetch() with a hard deadline.
 *
 * Every scraper talks to a site we do not control. Without a deadline one slow
 * school site can hold a request open until the phone gives up, which shows as a
 * blank screen. This wrapper throws a clear error after the given number of
 * milliseconds so the route can answer with a normal error instead.
 */
export const DEFAULT_TIMEOUT_MS = 15_000;

export async function fetchWithTimeout(
  url: string | URL,
  init: RequestInit = {},
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<Response> {
  // A caller that already passes its own signal keeps it.
  const signal = init.signal ?? AbortSignal.timeout(timeoutMs);
  try {
    return await fetch(url, { ...init, signal });
  } catch (error) {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new Error(`Timed out after ${timeoutMs}ms: ${String(url)}`);
    }
    throw error;
  }
}
