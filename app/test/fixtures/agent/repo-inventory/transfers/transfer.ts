// Warehouse transfers: up to 500 units per transfer; above 200 units a manager must approve.
export const MAX_UNITS = 500
export const APPROVAL_ABOVE = 200

export type Transfer = { sku: string; from: string; to: string; units: number }

export function check(t: Transfer): 'ok' | 'needs-approval' {
  if (t.from === t.to) throw new Error('same warehouse')
  if (t.units < 1 || t.units > MAX_UNITS) throw new Error(`units must be 1..${MAX_UNITS}`)
  return t.units > APPROVAL_ABOVE ? 'needs-approval' : 'ok'
}
