// Per-user rate limit for the revenue endpoints: 60 requests per minute, then HTTP 429.
export const LIMIT_PER_MINUTE = 60
const hits = new Map<string, number[]>()

export function allow(user: string, now = Date.now()): boolean {
  const recent = (hits.get(user) ?? []).filter((t) => now - t < 60_000)
  if (recent.length >= LIMIT_PER_MINUTE) return false
  hits.set(user, [...recent, now])
  return true
}
