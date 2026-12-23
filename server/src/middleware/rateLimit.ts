import type { NextFunction, Request, Response } from "express";

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Lightweight zero-dependency sliding-window rate limiter.
 * Bounded in memory via periodic pruning of expired buckets.
 */
export class RateLimiter {
  private buckets = new Map<string, Bucket>();
  private readonly max: number;
  private readonly windowMs: number;
  private pruneTimer: ReturnType<typeof setInterval>;

  constructor(max: number, windowMs: number) {
    this.max = max;
    this.windowMs = windowMs;
    this.pruneTimer = setInterval(() => this.prune(), Math.max(windowMs, 60_000));
    this.pruneTimer.unref?.();
  }

  allow(key: string): boolean {
    const now = Date.now();
    const existing = this.buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + this.windowMs });
      return true;
    }
    if (existing.count >= this.max) {
      return false;
    }
    existing.count += 1;
    return true;
  }

  retryAfterSeconds(key: string): number {
    const existing = this.buckets.get(key);
    if (!existing) return Math.ceil(this.windowMs / 1000);
    return Math.max(1, Math.ceil((existing.resetAt - Date.now()) / 1000));
  }

  private prune(): void {
    const now = Date.now();
    for (const [k, v] of this.buckets.entries()) {
      if (v.resetAt <= now) this.buckets.delete(k);
    }
  }

  dispose(): void {
    clearInterval(this.pruneTimer);
    this.buckets.clear();
  }
}

export function httpRateLimit(options: { max: number; windowMs: number; message?: string }) {
  const limiter = new RateLimiter(options.max, options.windowMs);
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    if (!limiter.allow(ip)) {
      res.setHeader("Retry-After", String(limiter.retryAfterSeconds(ip)));
      res.status(429).json({
        error: options.message ?? "Too many requests. Please slow down.",
        code: "rate_limited",
      });
      return;
    }
    next();
  };
}
