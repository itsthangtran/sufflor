// Stock sync job: pulls stock levels from the ERP every 15 minutes and retries a failed pull 3 times.
export const SYNC_EVERY_MS = 15 * 60 * 1000
export const MAX_RETRIES = 3

export async function syncStock(pull: () => Promise<number>): Promise<number> {
  for (let attempt = 1; ; attempt++) {
    try { return await pull() } catch (e) { if (attempt >= MAX_RETRIES) throw e }
  }
}
