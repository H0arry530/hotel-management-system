// Fixed-window, in-memory rate limiter. Old entries are pruned so memory stays bounded.

function createLimiter({ windowMs, max }) {
  const hits = new Map(); // key -> { n, t }

  const prune = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, rec] of hits) if (rec.t <= cutoff) hits.delete(key);
  }, Math.min(windowMs, 60 * 1000));
  prune.unref();

  return {
    /** Counts one hit for `key`; returns true when the key is over the limit. */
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
    reset(key) { hits.delete(key); },
    get size() { return hits.size; },
  };
}

module.exports = { createLimiter };
