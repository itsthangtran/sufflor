// Nightly import of orders from billing; clears the cache when it finishes. Runs at 01:30 UTC, half an hour before the export.
import { cacheClear } from '../api/cache'

export const IMPORT_CRON = '30 1 * * *'

export async function runImport(load: () => Promise<number>): Promise<number> {
  const n = await load()
  cacheClear()
  return n
}
