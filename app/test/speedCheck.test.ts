import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readWav, speedClipPath } from '../src/main/asr/speedCheck'

describe('the Parakeet acceptance clip', () => {
  it('ships a 15 s clip of speech, 16 kHz mono', () => {
    const clip = speedClipPath()
    expect(clip).toBeTruthy()
    const n = readWav(readFileSync(clip!)).length
    expect(n / 16000).toBeCloseTo(15.4, 1)
  })
})
