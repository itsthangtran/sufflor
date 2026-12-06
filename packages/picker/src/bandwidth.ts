import type { Hardware } from './types'

/** Memory bandwidth in GB/s. Longest matching key wins. */
const TABLE: Record<string, number> = {
  'Apple M1': 68, 'Apple M1 Pro': 200, 'Apple M1 Max': 400, 'Apple M1 Ultra': 800,
  'Apple M2': 100, 'Apple M2 Pro': 200, 'Apple M2 Max': 400, 'Apple M2 Ultra': 800,
  'Apple M3': 100, 'Apple M3 Pro': 150, 'Apple M3 Max': 400, 'Apple M3 Ultra': 819,
  'Apple M4': 120, 'Apple M4 Pro': 273, 'Apple M4 Max': 546,
  'Apple M5': 153,
}
const KEYS = Object.keys(TABLE).sort((a, b) => b.length - a.length)

const lookup = (name: string) => KEYS.find((k) => name.includes(k))

export function bandwidthGBs(hw: Hardware): number {
  const k = lookup(hw.gpu.name) ?? lookup(hw.cpuModel)
  return k ? TABLE[k] : 100
}
