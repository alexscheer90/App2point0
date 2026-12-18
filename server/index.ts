import express, { type Request, Response, NextFunction } from "express";
import { registerRoutes } from "./routes";
import { setupVite, serveStatic, log } from "./vite";

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

/**
 * CORS for /api.
 *
 * A phone build loads its files from the device, so its requests to this API
 * come from a different origin. The API serves public data and has no login, so
 * it echoes the caller's origin and allows credentials (the client sends them).
 * Set CORS_ORIGINS to a comma separated list to limit the callers. Leave it
 * unset for the beta, which allows any origin.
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

  const allowed = allowedOrigins.length === 0 || allowedOrigins.includes(origin);
  if (allowed) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept, Authorization");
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
  let capturedJsonResponse: Record<string, any> | undefined = undefined;

  const originalResJson = res.json;
  res.json = function (bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      if (capturedJsonResponse) {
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

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";

    // Log it, and stop there. Re-throwing after the response is sent only hands the
    // error to Express's default handler, which logs the same stack a second time and
    // can tear down a response that is still streaming.
    console.error("[express] unhandled route error:", err);
    res.status(status).json({ message });
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (app.get("env") === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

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
