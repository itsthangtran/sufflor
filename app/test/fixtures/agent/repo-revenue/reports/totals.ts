// Totals row under the revenue table: sums the rows the slicer lets through, per product.
import type { RevenueRow } from '../api/revenue'

export function totalsByProduct(rows: RevenueRow[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const r of rows) out[r.product] = (out[r.product] ?? 0) + r.amount
  return out
}
