import express, { type Request, Response, NextFunction } from "express";
import { registerRoutes } from "./routes";
import { setupVite, serveStatic, log } from "./vite";
import { createRateLimiter } from "./lib/rateLimit";
import { startBackupScheduler } from "./lib/sqliteDb";
import { recordError } from "./services/errorMonitor";
import { startSecurityFlagMaintenanceScheduler } from "./services/securityFlagStore";
import { startBetaRetentionScheduler } from "./services/betaMonitorStore";
import { recordRequestMetric } from "./lib/requestMetrics";
import { logPushConfigurationSummary } from "./services/pushService";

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

/**
 * CORS for /api.
 *
 * A phone build loads its files from the device, so its requests to this API
 * come from a different origin. Set CORS_ORIGINS to a comma separated list of
 * public web origins. The two Capacitor origins are always allowed. When the
 * list is empty, only the Capacitor origins are allowed; arbitrary origins are
 * no longer reflected by default. Same-origin website requests need no CORS
 * header and continue to work.
 */
const allowedOrigins = [
  ...(process.env.CORS_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
  // Phone shells load from the device, so always allow their origins even when
  // CORS_ORIGINS is set to a list.
  "capacitor://localhost",
  "https://localhost",
].filter((origin, index, list) => origin && list.indexOf(origin) === index);

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (!origin) {
    // Same-origin calls and native fetch without an Origin header need nothing.
    return next();
  }

  const allowed = allowedOrigins.includes(origin);
  if (allowed) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept, Authorization");
    res.setHeader("Access-Control-Expose-Headers", "X-Players-Updated-At, X-Players-Refreshed-At");
    res.setHeader("Access-Control-Max-Age", "86400");
  }
  res.setHeader("Vary", "Origin");

  if (req.method === "OPTIONS") {
    res.status(allowed ? 204 : 403).end();
    return;
  }

  next();
});

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  // Security routes carry device IDs, and beta routes carry feedback or crash
  // details. Their response bodies stay out of the request log; the method,
  // path, status and time still log.
  const sensitiveBody = path === "/api/security" || path.startsWith("/api/security/") ||
    path === "/api/beta" || path.startsWith("/api/beta/");
  let capturedJsonResponse: Record<string, any> | undefined = undefined;

  const originalResJson = res.json;
  res.json = function (bodyJson, ...args) {
    if (!sensitiveBody) capturedJsonResponse = bodyJson;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      recordRequestMetric(req.method, path, res.statusCode, duration);
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      if (capturedJsonResponse && !sensitiveBody) {
        logLine += ` :: ${JSON.stringify(capturedJsonResponse)}`;
      }

      if (logLine.length > 80) {
        logLine = logLine.slice(0, 79) + "…";
      }

      log(logLine);
    }
  });

  next();
});

(async () => {
  const server = await registerRoutes(app);
  void logPushConfigurationSummary();

  app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || err.statusCode || 500;

    // Log only a generic message, method, path and status. Request bodies,
    // query strings, stack traces and parser error objects can contain reader
    // data, so they never go to console output or the operations table.
    const safeMessage =
      status >= 500 ? "Unhandled server error." : "The request could not be processed.";
    console.error(`[express] ${req.method} ${req.path} -> ${status}: ${safeMessage}`);
    void recordError("express", new Error(safeMessage), {
      method: req.method,
      path: req.path,
      status,
    });
    res.status(status).json({ message: safeMessage });
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (app.get("env") === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  // Daily backup of the durable store (subscriptions, alert records, feed
  // health, error log). The first copy runs shortly after startup.
  startBackupScheduler();

  // Drop expired security flags and cap the table every six hours, off the
  // request path.
  startSecurityFlagMaintenanceScheduler();

  // Remove expired opt-in beta usage, crash and feedback rows after startup
  // and every six hours, even when no new beta events arrive.
  startBetaRetentionScheduler();

  // One process serves both the API and the client. The host sets PORT in
  // production; 3000 is the local default.
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST ?? "0.0.0.0";
  const reusePort = process.platform !== "win32";

  server.listen(
    {
      port,
      host,
      reusePort,
    },
    () => {
      log(`serving on ${host}:${port}`);
    }
  );
})();

process.on("unhandledRejection", (reason) => {
  console.error("[process] unhandled rejection:", reason);
  recordError("unhandledRejection", reason);
});

process.on("uncaughtException", (error) => {
  console.error("[process] uncaught exception:", error);
  recordError("uncaughtException", error);
  process.exit(1);
});
