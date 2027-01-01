export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  nowFn?: () => number;
  maxBuckets?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterMs: number;
}

/**
 * Lightweight in-memory sliding-window rate limiter with stale bucket pruning.
 * Effective per Cloud Run instance (--max=1 on Starter Tier).
 */
export function createRateLimiter(options: RateLimiterOptions) {
  const { windowMs, maxRequests, nowFn = Date.now, maxBuckets = 2000 } = options;
  const buckets = new Map<string, number[]>();

  function prune(now: number): void {
    const cutoff = now - windowMs;
    for (const [key, timestamps] of buckets) {
      const kept = timestamps.filter((t) => t > cutoff);
      if (kept.length === 0) {
        buckets.delete(key);
      } else {
        buckets.set(key, kept);
      }
    }
    // Hard cap on tracked keys to bound memory under spray attacks
    if (buckets.size > maxBuckets) {
      const overflow = buckets.size - maxBuckets;
      let removed = 0;
      for (const key of buckets.keys()) {
        buckets.delete(key);
        removed += 1;
        if (removed >= overflow) break;
      }
    }
  }

  return {
    check(key: string): RateLimitResult {
      const now = nowFn();
      const cutoff = now - windowMs;

      if (buckets.size > maxBuckets / 2) {
        prune(now);
      }

      const existing = (buckets.get(key) ?? []).filter((t) => t > cutoff);
      if (existing.length >= maxRequests) {
        const oldest = existing[0] ?? now;
        const retryAfterMs = Math.max(250, oldest + windowMs - now);
        buckets.set(key, existing);
        return { allowed: false, retryAfterMs };
      }

      existing.push(now);
      buckets.set(key, existing);
      return { allowed: true, retryAfterMs: 0 };
    },
  };
}
