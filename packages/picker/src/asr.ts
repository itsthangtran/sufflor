import type { AsrChoice, Catalog, Hardware } from './types'

/**
 * The speech model for this Mac: the best one whose memory need fits (turbo on every Mac with 8 GB or more,
 * because the notes model never runs while recording on small Macs), small under that or when turbo failed
 * verification. The catalog lists them best first; last-resort entries are not primary Mac models.
 */
export function pickAsr(hw: Hardware, c: Catalog, opts: { exclude?: string[] } = {}): AsrChoice {
  const all = c.asr.filter((a) => !a.lastResort)
  const usable = all.filter((a) => !opts.exclude?.includes(a.id))
  const list = usable.length ? usable : all
  const model = list.find((a) => a.minMemGB <= hw.totalRamGB) ?? [...list].sort((a, b) => a.minMemGB - b.minMemGB)[0]
  const fallback = list.find((a) => a !== model && a.minMemGB <= model.minMemGB)
  return { model, ...(fallback ? { fallback } : {}) }
}

/**
 * One meeting is two tracks (the mic and the computer's sound) read live, so a model keeps up only if its careful
 * (final) reading of a clip takes at most half the clip's length.
 */
export const KEEPS_UP_RTF = 0.5
export const parakeetKeepsUp = (rtf: number | null): boolean => rtf !== null && rtf <= KEEPS_UP_RTF
