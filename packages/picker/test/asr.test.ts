import { describe, expect, it } from 'vitest'
import { parakeetKeepsUp, pickAsr } from '../src/asr'
import { machines } from './fixtures'
import real from '../../../catalog/catalog.json'
import type { Catalog } from '../src/types'

const catalog = real as unknown as Catalog

describe('pickAsr', () => {
  it('turbo on a 32 GB Mac', () => {
    expect(pickAsr(machines.m1max32, catalog).model.id).toBe('whisper-large-v3-turbo-q5_0')
  })
  it('turbo on an 8 GB Mac (the notes model never runs while recording)', () => {
    expect(pickAsr(machines.mac8, catalog).model.id).toBe('whisper-large-v3-turbo-q5_0')
  })
  it('turbo on 16 GB and 128 GB', () => {
    expect(pickAsr(machines.m3air16, catalog).model.id).toBe('whisper-large-v3-turbo-q5_0')
    expect(pickAsr(machines.m4max128, catalog).model.id).toBe('whisper-large-v3-turbo-q5_0')
  })
  it('small on a machine with under 8 GB', () => {
    expect(pickAsr({ ...machines.mac8, totalRamGB: 6 }, catalog).model.id).toBe('whisper-small-q5_1')
  })
  it('names small as the fallback when turbo is picked', () => {
    expect(pickAsr(machines.m1max32, catalog).fallback?.id).toBe('whisper-small-q5_1')
    expect(pickAsr({ ...machines.mac8, totalRamGB: 6 }, catalog).fallback).toBeUndefined()
  })
  it('skips a model that failed verification', () => {
    expect(pickAsr(machines.m1max32, catalog, { exclude: ['whisper-large-v3-turbo-q5_0'] }).model.id).toBe('whisper-small-q5_1')
  })
})

describe('Parakeet acceptance', () => {
  it('must transcribe within half the clip length to keep up with two tracks', () => {
    expect(parakeetKeepsUp(0.5)).toBe(true)
    expect(parakeetKeepsUp(0.51)).toBe(false)
    expect(parakeetKeepsUp(null)).toBe(false)
  })
  it('does not replace the catalog’s Whisper choices or their checksums', () => {
    expect(catalog.asr.map((a) => a.id)).not.toContain(catalog.parakeet!.id)
    for (const a of catalog.asr) expect(a.sha256).toMatch(/^[a-f0-9]{64}$/)
  })
})
