// Fixed-window, in-memory rate limiter. Old entries are pruned so memory stays bounded.

export interface RateLimiter {
  /** Counts one hit for `key`; returns true when the key is over the limit. */
  hit(key: string): boolean;
  /** True when `key` has used up its hits in the current window (without counting a new one). */
  isLimited(key: string): boolean;
  readonly size: number;
}

export function createLimiter({ windowMs, max }: { windowMs: number; max: number }): RateLimiter {
  const hits = new Map<string, { n: number; t: number }>();

  const prune = setInterval(
    () => {
      const cutoff = Date.now() - windowMs;
      for (const [key, rec] of hits) if (rec.t <= cutoff) hits.delete(key);
    },
    Math.min(windowMs, 60_000),
  );
  prune.unref();

  return {
    hit(key) {
      const now = Date.now();
      let rec = hits.get(key);
      if (!rec || now - rec.t > windowMs) {
        rec = { n: 0, t: now };
        hits.set(key, rec);
      }
      rec.n += 1;
      return rec.n > max;
    },
    isLimited(key) {
      const rec = hits.get(key);
      return !!rec && Date.now() - rec.t <= windowMs && rec.n >= max;
    },
    get size() {
      return hits.size;
    },
  };
}
