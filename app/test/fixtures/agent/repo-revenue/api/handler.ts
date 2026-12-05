// HTTP handler for GET /revenue?region=&currency=: rate limit, cache, query, convert.
import { REPORT_CURRENCY } from '../config'
import { cacheGet, cacheSet } from './cache'
import { convert } from './currency'
import { allow } from './rateLimit'
import { fetchRevenue, type Db, type RevenueRow } from './revenue'

export async function getRevenue(db: Db, user: string, region?: string, currency = REPORT_CURRENCY): Promise<{ status: number; rows: RevenueRow[] }> {
  if (!allow(user)) return { status: 429, rows: [] }
  const key = `${region ?? 'all'}`
  let rows = cacheGet<RevenueRow[]>(key)
  if (!rows) { rows = await fetchRevenue(db, region); cacheSet(key, rows) }
  return { status: 200, rows: rows.map((r) => ({ ...r, amount: convert(r.amount, currency) })) }
}
