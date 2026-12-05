// Retry delay for a failed ERP pull: 2 s, 4 s, 8 s, capped at 60 s, with up to 20% random jitter.
import { BACKOFF_BASE_MS, BACKOFF_FACTOR, BACKOFF_MAX_MS } from '../config'

export function backoffMs(attempt: number, random = Math.random): number {
  const base = Math.min(BACKOFF_BASE_MS * BACKOFF_FACTOR ** (attempt - 1), BACKOFF_MAX_MS)
  return Math.round(base * (1 + 0.2 * random()))
}
