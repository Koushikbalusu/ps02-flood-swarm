/**
 * Tiny in-memory throttle for public Gemini parsing and scenario
 * mutations. Per (key, route) sliding window. No dependency needed.
 * Note: per-instance only — sufficient as abuse friction for a demo.
 */
const hits = new Map<string, number[]>();

export function throttle(key: string, route: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const k = `${route}:${key}`;
  const times = (hits.get(k) ?? []).filter((t) => now - t < windowMs);
  if (times.length >= limit) return false;
  times.push(now);
  hits.set(k, times);
  return true;
}
