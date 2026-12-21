import type { Request, Response, NextFunction } from "express";

/**
 * Lightweight in-memory rate limiter for public API routes.
 * Each bucket is fixed-window, per caller and route scope.
 */

interface Bucket {
  count: number;
  resetAt: number;
}

export class FixedWindowLimiter {
  private buckets = new Map<string, Bucket>();
  private lastSweep = Date.now();

  constructor(
    private readonly windowMs: number,
    private readonly max: number,
  ) {}

  consume(key: string, now = Date.now()): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
    if (now - this.lastSweep > this.windowMs) {
      this.lastSweep = now;
      for (const [bucketKey, bucket] of Array.from(this.buckets.entries())) {
        if (bucket.resetAt <= now) this.buckets.delete(bucketKey);
      }
    }
    const existing = this.buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + this.windowMs });
      return { allowed: true, remaining: Math.max(0, this.max - 1), retryAfterSeconds: 0 };
    }
    existing.count += 1;
    if (existing.count > this.max) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
      };
    }
    return {
      allowed: true,
      remaining: Math.max(0, this.max - existing.count),
      retryAfterSeconds: 0,
    };
  }

  reset(): void {
    this.buckets.clear();
  }
}

export function clientKey(req: Request): string {
  const forwarded = req.ip || req.socket?.remoteAddress || "unknown";
  return forwarded.replace(/^::ffff:/, "");
}

export interface RateLimitOptions {
  scope: string;
  windowMs?: number;
  max: number;
  skip?: (req: Request) => boolean;
}

export function createRateLimiter(options: RateLimitOptions) {
  const limiter = new FixedWindowLimiter(options.windowMs ?? 60_000, options.max);
  return (req: Request, res: Response, next: NextFunction): void => {
    if (options.skip?.(req)) {
      next();
      return;
    }
    const result = limiter.consume(`${options.scope}:${clientKey(req)}`);
    res.setHeader("RateLimit-Limit", String(options.max));
    res.setHeader("RateLimit-Remaining", String(result.remaining));
    if (!result.allowed) {
      res.setHeader("Retry-After", String(result.retryAfterSeconds));
      res.status(429).json({
        error: "Too many requests. Wait a moment and try again.",
        retryAfterSeconds: result.retryAfterSeconds,
      });
      return;
    }
    next();
  };
}
