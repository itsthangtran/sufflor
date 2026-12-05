// Revenue report slicer: narrows the revenue table on screen by date range and product. It has no region filter.
import type { RevenueRow } from '../api/revenue'

export type SlicerState = { from: string; to: string; products: string[] }

export function applySlicer(rows: RevenueRow[], s: SlicerState): RevenueRow[] {
  return rows.filter((r) => r.date >= s.from && r.date <= s.to && (s.products.length === 0 || s.products.includes(r.product)))
}
