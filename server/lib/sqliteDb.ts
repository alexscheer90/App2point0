import path from "node:path";
import { Worker } from "node:worker_threads";
import { SECURITY_FLAG_RETENTION_DAYS } from "@shared/security";

/**
 * Durable store built on Node's built-in SQLite.
 *
 * The database connection lives in a worker thread (dbWorker.mjs). Every call
 * returns a Promise and runs off the main event loop. A busy database is
 * retried a bounded number of times in the worker; callers can fall back to
 * memory or return a retryable error instead of freezing the server.
 */

export interface SqliteRunResult {
  changes: number;
  lastInsertRowid: number;
}

export type SqliteStatementMethod = "run" | "get" | "all";

export interface SqliteStatementInput {
  sql: string;
  params?: unknown[];
  method?: SqliteStatementMethod;
}

export interface SqliteRequestOptions {
  /** Number of retries after the first busy failure. Default 5. */
  retries?: number;
  /** Delay before the first retry. Later delays double. Default 25 ms. */
  retryDelayMs?: number;
  /** How long SQLite waits on a lock per attempt. Default 50 ms. */
  busyTimeoutMs?: number;
  /** Main-thread limit for one worker request. Default 15 s. */
  timeoutMs?: number;
}

export interface BackupResult {
  path: string;
  createdAt: string;
}

export type SqliteOpenFailureKind =
  | "corruption"
  | "permission"
  | "filesystem"
  | "connectivity"
  | "unknown";

export interface SqliteOpenFailure {
  kind: SqliteOpenFailureKind;
  code: string | null;
  errcode: number | null;
  codeName: string;
  /** Permission, filesystem and connectivity failures may clear on retry. */
  temporary: boolean;
  /** Corruption requires an administrator and a verified backup. */
  requiresAdminAuthorization: boolean;
  automaticRecovery: false;
  originalFilesPreserved: true;
  message: string;
  notice: string;
  detectedAt: string;
  attempts: number;
}

const RECOVERY_NOTICE =
  "Existing database and journal files were preserved. Automatic recovery is disabled. Explicit administrator authorization and a verified backup are required before any database replacement or restoration.";

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

const DEFAULT_TIMEOUT_MS = 15_000;
const BACKUP_TIMEOUT_MS = 60_000;
const STARTUP_TIMEOUT_MS = 10_000;

let worker: Worker | null = null;
let starting: Promise<boolean> | null = null;
let ready = false;
let unavailableReason = "";
let closing = false;
let nextRequestId = 1;
let generation = 0;
let openFailure: SqliteOpenFailure | null = null;
let openFailureAttempts = 0;
let openFailureLastAttemptAt = 0;
let loggedFailureKey = "";
const pending = new Map<number, PendingRequest>();

// Lightweight timing for the diagnostics endpoint. Database work runs in a
// worker thread, so this measures the main-thread round trip to the worker.
const dbMetrics = {
  operations: 0,
  errors: 0,
  totalMs: 0,
  maxMs: 0,
  samples: [] as number[],
};
const DB_METRIC_SAMPLES = 512;

function recordDbOperation(durationMs: number, ok: boolean): void {
  const safe = Number.isFinite(durationMs) ? Math.max(0, durationMs) : 0;
  dbMetrics.operations += 1;
  dbMetrics.totalMs += safe;
  dbMetrics.maxMs = Math.max(dbMetrics.maxMs, safe);
  if (!ok) dbMetrics.errors += 1;
  if (dbMetrics.samples.length < DB_METRIC_SAMPLES) dbMetrics.samples.push(safe);
  else dbMetrics.samples[dbMetrics.operations % DB_METRIC_SAMPLES] = safe;
}

function percentile(sorted: number[], fraction: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(fraction * sorted.length) - 1));
  return Math.round(sorted[index] * 10) / 10;
}

/** Recent worker-request timings for the admin diagnostics endpoint. */
export function getDatabaseMetrics() {
  const sorted = [...dbMetrics.samples].sort((a, b) => a - b);
  return {
    operations: dbMetrics.operations,
    errors: dbMetrics.errors,
    avgMs:
      dbMetrics.operations > 0
        ? Math.round((dbMetrics.totalMs / dbMetrics.operations) * 10) / 10
        : 0,
    p50Ms: percentile(sorted, 0.5),
    p95Ms: percentile(sorted, 0.95),
    p99Ms: percentile(sorted, 0.99),
    maxMs: Math.round(dbMetrics.maxMs * 10) / 10,
    samples: sorted.length,
  };
}

/** Changes each time the worker is opened or closed, so table setup reruns. */
export function getDatabaseGeneration(): number {
  return generation;
}

