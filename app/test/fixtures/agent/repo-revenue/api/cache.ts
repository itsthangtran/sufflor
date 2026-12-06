// In-memory cache in front of fetchRevenue. Entries live 300 seconds and the cache holds at most 50 keys.
export const CACHE_TTL_MS = 300 * 1000
export const CACHE_MAX_KEYS = 50

const entries = new Map<string, { at: number; value: unknown }>()

export function cacheGet<T>(key: string, now = Date.now()): T | undefined {
  const e = entries.get(key)
  if (!e || now - e.at > CACHE_TTL_MS) return undefined
  return e.value as T
}

export function cacheSet(key: string, value: unknown, now = Date.now()): void {
  if (entries.size >= CACHE_MAX_KEYS) entries.delete(entries.keys().next().value as string)
  entries.set(key, { at: now, value })
}

// Writes from the nightly import must call this, otherwise reports show stale rows for up to 5 minutes.
export function cacheClear(): void {
  entries.clear()
}
