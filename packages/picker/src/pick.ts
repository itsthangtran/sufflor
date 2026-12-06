import { bandwidthGBs } from './bandwidth'
import type { CatalogBuild, CatalogModel, Choice, Hardware, PickResult } from './types'

export const MIN_TOK_PER_SEC = 15
export const LITE_AGENT_SCORE = 5
const SMARTER_MIN_TOK_PER_SEC = 5
const KV_GB_PER_1K = 0.08
const OVERHEAD_GB = 1.5
const DISK_HEADROOM_GB = 10
const EFFICIENCY = 0.75
const CONTEXTS = [16384, 8192]
/**
 * What a Mac's models may use: 70%, but never so much that less than 10 GB is left for macOS, the call app and a browser.
 * 70% alone gave a 24 GB Mac the 26B notes model, which froze it. Up to 20 GB stays at 70% (5 GB or so left): the cap
 * would leave them only the smallest models, and the app never runs the notes model there while recording.
 */
const MAC_LEFT_FREE_GB = 10
function unifiedGB(totalGB: number): number {
  return totalGB <= 20 ? totalGB * 0.7 : Math.min(totalGB * 0.7, totalGB - MAC_LEFT_FREE_GB)
}

function evaluate(hw: Hardware, model: CatalogModel, build: CatalogBuild, memGB: number, bandwidth: number): Choice | null {
  const ctx = CONTEXTS.find((c) => c <= model.contextMax && build.sizeGB + (KV_GB_PER_1K * c) / 1024 + OVERHEAD_GB <= memGB)
  if (!ctx) return null
  const bytesPerToken = build.sizeGB * (build.activeParamsB / build.paramsB)
  const estTokPerSec = Math.round((1 / (bytesPerToken / bandwidth)) * EFFICIENCY * 10) / 10
  return {
    model, build, contextSize: ctx, estTokPerSec, device: 'gpu',
    needsDiskGB: Math.max(0, Math.round((build.sizeGB + DISK_HEADROOM_GB - hw.freeDiskGB) * 100) / 100),
  }
}

// Agent tasks need room: among equal agent scores, full context beats a squeezed one.
const rank = (a: Choice, b: Choice) =>
  b.model.agentScore - a.model.agentScore ||
  b.contextSize - a.contextSize ||
  b.model.chatScore - a.model.chatScore ||
  b.estTokPerSec - a.estTokPerSec

export function pick(hw: Hardware, models: CatalogModel[], opts: { minTokPerSec?: number } = {}): PickResult {
  const minTok = opts.minTokPerSec ?? MIN_TOK_PER_SEC
  const memGB = unifiedGB(hw.totalRamGB), bandwidth = bandwidthGBs(hw)
  const runs = models
    .map((m) => m.builds.map((b) => evaluate(hw, m, b, memGB, bandwidth)).filter((c): c is Choice => c !== null).sort(rank)[0])
    .filter((c): c is Choice => !!c)
  // a last-resort model or a squeezed build isn't offered where something better runs well
  const good = new Set(runs.filter((c) => c.estTokPerSec >= minTok && !c.model.lastResort).map((c) => c.model.id))
  const hidden = new Set(models.filter((m) => (m.lastResort && good.size > 0) || (m.squeezedOf && good.has(m.squeezedOf))).map((m) => m.id))
  const fitting = runs.filter((c) => !hidden.has(c.model.id))

  const all = fitting.filter((c) => c.estTokPerSec >= minTok).sort(rank)
  const recommended = all[0] ?? null

  const smarter = recommended
    ? fitting
        .filter((c) => c.estTokPerSec < minTok && c.estTokPerSec >= SMARTER_MIN_TOK_PER_SEC && c.model.agentScore > recommended.model.agentScore)
        .sort(rank)[0]
    : undefined

  const faster = recommended
    ? all.filter((c) => c !== recommended && c.estTokPerSec > recommended.estTokPerSec * 1.5).sort(rank)[0]
    : undefined

  const starter = fitting.filter((c) => c.model.starter).sort((a, b) => a.build.sizeGB - b.build.sizeGB)[0] ?? null

  const selectable = new Set([...all, ...(smarter ? [smarter] : [])].map((c) => c.model.id))
  const fittingIds = new Set(fitting.map((c) => c.model.id))
  const unavailable = models
    .filter((m) => !selectable.has(m.id) && !hidden.has(m.id))
    .map((m) => ({ model: m, reason: fittingIds.has(m.id) ? ('slow' as const) : ('memory' as const) }))

  return {
    recommended, all, starter, faster, smarter, unavailable,
    liteMode: !recommended || recommended.model.agentScore < LITE_AGENT_SCORE,
  }
}
