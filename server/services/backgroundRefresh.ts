/**
 * Scheduled background refreshes using the existing single Render service.
 *
 * Each task uses the same cache-first services as the API routes, with its own
 * provider freshness interval and bounded exponential backoff. A small shared
 * queue caps concurrent provider work so background refresh never competes
 * with foreground requests for the single CPU or floods outside providers.
 *
 * Timers start after a short quiet period so a fresh server can answer health
 * checks and first requests before background work begins.
 */

type RefreshTask = {
  id: string;
  intervalMs: number;
  backoffBaseMs: number;
  run: () => Promise<unknown>;
  lastRunAt: number | null;
  lastSuccessAt: number | null;
  lastError: string | null;
  consecutiveFailures: number;
  nextRunAt: number;
  running: boolean;
  timer: NodeJS.Timeout | null;
};

const MAX_CONCURRENT_PROVIDER_WORK = 2;
type QueueItem = { task: RefreshTask; resolve: () => void; reject: (error: unknown) => void };
let queue: QueueItem[] = [];
let active = 0;
let started = false;

function createTask(
  id: string,
  intervalMs: number,
  backoffBaseMs: number,
  run: () => Promise<unknown>,
  initialDelayMs: number,
): RefreshTask {
  return {
    id,
    intervalMs,
    backoffBaseMs,
    run,
    lastRunAt: null,
    lastSuccessAt: null,
    lastError: null,
    consecutiveFailures: 0,
    nextRunAt: Date.now() + initialDelayMs,
    running: false,
    timer: null,
  };
}

function pump(): void {
  while (active < MAX_CONCURRENT_PROVIDER_WORK && queue.length > 0) {
    const item = queue.shift()!;
    active += 1;
    void (async () => {
      try {
        await item.task.run();
        item.resolve();
      } catch (error) {
        item.reject(error);
      } finally {
        active -= 1;
        pump();
      }
    })();
  }
}

function enqueue(task: RefreshTask): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    queue.push({ task, resolve, reject });
    pump();
  });
}

function schedule(task: RefreshTask): void {
  const delay = Math.max(0, task.nextRunAt - Date.now());
  task.timer = setTimeout(() => {
    task.timer = null;
    void execute(task);
  }, delay);
  task.timer.unref?.();
}

async function execute(task: RefreshTask): Promise<void> {
  if (task.running) {
    scheduleNext(task, task.intervalMs);
    return;
  }
  task.running = true;
  task.lastRunAt = Date.now();
  try {
    await enqueue(task);
    task.lastSuccessAt = Date.now();
    task.lastError = null;
    task.consecutiveFailures = 0;
    scheduleNext(task, task.intervalMs);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    task.lastError = message;
    task.consecutiveFailures += 1;
    const backoff = Math.min(
      task.backoffBaseMs * Math.pow(2, Math.max(0, task.consecutiveFailures - 1)),
      15 * 60_000,
    );
    scheduleNext(task, Math.max(task.intervalMs, backoff));
  } finally {
    task.running = false;
  }
}

function scheduleNext(task: RefreshTask, delayMs: number): void {
  if (!started) return;
  task.nextRunAt = Date.now() + delayMs;
  schedule(task);
}

function todayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(
    now.getDate(),
  ).padStart(2, "0")}`;
}

let tasks: RefreshTask[] = [];

function buildTasks(initialDelayMs: number): RefreshTask[] {
  return [
    createTask(
      "scores",
      60_000,
      60_000,
      async () => {
        // Refresh only the sports that have a game near today. Off-season
        // sports are not requested repeatedly.
        const { gameScheduleService } = await import("./gameScheduleService");
        const { getScoreboard } = await import("./scoreboardService");
        const date = todayKey();
        const sports = gameScheduleService.getSportsNearDate(date);
        if (sports.length === 0) return;
        await getScoreboard(sports, date, { fresh: true });
      },
      initialDelayMs,
    ),
    createTask(
      "mac-calendar",
      10 * 60_000,
      30_000,
      async () => {
        const { getMacCalendarSnapshot } = await import("../routes/importer");
        const snapshot = await getMacCalendarSnapshot({ refresh: true });
        if (snapshot.unavailable) {
          throw new Error(snapshot.error || "The MAC calendar feed did not answer.");
        }
      },
      initialDelayMs,
    ),
    createTask(
      "standings",
      10 * 60_000,
      60_000,
      async () => {
        const { warmStandingsCache } = await import("../routes/googleSheets");
        await warmStandingsCache({ force: true });
      },
      initialDelayMs,
    ),
    createTask(
      "news",
      10 * 60_000,
      30_000,
      async () => {
        const { fetchNews, isNewsStale } = await import("./newsService");
        // Force skips the 10-minute foreground cache so the timer actually
        // verifies every school, the conference and By The Belt.
        const items = await fetchNews(undefined, { force: true });
        if (!Array.isArray(items) || items.length === 0) {
          throw new Error("No news stories came back.");
        }
        if (isNewsStale()) {
          throw new Error("One or more news feeds did not refresh.");
        }
      },
      initialDelayMs,
    ),
    createTask(
      "national-news",
      15 * 60_000,
      60_000,
      async () => {
        const { fetchNationalNews, isNationalNewsStale } = await import("./nationalNewsService");
        const items = await fetchNationalNews({ force: true });
        if (!Array.isArray(items) || items.length === 0) {
          throw new Error("No national news stories came back.");
        }
        if (isNationalNewsStale()) {
          throw new Error("One or more national news providers did not refresh.");
        }
      },
      initialDelayMs,
    ),
    createTask(
      "fan-blogs",
      15 * 60_000,
      60_000,
      async () => {
        const { getFanBlogsFeed } = await import("./fanBlogService");
        const feed = await getFanBlogsFeed({ force: true });
        if (feed.stale || feed.posts.length === 0) {
          throw new Error("One or more fan blog feeds did not refresh.");
        }
      },
      initialDelayMs,
    ),
    createTask(
      "highlights",
      60 * 60_000,
      60_000,
      async () => {
        const { getHighlightsSnapshot } = await import("./highlightsService");
        const snapshot = await getHighlightsSnapshot({ refresh: true });
        if (snapshot.unavailable) {
          throw new Error(snapshot.error || "The highlights feed did not answer.");
        }
      },
      initialDelayMs,
    ),
    createTask(
      "podcast",
      10 * 60_000,
      30_000,
      async () => {
        const { DEFAULT_PODCAST_ID, getPodcastFeed } = await import("./podcastFeedService");
        await getPodcastFeed(DEFAULT_PODCAST_ID, { refresh: true });
      },
      initialDelayMs,
    ),
  ];
}

/** Start the scheduled refreshes once. Safe to call more than once. */
export function startBackgroundRefresh(): void {
  if (started) return;
  if (process.env.BACKGROUND_REFRESH_DISABLED === "1") return;
  const configuredDelay = Number(process.env.BACKGROUND_REFRESH_INITIAL_DELAY_MS);
  const initialDelayMs =
    Number.isFinite(configuredDelay) && configuredDelay >= 0 ? configuredDelay : 90_000;
  started = true;
  tasks = buildTasks(initialDelayMs);
  for (const task of tasks) schedule(task);
}

/** Small sanitized status for the admin diagnostics endpoint. */
export function getBackgroundRefreshStatus() {
  return {
    enabled: started,
    concurrency: MAX_CONCURRENT_PROVIDER_WORK,
    active: active,
    queued: queue.length,
    tasks: tasks.map((task) => ({
      id: task.id,
      intervalMs: task.intervalMs,
      running: task.running,
      lastRunAt: task.lastRunAt ? new Date(task.lastRunAt).toISOString() : null,
      lastSuccessAt: task.lastSuccessAt ? new Date(task.lastSuccessAt).toISOString() : null,
      consecutiveFailures: task.consecutiveFailures,
      lastError: task.lastError,
      nextRunAt: started ? new Date(task.nextRunAt).toISOString() : null,
    })),
  };
}
