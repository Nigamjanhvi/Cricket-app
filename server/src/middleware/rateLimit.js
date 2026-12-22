const DEFAULT_WINDOW_MS = 10_000;
const DEFAULT_MAX_REQUESTS = 5;

/**
 * Sliding-window per-user rate limiter middleware.
 * Returns HTTP 429 { error: "Rate limit exceeded" } when exceeded.
 */
export function createUserRateLimiter({
  windowMs = DEFAULT_WINDOW_MS,
  maxRequests = DEFAULT_MAX_REQUESTS,
} = {}) {
  /** @type {Map<string, number[]>} */
  const buckets = new Map();

  // Periodically prune expired user entries so memory stays bounded.
  const cleanup = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, timestamps] of buckets.entries()) {
      const fresh = timestamps.filter((ts) => ts > cutoff);
      if (fresh.length === 0) {
        buckets.delete(key);
      } else {
        buckets.set(key, fresh);
      }
    }
  }, windowMs * 3);
  cleanup.unref?.();

  return function rateLimitMiddleware(req, res, next) {
    const key = req.user?.id ? `user:${req.user.id}` : `ip:${req.ip ?? 'unknown'}`;
    const now = Date.now();
    const cutoff = now - windowMs;

    const existing = buckets.get(key) ?? [];
    const recent = existing.filter((ts) => ts > cutoff);

    if (recent.length >= maxRequests) {
      buckets.set(key, recent);
      const retryAfterSec = Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000));
      res.set('Retry-After', String(retryAfterSec));
      return res.status(429).json({ error: 'Rate limit exceeded' });
    }

    recent.push(now);
    buckets.set(key, recent);
    return next();
  };
}

export const chatRateLimiter = createUserRateLimiter({
  windowMs: 10_000,
  maxRequests: 5,
});
