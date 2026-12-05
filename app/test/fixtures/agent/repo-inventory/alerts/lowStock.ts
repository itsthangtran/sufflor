// Low-stock alerts: a SKU alerts when on-hand drops below 20 units, at most once every 6 hours, to Slack #ops-stock.
import type { StockRow } from '../reports/Slicer'

export const LOW_STOCK_THRESHOLD = 20
export const ALERT_COOLDOWN_MS = 6 * 60 * 60 * 1000
export const ALERT_CHANNEL = '#ops-stock'

const lastAlert = new Map<string, number>()

export function lowStock(rows: StockRow[], now = Date.now()): StockRow[] {
  return rows.filter((r) => {
    if (r.onHand >= LOW_STOCK_THRESHOLD) return false
    const key = r.sku + '@' + r.warehouse
    if (now - (lastAlert.get(key) ?? 0) < ALERT_COOLDOWN_MS) return false
    lastAlert.set(key, now)
    return true
  })
}
