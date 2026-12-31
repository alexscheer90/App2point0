import type { NextFunction, Request, Response } from "express";
import { LIVE_ACTIVITY_SECRET_HEADER } from "@shared/liveActivities";

/**
 * CORS for /api.
 *
 * A phone build loads its files from the device, so its requests to this API
 * come from a different origin. Set CORS_ORIGINS to a comma separated list of
 * public web origins. The two Capacitor origins are always allowed. When the
 * list is empty, only the Capacitor origins are allowed; arbitrary origins are
 * never reflected. Same-origin website requests need no CORS header and
 * continue to work.
 */

export const CAPACITOR_ORIGINS = ["capacitor://localhost", "https://localhost"] as const;

// The Live Activity credential header must be allowed for the two Capacitor
// origins, or the browser blocks token, status and stop calls before they reach
// the API. Keep this tied to the shared header constant.
const LIVE_ACTIVITY_SECRET_HEADER_NAME = LIVE_ACTIVITY_SECRET_HEADER.split("-")
  .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
  .join("-");

export const API_ALLOWED_HEADERS = [
  "Content-Type",
  "Accept",
  "Authorization",
  LIVE_ACTIVITY_SECRET_HEADER_NAME,
].join(", ");

/** Allowed origins: configured public web origins plus the phone shells. */
export function resolveAllowedOrigins(corsOrigins = process.env.CORS_ORIGINS ?? ""): string[] {
  return [
    ...corsOrigins
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
    // Phone shells load from the device, so always allow their origins even
    // when CORS_ORIGINS is set to a list.
    ...CAPACITOR_ORIGINS,
  ].filter((origin, index, list) => origin && list.indexOf(origin) === index);
}

/** Build the /api CORS guard for an explicit origin allowlist. */
export function createApiCors(allowedOrigins: readonly string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const origin = req.headers.origin;
    if (!origin) {
      // Same-origin calls and native fetch without an Origin header need nothing.
      next();
      return;
    }

    const allowed = allowedOrigins.includes(origin);
    if (allowed) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", API_ALLOWED_HEADERS);
      res.setHeader("Access-Control-Expose-Headers", "X-Players-Updated-At, X-Players-Refreshed-At");
      res.setHeader("Access-Control-Max-Age", "86400");
    }
    res.setHeader("Vary", "Origin");

    if (req.method === "OPTIONS") {
      res.status(allowed ? 204 : 403).end();
      return;
    }

    next();
  };
}
