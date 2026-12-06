// Currency conversion: all stored amounts are in USD, reports convert on read with a static rate table.
export const BASE_CURRENCY = 'USD'
export const RATES: Record<string, number> = { USD: 1, EUR: 0.92, GBP: 0.79, JPY: 151.4 }
export const RATES_UPDATED = '2026-10-01' // rates are refreshed by hand, there is no live feed yet

export function convert(amountUsd: number, to: string): number {
  const rate = RATES[to]
  if (rate === undefined) throw new Error(`unsupported currency ${to}`)
  return to === 'JPY' ? Math.round(amountUsd * rate) : Math.round(amountUsd * rate * 100) / 100
}