export class SqliteBusyError extends Error {
  busy = true;
  code: string;
  constructor(message: string, code = "SQLITE_BUSY") {
    super(message);
    this.name = "SqliteBusyError";
    this.code = code;
  }
}

export class SqliteUnavailableError extends Error {
  code = "SQLITE_UNAVAILABLE";
  constructor(message: string) {
    super(message);
    this.name = "SqliteUnavailableError";
  }
}

function resetWorkerState(): void {
  worker = null;
  ready = false;
  starting = null;
  closing = false;
}

function recordOpenFailure(
  raw: Partial<SqliteOpenFailure> | null | undefined,
  fallbackMessage: string,
): SqliteOpenFailure {
  openFailureAttempts += 1;
  openFailureLastAttemptAt = Date.now();
  const kind: SqliteOpenFailureKind =
    raw?.kind === "corruption" ||
    raw?.kind === "permission" ||
    raw?.kind === "filesystem" ||
    raw?.kind === "connectivity" ||
    raw?.kind === "unknown"
      ? raw.kind
      : "unknown";
  const failure: SqliteOpenFailure = {
    kind,
    code: typeof raw?.code === "string" ? raw.code : null,
    errcode: typeof raw?.errcode === "number" ? raw.errcode : null,
    codeName: typeof raw?.codeName === "string" ? raw.codeName : "UNKNOWN_ERROR",
    temporary:
      typeof raw?.temporary === "boolean"
        ? raw.temporary
        : kind === "permission" || kind === "filesystem" || kind === "connectivity",
    requiresAdminAuthorization:
      typeof raw?.requiresAdminAuthorization === "boolean"
        ? raw.requiresAdminAuthorization
        : kind === "corruption",
    automaticRecovery: false,
    originalFilesPreserved: true,
    message: String(raw?.message || fallbackMessage || "The durable store did not open."),
    notice: typeof raw?.notice === "string" && raw.notice ? raw.notice : RECOVERY_NOTICE,
    detectedAt:
      typeof raw?.detectedAt === "string" && raw.detectedAt
        ? raw.detectedAt
        : new Date().toISOString(),
    attempts: openFailureAttempts,
  };
  openFailure = failure;
  return failure;
}

function logOpenFailureAlert(failure: SqliteOpenFailure): void {
  const key = `${failure.kind}|${failure.codeName}|${failure.message}`;
  if (loggedFailureKey === key) return;
  loggedFailureKey = key;
  console.error(
    `[ADMIN ALERT] Durable store unavailable (${failure.kind}/${failure.codeName}). ` +
      `${failure.message} ${failure.notice}`,
  );
}

function clearOpenFailure(): void {
  openFailure = null;
  openFailureAttempts = 0;
  openFailureLastAttemptAt = 0;
  loggedFailureKey = "";
}

function rejectPending(error: Error): void {
  for (const [id, request] of Array.from(pending.entries())) {
    clearTimeout(request.timer);
    request.reject(error);
    pending.delete(id);
  }
}

function handleReply(message: {
  id?: number;
  ok?: boolean;
  result?: unknown;
  error?: {
    name?: string;
    message?: string;
    code?: string;
    errcode?: number | null;
    errstr?: string;
    busy?: boolean;
  };
}): void {
  if (typeof message.id !== "number") return;
  const request = pending.get(message.id);
  if (!request) return;
  pending.delete(message.id);
  clearTimeout(request.timer);
  if (pending.size === 0) worker?.unref();
  if (message.ok) {
    request.resolve(message.result ?? null);
    return;
  }
  const info = message.error ?? {};
  const text = info.message || "Database operation failed.";
  if (info.busy) {
    request.reject(new SqliteBusyError(text, info.code || "SQLITE_BUSY"));
  } else {
    const error = new Error(text);
    error.name = info.name || "Error";
    if (info.code) (error as Error & { code?: string }).code = info.code;
    request.reject(error);
  }
}

