import { describe, expect, it } from 'vitest'
import { pick } from '../src/pick'
import { machines, models } from './fixtures'

const id = (c?: { model: { id: string } } | null) => c?.model.id

describe('pick', () => {
  it('lists models that cannot run, with why (M1 Max 32GB: 120B needs more memory)', () => {
    const r = pick(machines.m1max32, models)
    expect(r.unavailable.find((u) => u.model.id === 'gpt-oss-120b')).toMatchObject({ reason: 'memory' })
    // every catalog model is selectable, unavailable, or not offered here (a last resort or squeezed builds
    // where something better runs), never two of those
    const selectable = new Set([...r.all, ...(r.smarter ? [r.smarter] : [])].map((c) => c.model.id))
    for (const u of r.unavailable) expect(selectable.has(u.model.id)).toBe(false)
    expect(selectable.size + r.unavailable.length).toBe(models.length - 3)
  })
  it('a model that fits but would be painfully slow is unavailable for speed', () => {
    const dense = { ...models[4], id: 'dense-32b', builds: [{ ...models[4].builds[0], sizeGB: 12, paramsB: 32, activeParamsB: 32 }] }
    const r = pick({ ...machines.m1_16, totalRamGB: 32 }, [...models, dense])
    expect(r.unavailable.find((u) => u.model.id === 'dense-32b')?.reason).toBe('slow')
  })
  it('M1 Max 32GB → Gemma 4 26B, not lite', () => {
    const r = pick(machines.m1max32, models)
    expect(id(r.recommended)).toBe('gemma-4-26b-a4b')
    expect(r.liteMode).toBe(false)
    expect(r.recommended!.estTokPerSec).toBeGreaterThan(15)
  })
  it('M4 Pro 24GB → a model that leaves about 10 GB for macOS and the call (26B froze these Macs)', () => {
    const r = pick(machines.m4pro24, models)
    expect(id(r.recommended)).not.toBe('gemma-4-26b-a4b')
    expect(r.all.map((c) => c.model.id)).not.toContain('gemma-4-26b-a4b')
    const c = r.recommended!
    expect(c.build.sizeGB + (0.08 * c.contextSize) / 1024 + 1.5).toBeLessThanOrEqual(25.8 - 10)
  })
  it('the 10 GB left free changes nothing on 16 GB and 32 GB Macs', () => {
    expect(id(pick(machines.m3air16, models).recommended)).toBe('gemma-4-e4b')
    expect(id(pick(machines.m1max32, models).recommended)).toBe('gemma-4-26b-a4b')
  })
  it('M4 Max 128GB → biggest model', () => {
    expect(id(pick(machines.m4max128, models).recommended)).toBe('gpt-oss-120b')
  })
  it('base M1 16GB → Gemma 4 E4B, not lite', () => {
    const r = pick(machines.m1_16, models)
    expect(id(r.recommended)).toBe('gemma-4-e4b')
    expect(r.liteMode).toBe(false)
  })
  it('8GB Mac → Gemma 4 E4B Compact, not E2B', () => {
    const r = pick(machines.mac8, models)
    expect(id(r.recommended)).toBe('gemma-4-e4b-compact')
    expect(r.liteMode).toBe(false)
    expect(r.all.map((c) => c.model.id)).toContain('gemma-4-e2b')
  })
  it('nothing fits → recommended null, no crash', () => {
    const r = pick({ ...machines.mac8, totalRamGB: 4 }, models)
    expect(r.recommended).toBeNull()
    expect(r.all).toEqual([])
  })
  it('flags missing disk space', () => {
    const r = pick({ ...machines.m1max32, freeDiskGB: 20 }, models)
    expect(r.recommended!.needsDiskGB).toBeCloseTo(14.44 + 10 - 20, 1)
  })
  it('starter is the smallest starter model that fits', () => {
    expect(id(pick(machines.m1max32, models).starter)).toBe('gemma-4-e4b')
  })
  it('faster alternative is meaningfully faster than recommended', () => {
    const r = pick(machines.m4max128, models)
    expect(r.faster).toBeDefined()
    expect(r.faster!.estTokPerSec).toBeGreaterThan(r.recommended!.estTokPerSec * 1.5)
  })
})

describe('pick ranking', () => {
  it('equal agent score: full-context model beats one squeezed to 8k', () => {
    const squeezed = { ...models[4], id: 'squeezed', builds: [{ ...models[4].builds[0], sizeGB: 19.8 }] }
    const r = pick(machines.m1max32, [...models, squeezed])
    expect(r.all.find((c) => c.model.id === 'squeezed')?.contextSize).toBe(8192)
    expect(id(r.recommended)).toBe('gemma-4-26b-a4b')
  })
})

describe('models only for some computers', () => {
  const ids = (r: ReturnType<typeof pick>) => r.all.map((c) => c.model.id)
  it('Qwen3 1.7B only where nothing better fits', () => {
    expect(ids(pick(machines.m3air16, models))).not.toContain('qwen3-1.7b')
    expect(ids(pick(machines.m1max32, models))).not.toContain('qwen3-1.7b')
    expect(id(pick({ ...machines.mac8, totalRamGB: 6 }, models).recommended)).toBe('qwen3-1.7b')
  })
  it('E4B Compact is hidden wherever the full E4B runs well', () => {
    for (const hw of [machines.m1_16, machines.m3air16, machines.m1max32]) {
      expect(pick(hw, models).all.map((c) => c.model.id)).not.toContain('gemma-4-e4b-compact')
    }
  })
  it('a 16 GB Mac can try the squeezed Gemma 26B; E4B stays the pick', () => {
    const r = pick(machines.m3air16, models)
    expect(r.recommended?.model.id).toBe('gemma-4-e4b')
    expect(ids(r)).toContain('gemma-4-26b-a4b-compact')
  })
  it('where the full model fits, its squeezed version is not offered', () => {
    const r = pick(machines.m1max32, models)
    expect(ids(r)).toContain('gemma-4-26b-a4b')
    expect(ids(r)).not.toContain('gemma-4-26b-a4b-compact')
    expect(r.unavailable.map((u) => u.model.id)).not.toContain('gemma-4-26b-a4b-compact')
  })
})
