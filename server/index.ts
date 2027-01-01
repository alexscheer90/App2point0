import express, { type Request, Response, NextFunction } from "express";
import { registerRoutes } from "./routes";
import { setupVite, serveStatic, log } from "./vite";
import { createRateLimiter } from "./lib/rateLimit";
import { closeDatabase, startBackupScheduler } from "./lib/sqliteDb";
import { markServerReady, recordStartupPhase } from "./lib/startupStatus";
import { recordError } from "./services/errorMonitor";
import { startSecurityFlagMaintenanceScheduler } from "./services/securityFlagStore";
import { startBetaRetentionScheduler } from "./services/betaMonitorStore";
import { startBackgroundRefresh } from "./services/backgroundRefresh";
import { reconcileDeletedInstallationsOnStartup } from "./lib/installationTombstone";
import { normalizeMetricPath, recordRequestMetric } from "./lib/requestMetrics";
import { redactLogText } from "./lib/logRedaction";
import { logPushConfigurationSummary } from "./services/pushService";
import { createApiCors, resolveAllowedOrigins } from "./lib/cors";

const app = express();
app.disable("x-powered-by");
// The hosting proxy sits in front of the app, so rate limits use the client IP.
app.set("trust proxy", 1);

// Conservative headers for API and HTML responses. A strict CSP is not applied
// to the app shell yet because it uses inline styles and embedded media.
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (req.secure || req.headers["x-forwarded-proto"] === "https") {
    res.setHeader("Strict-Transport-Security", "max-age=15552000; includeSubDomains");
  }
  next();
});
app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: false }));

// Broad guard for every API caller. Expensive routes add their own, tighter
// limits inside registerRoutes.
app.use(
  "/api",
  createRateLimiter({
    scope: "api",
    max: 300,
    skip: (req) => req.originalUrl.split("?")[0] === "/api/health",
  }),
);

// CORS for /api: configured CORS_ORIGINS plus the two Capacitor shell origins.
// The allowlist also permits the X-Live-Activity-Secret header for Live
// Activity token, status and stop calls. See server/lib/cors.ts.
app.use(createApiCors(resolveAllowedOrigins()));

app.use((req, res, next) => {
  const start = Date.now();
  // Log and metric lines use a normalized route shape: no query string, no
  // dynamic activity, game, installation or beta identifiers, and never a
  // response or request body. Tokens, feedback and push keys cannot reach the
  // operational log through this path.
  const safePath = normalizeMetricPath(req.path);

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (req.path.startsWith("/api")) {
      recordRequestMetric(req.method, req.path, res.statusCode, duration);
      const logLine = `${req.method} ${safePath} ${res.statusCode} in ${duration}ms`;
      log(logLine);
    }
  });

  next();
});

(async () => {
  const registrationStartedAt = Date.now();
  const server = await registerRoutes(app);
  recordStartupPhase("routeRegistrationMs", registrationStartedAt);
  void logPushConfigurationSummary();

  app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || err.statusCode || 500;

    // Log only a generic message, method, path and status. Request bodies,
    // query strings, stack traces and parser error objects can contain reader
    // data, so they never go to console output or the operations table.
    const safeMessage =
      status >= 500 ? "Unhandled server error." : "The request could not be processed.";
    const safePath = normalizeMetricPath(req.path);
    console.error(`[express] ${req.method} ${safePath} -> ${status}: ${safeMessage}`);
    void recordError("express", new Error(safeMessage), {
      method: req.method,
      path: safePath,
      status,
    });
    res.status(status).json({ message: safeMessage });
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  const staticSetupStartedAt = Date.now();
  if (app.get("env") === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }
  recordStartupPhase("staticSetupMs", staticSetupStartedAt);

  // Daily backup of the durable store (subscriptions, alert records, feed
  // health, error log). The first copy runs shortly after startup.
  startBackupScheduler();

  // Drop expired security flags and cap the table every six hours, off the
  // request path.
  startSecurityFlagMaintenanceScheduler();

  // Remove expired opt-in beta usage, crash and feedback rows after startup
  // and every six hours, even when no new beta events arrive.
  startBetaRetentionScheduler();

  // Bounded, provider-specific cache refreshes on the existing web service.
  // Timers are unref'd and start after a quiet period so health checks and
  // first requests are never blocked.
  startBackgroundRefresh();

  // A restored database copy must not keep rows for an installation that was
  // deleted after that copy was made. Sidecar markers survive a database-file
  // restore, so remove matching rows before serving traffic.
  void reconcileDeletedInstallationsOnStartup().catch(() => {
    console.warn("Deleted-installation reconciliation did not finish.");
  });

  // One process serves both the API and the client. The host sets PORT in
  // production; 3000 is the local default.
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST ?? "0.0.0.0";
  const reusePort = process.platform !== "win32";

  // Close the HTTP server and flush SQLite (including the WAL) on platform
  // stop signals so a deployment or restart does not cut off the last writes.
  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    log(`${signal} received; closing server`);
    const forceExit = setTimeout(() => {
      console.error("Forced shutdown after 8 seconds");
      process.exit(1);
    }, 8000);
    forceExit.unref?.();
    server.close(() => {
      void closeDatabase().finally(() => process.exit(0));
    });
    server.closeIdleConnections?.();
    setTimeout(() => server.closeAllConnections?.(), 2000).unref?.();
  };
  process.once("SIGTERM", () => shutdown("SIGTERM"));
  process.once("SIGINT", () => shutdown("SIGINT"));

  server.listen(
    {
      port,
      host,
      reusePort,
    },
    () => {
      markServerReady();
      log(`serving on ${host}:${port}`);
    }
  );
})();

process.on("unhandledRejection", (reason) => {
  console.error(
    "[process] unhandled rejection:",
    redactLogText(reason instanceof Error ? reason.message : reason),
  );
  recordError("unhandledRejection", reason);
});

process.on("uncaughtException", (error) => {
  console.error(
    "[process] uncaught exception:",
    redactLogText(error instanceof Error ? error.message : error),
  );
  recordError("uncaughtException", error);
  process.exit(1);
});