async function startWorker(): Promise<boolean> {
  if (worker && ready) return true;
  if (starting) return starting;
  if (closing) return false;
  // A corrupt database must not be re-opened automatically on every request.
  // An administrator must first authorize recovery with a verified backup.
  if (openFailure?.kind === "corruption") return false;
  if (openFailure && openFailureAttempts > 0 && Date.now() - openFailureLastAttemptAt < 2000) {
    return false;
  }
  starting = new Promise<boolean>((resolveStart) => {
    let settled = false;
    let startupTimer: NodeJS.Timeout | null = null;
    const finish = (value: boolean) => {
      if (settled) return;
      settled = true;
      if (startupTimer) clearTimeout(startupTimer);
      resolveStart(value);
    };

    const dbPath = getDatabasePath();
    try {
      const child = new Worker(new URL("./dbWorker.mjs", import.meta.url), {
        workerData: {
          dbPath,
          busyTimeoutMs: 50,
          retries: 5,
          securityFlagRetentionDays: SECURITY_FLAG_RETENTION_DAYS,
          defaultBackupDir:
            process.env.DATA_BACKUP_DIR || path.join(process.cwd(), "data", "backups"),
        },
      });
      worker = child;

      startupTimer = setTimeout(() => {
        const failure = recordOpenFailure(
          {
            kind: "connectivity",
            code: "ERR_WORKER_TIMEOUT",
            errcode: null,
            codeName: "STARTUP_TIMEOUT",
            temporary: true,
            requiresAdminAuthorization: false,
            message: "The durable store did not open in time.",
          },
          "The durable store did not open in time.",
        );
        unavailableReason = failure.message;
        logOpenFailureAlert(failure);
        try {
          void child.terminate();
        } catch {
          // Already stopped.
        }
        if (worker === child) {
          resetWorkerState();
          rejectPending(new SqliteUnavailableError(unavailableReason));
        }
        finish(false);
      }, STARTUP_TIMEOUT_MS);

      child.on(
        "message",
        (
          message: {
            type?: string;
            ok?: boolean;
            error?: string;
            openFailure?: Partial<SqliteOpenFailure>;
          } & Record<string, unknown>,
        ) => {
          if (message?.type === "ready") {
            if (message.ok) {
              ready = true;
              unavailableReason = "";
              clearOpenFailure();
              generation += 1;
              if (pending.size === 0) child.unref();
              finish(true);
            } else {
              const failure = recordOpenFailure(
                message.openFailure,
                String(message.error || "Could not open the durable store."),
              );
              unavailableReason = failure.message;
              logOpenFailureAlert(failure);
              ready = false;
              if (worker === child) resetWorkerState();
              try {
                void child.terminate();
              } catch {
                // Already stopped.
              }
              rejectPending(new SqliteUnavailableError(unavailableReason));
              finish(false);
            }
            return;
          }
          handleReply(message as Parameters<typeof handleReply>[0]);
        },
      );

      child.on("error", (error) => {
        const reason = error instanceof Error ? error.message : String(error);
        if (!settled) {
          const failure = recordOpenFailure(
            {
              kind: "unknown",
              code: typeof (error as NodeJS.ErrnoException)?.code === "string" ? (error as NodeJS.ErrnoException).code! : null,
              errcode: null,
              codeName: "WORKER_ERROR",
              temporary: true,
              requiresAdminAuthorization: false,
              message: reason,
            },
            reason,
          );
          unavailableReason = failure.message;
          logOpenFailureAlert(failure);
        } else {
          unavailableReason = reason;
        }
        if (worker === child) {
          ready = false;
          worker = null;
        }
        const failure = new SqliteUnavailableError(reason);
        rejectPending(failure);
        if (!settled) finish(false);
      });

      child.on("exit", () => {
        if (worker === child) {
          worker = null;
          ready = false;
        }
        if (!closing) {
          const failure = new SqliteUnavailableError(
            unavailableReason || "The durable store worker stopped.",
          );
          rejectPending(failure);
        }
        if (!settled) finish(false);
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const failure = recordOpenFailure(
        {
          kind: "filesystem",
          code: typeof (error as NodeJS.ErrnoException)?.code === "string" ? (error as NodeJS.ErrnoException).code : null,
          errcode: null,
          codeName: "WORKER_START_ERROR",
          temporary: true,
          requiresAdminAuthorization: false,
          message: reason,
        },
        reason,
      );
      unavailableReason = failure.message;
      logOpenFailureAlert(failure);
      resetWorkerState();
      finish(false);
    }
  });
  const current = starting;
  const result = await current;
  if (starting === current) starting = null;
  return result;
}

/** Open the worker and database. Safe to call more than once. */
export async function initDatabase(): Promise<boolean> {
  if (closing) return false;
  return startWorker();
}

async function ensureDatabase(): Promise<boolean> {
  if (ready && worker) return true;
  if (closing) return false;
  return startWorker();
}

async function request<T>(
  payload: { op: string; [key: string]: unknown },
  options: SqliteRequestOptions = {},
): Promise<T> {
  const ok = await ensureDatabase();
  if (!ok || !worker) {
    throw new SqliteUnavailableError(unavailableReason || "The durable store is not available.");
  }
  const target = worker;
  target.ref();
  const id = nextRequestId++;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const startedAt = performance.now();
  try {
    const result = await new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Database operation timed out after ${timeoutMs} ms.`));
      }, timeoutMs);
      pending.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
        timer,
      });
      target.postMessage({
        id,
        ...payload,
        options: {
          retries: options.retries,
          retryDelayMs: options.retryDelayMs,
          busyTimeoutMs: options.busyTimeoutMs,
        },
      });
    });
    recordDbOperation(performance.now() - startedAt, true);
    return result;
  } catch (error) {
    recordDbOperation(performance.now() - startedAt, false);
    throw error;
  }
}

export function getDatabasePath(): string {
  const explicit = process.env.DATA_DB_PATH?.trim();
  if (explicit) return explicit;
  const legacy = process.env.PUSH_STORE_PATH?.trim();
  if (legacy) {
    return /\.json$/i.test(legacy) ? legacy.replace(/\.json$/i, ".sqlite") : `${legacy}.sqlite`;
  }
  return path.join(process.cwd(), "data", "mobile-maction.sqlite");
}

export function getLegacyPushStorePath(): string {
  return (
    process.env.PUSH_STORE_PATH?.trim() || path.join(process.cwd(), "data", "push-store.json")
  );
}

export function isDatabaseAvailable(): boolean {
  return ready && worker !== null;
}

export function getDatabaseUnavailableReason(): string {
  return unavailableReason;
}

/** Details of the latest failed database open, when the store is unavailable. */
export function getDatabaseOpenFailure(): SqliteOpenFailure | null {
  return openFailure ? { ...openFailure } : null;
}

export async function dbExec(
  sql: string,
  options: SqliteRequestOptions = {},
): Promise<void> {
  await request<void>({ op: "exec", sql }, options);
}

export async function dbRun(
  sql: string,
  params: unknown[] = [],
  options: SqliteRequestOptions = {},
): Promise<SqliteRunResult> {
  return await request<SqliteRunResult>({ op: "run", sql, params }, options);
}

export async function dbGet<T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = [],
  options: SqliteRequestOptions = {},
): Promise<T | undefined> {
  const result = await request<T | null>({ op: "get", sql, params }, options);
  return result === null ? undefined : result;
}

export async function dbAll<T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = [],
  options: SqliteRequestOptions = {},
): Promise<T[]> {
  return await request<T[]>({ op: "all", sql, params }, options);
}

export async function dbTransaction(
  statements: SqliteStatementInput[],
  options: SqliteRequestOptions = {},
): Promise<Array<SqliteRunResult | Record<string, unknown> | null | Record<string, unknown>[]>> {
  return await request({ op: "transaction", statements }, options);
}

/** Close the worker and database after earlier queued work has finished. */
export async function closeDatabase(): Promise<void> {
  if (!worker) {
    resetWorkerState();
    clearOpenFailure();
    rejectPending(new SqliteUnavailableError("The durable store is closed."));
    return;
  }
  closing = true;
  const target = worker;
  target.ref();
  await new Promise<void>((resolveClose) => {
    const id = nextRequestId++;
    const timer = setTimeout(() => {
      pending.delete(id);
      resolveClose();
    }, 5000);
    pending.set(id, {
      resolve: () => resolveClose(),
      reject: () => resolveClose(),
      timer,
    });
    target.postMessage({ id, op: "close" });
  });
  try {
    await target.terminate();
  } catch {
    // The worker already stopped.
  }
  rejectPending(new SqliteUnavailableError("The durable store is closed."));
  generation += 1;
  resetWorkerState();
  // A clean close starts a fresh state for a later explicit open or test.
  clearOpenFailure();
}

/** Write a consistent copy of the SQLite store and keep the last seven copies. */
export async function createDatabaseBackup(directory?: string): Promise<BackupResult | null> {
  try {
    return await request<BackupResult>(
      { op: "backup", directory },
      { timeoutMs: BACKUP_TIMEOUT_MS },
    );
  } catch (error) {
    console.error(
      "Database backup failed:",
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}

let backupTimer: NodeJS.Timeout | null = null;

/** Run one backup after startup, then once a day. Safe to call more than once. */
export function startBackupScheduler(): void {
  if (backupTimer) return;
  const run = () => {
    void createDatabaseBackup().then((result) => {
      if (result) console.log(`Database backup written: ${result.path}`);
    });
  };
  const first = setTimeout(run, 60 * 1000);
  first.unref?.();
  backupTimer = setInterval(run, 24 * 60 * 60 * 1000);
  backupTimer.unref?.();
}
