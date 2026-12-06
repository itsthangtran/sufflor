// Registers the stock sync with the cron runner. Skips a tick when the previous sync is still running.
import { SYNC_CRON } from '../config'

let running = false

export function schedule(cron: { add: (expr: string, fn: () => Promise<void>) => void }, sync: () => Promise<unknown>): void {
  cron.add(SYNC_CRON, async () => {
    if (running) return
    running = true
    try { await sync() } finally { running = false }
  })
}
