import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createWhisperServer, type WhisperServer } from './server'
import { createParakeetReader } from './transcribe'

const CLIP = 'clip.wav'
/** The bundled Parakeet test clip: John F. Kennedy, 15.4 s, 16 kHz mono. */
export function speedClipPath(): string | undefined {
  const candidates = [
    process.resourcesPath && join(process.resourcesPath, 'speed', CLIP),
    join(__dirname, '../../resources/speed', CLIP),
    join(__dirname, '../../../resources/speed', CLIP),
    join(__dirname, '../../../../resources/speed', CLIP),
  ].filter((x): x is string => !!x)
  return candidates.find((c) => existsSync(c))
}

/** 16-bit PCM samples of a WAV file as floats */
export function readWav(buf: Buffer): Float32Array {
  let off = 12
  while (off + 8 <= buf.length) {
    const id = buf.toString('ascii', off, off + 4), size = buf.readUInt32LE(off + 4)
    if (id === 'data') {
      const n = Math.floor(Math.min(size, buf.length - off - 8) / 2), out = new Float32Array(n)
      for (let i = 0; i < n; i++) out[i] = buf.readInt16LE(off + 8 + i * 2) / 32768
      return out
    }
    off += 8 + size + (size % 2)
  }
  throw new Error('no data chunk')
}

/** the servers being timed right now: quitting takes them along */
const timing = new Set<WhisperServer>()
export function stopTiming() { for (const s of timing) s.kill(); timing.clear() }

/** Warm up Parakeet, then time its reading of the full clip. A timeout or no words means it cannot be adopted. */
export async function measureParakeet(model: string, o: { binary: string; clip: string; pidFile?: string; server?: (model: string) => WhisperServer }): Promise<number | null> {
  const srv = o.server?.(model) ?? createWhisperServer({ binary: o.binary, model, engine: 'parakeet', pidFile: o.pidFile, startTimeoutMs: 180_000, backoffMs: [0] })
  const samples = readWav(readFileSync(o.clip))
  const clipMs = samples.length / 16
  timing.add(srv)
  try {
    await srv.url()
    await createParakeetReader({ url: () => srv.url(), timeoutMs: 120_000 })({ track: 'them', startMs: 0, samples: samples.subarray(0, 3 * 16000) })
    const read = createParakeetReader({ url: () => srv.url(), timeoutMs: Math.round(clipMs * 2) })
    const t0 = performance.now()
    let heard = ''
    try { heard = (await read({ track: 'them', startMs: 0, samples })).text } catch (e) {
      if (e instanceof Error && e.name === 'TimeoutError') return null
      throw e
    }
    const rtf = Math.round(((performance.now() - t0) / clipMs) * 1000) / 1000
    if (heard.trim().split(/\s+/).filter(Boolean).length < 2) { console.warn('speed check: Parakeet heard no words in the clip'); return null }
    return rtf
  } finally {
    timing.delete(srv)
    await srv.stop()
  }
}

/** Fake mode reproduces a helper that will not start, or one that hears nothing. */
export const fakeParakeetTry = (trouble = process.env.YOGURT_FAKE_PARAKEET) => async (): Promise<number | null> => {
  if (trouble === 'broken') throw new Error('parakeet-server could not start (fake)')
  return trouble === 'deaf' ? null : 0.1
}
