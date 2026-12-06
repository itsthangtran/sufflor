import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { validateCatalog, type Catalog, type Hardware } from '@yogurt/picker'
import bundled from '../../catalog/catalog.json'
import licenses from '../../catalog/licenses.json'
import { SetupController, type ParakeetDeps, type SetupDeps } from '../src/main/setup'
import { fakeDownloadDeps } from '../src/main/fake'
import { ChecksumError, type DownloadDeps } from '../src/main/downloader'

const catalog = bundled as unknown as Catalog
const mac: Hardware = { os: 'darwin', arch: 'arm64', cpuModel: 'Apple M1 Max', totalRamGB: 32, freeDiskGB: 500, gpu: { kind: 'unified', name: 'Apple M1 Max', vramGB: 0 } }

const file = (url: string) => decodeURIComponent(new URL(url).pathname.split('/').pop()!)
const asr = (id: string) => catalog.asr.find((a) => a.id === id)!
const PARAKEET = file(catalog.parakeet!.url), BASE = file(asr('whisper-base-q5_1').url), SMALL = file(asr('whisper-small-q5_1').url), TURBO = file(asr('whisper-large-v3-turbo-q5_0').url)

/** downloads that record what was asked for; `hold` keeps chosen files back until released, `fail` makes them arrive damaged */
function recorder(o: { hold?: (name: string) => boolean; fail?: (name: string) => boolean } = {}) {
  const asked: string[] = []
  const released: (() => void)[] = []
  const inner = fakeDownloadDeps({ stepMs: 0 })
  const download: DownloadDeps['download'] = async (url, dir, name, onProgress, signal) => {
    asked.push(file(url))
    if (o.hold?.(file(url))) await new Promise<void>((r) => released.push(r))
    if (o.fail?.(file(url))) throw new ChecksumError('damaged')
    return inner.download(url, dir, name, onProgress, signal)
  }
  return { asked, release: () => released.splice(0).forEach((r) => r()), deps: { ...inner, download } as DownloadDeps }
}

const parakeet = (over: Partial<ParakeetDeps> = {}): ParakeetDeps => ({ off: () => null, wantsWhisper: () => false, quietPollMs: 1, ...over })

/** a profile that already transcribes with these whisper models, as every install before Parakeet does */
function profileWith(...names: string[]) {
  const root = mkdtempSync(join(tmpdir(), 'yogurt-setup-pk-'))
  mkdirSync(join(root, 'asr'), { recursive: true })
  for (const n of names) { writeFileSync(join(root, 'asr', n), 'fake'); writeFileSync(join(root, 'asr', n + '.ok'), 'FAKE') }
  return root
}

function setup(over: Partial<SetupDeps> = {}, rec = recorder()) {
  const root = over.modelsDir ?? mkdtempSync(join(tmpdir(), 'yogurt-setup-pk-'))
  const c = new SetupController({ getHardware: async () => mac, getCatalog: async () => catalog, modelsDir: root, download: rec.deps, sha256Override: 'FAKE', retryDelaysMs: [0, 0], parakeet: parakeet(), ...over })
  return { c, root, rec }
}

describe('the catalog', () => {
  it('has Parakeet TDT 0.6B v3 q8_0, pinned to a revision with its checksum and size, and names the whisper that hears languages', () => {
    const p = catalog.parakeet!
    expect(p.url).toBe('https://huggingface.co/ggml-org/parakeet-GGUF/resolve/35156454d1a39de06863303dd209fd2bed6ee079/ggml-parakeet-tdt-0.6b-v3-q8_0.bin')
    expect(p.sha256).toBe('4d64e9e96c2792186d072fde0034df0ad670cf680a2f53069052ead827fd600e')
    expect(p.bytes).toBe(668757119)
    expect(p.languageId).toBe('whisper-base-q5_1')
    expect(asr(p.languageId).bytes).toBeLessThan(70e6)
    expect(validateCatalog(bundled, licenses).ok).toBe(true)
  })
  it('a Parakeet entry that names no whisper in the catalog, or a licence not on the list, is refused', () => {
    const bad = validateCatalog({ ...bundled, parakeet: { ...bundled.parakeet, languageId: 'whisper-nowhere' } }, licenses)
    expect(bad.ok).toBe(false)
    expect(validateCatalog(bundled, licenses.filter((l) => l !== 'CC-BY-4.0')).ok).toBe(false)
  })
})

describe('a new install', () => {
  it('a Mac downloads Parakeet and whisper base, nothing bigger, and is ready', async () => {
    const { c, rec } = setup()
    await c.start(); await c.idle()
    expect(c.state.phase).toBe('ready')
    expect(rec.asked.slice(0, 2)).toEqual([PARAKEET, BASE])
    expect(rec.asked).not.toContain(TURBO)
    expect(rec.asked).not.toContain(SMALL)
    const i = c.installed()!
    expect(i.parakeet).toContain(PARAKEET)
    expect(i.lid).toContain(BASE)
    // never without a whisper: the small one reads what Parakeet can't until a bigger one is wanted
    expect(i.asr).toBe(i.lid)
  })
  it('the next start finds both in place and downloads no speech model', async () => {
    const first = setup()
    await first.c.start(); await first.c.idle()
    const again = setup({ modelsDir: first.root })
    await again.c.start(); await again.c.idle()
    expect(again.rec.asked.filter((n) => n.endsWith('.bin'))).toEqual([])
    expect(again.c.installed()).toMatchObject({ parakeet: expect.stringContaining(PARAKEET), lid: expect.stringContaining(BASE) })
  })
  it('the bigger whisper comes in the background once a language Parakeet does not cover is wanted', async () => {
    const { c, rec } = setup()
    await c.start(); await c.idle()
    expect(rec.asked).not.toContain(TURBO)
    c.wantWhisper()
    c.wantWhisper()
    await c.idle()
    expect(rec.asked.filter((n) => n === TURBO)).toHaveLength(1)
    expect(c.installed()).toMatchObject({ asr: expect.stringContaining(TURBO), lid: expect.stringContaining(BASE), parakeet: expect.stringContaining(PARAKEET) })
  })
  it('wanted from the start (the computer speaks a language Parakeet does not cover): ready does not wait for it', async () => {
    const rec = recorder({ hold: (n) => n === TURBO })
    const { c } = setup({ parakeet: parakeet({ wantsWhisper: () => true }) }, rec)
    await c.start()
    expect(c.state.phase).toBe('ready')
    expect(c.installed()!.asr).toContain(BASE)
    await vi.waitFor(() => expect(rec.asked).toContain(TURBO))
    rec.release()
    await c.idle()
    expect(c.installed()!.asr).toContain(TURBO)
  })
  it('Parakeet arriving damaged twice leaves nobody without transcription: whisper as before', async () => {
    const rec = recorder({ fail: (n) => n === PARAKEET })
    const { c } = setup({}, rec)
    await c.start(); await c.idle()
    expect(c.state.phase).toBe('ready')
    expect(c.installed()!.asr).toContain(TURBO)
    expect(c.installed()!.parakeet).toBeUndefined()
  })
})

describe('the kill switch', () => {
  it('with Parakeet off nothing of it is downloaded: turbo as before', async () => {
    const { c, rec } = setup({ parakeet: parakeet({ off: () => 'YOGURT_ASR=whisper' }) })
    const log = vi.spyOn(console, 'info').mockImplementation(() => {})
    try {
      await c.start(); await c.idle()
      expect(rec.asked[0]).toBe(TURBO)
      expect(rec.asked).not.toContain(PARAKEET)
      expect(c.installed()!.parakeet).toBeUndefined()
      expect(log.mock.calls.map((a) => a.join(' ')).join('\n')).toMatch(/ASR Parakeet is not used.*YOGURT_ASR=whisper/)
    } finally { log.mockRestore() }
  })
  it('switched off on an install that has Parakeet: its files stay, and whisper reads everything', async () => {
    const first = setup()
    await first.c.start(); await first.c.idle()
    const off = setup({ modelsDir: first.root, parakeet: parakeet({ off: () => 'YOGURT_ASR=whisper' }) })
    await off.c.start(); await off.c.idle()
    expect(off.c.installed()!.parakeet).toBeUndefined()
    expect(off.c.installed()!.asr).toContain(TURBO)
    expect(existsSync(join(first.root, 'asr', PARAKEET))).toBe(true)
  })
})

describe('an install from before Parakeet', () => {
  it('a Mac is ready at once on the whisper it has, and keeps it until Parakeet is downloaded and checked', async () => {
    const rec = recorder({ hold: (n) => n === PARAKEET })
    const { c } = setup({ modelsDir: profileWith(TURBO) }, rec)
    await c.start()
    expect(c.state.phase).toBe('ready')
    expect(c.installed()).toMatchObject({ asr: expect.stringContaining(TURBO) })
    expect(c.installed()!.parakeet).toBeUndefined()
    await vi.waitFor(() => expect(rec.asked).toContain(PARAKEET))
    // still downloading: whisper only
    expect(c.installed()!.parakeet).toBeUndefined()
    rec.release()
    await c.idle()
    expect(c.installed()).toMatchObject({ asr: expect.stringContaining(TURBO), parakeet: expect.stringContaining(PARAKEET), lid: expect.stringContaining(BASE) })
    expect(rec.asked).toContain(BASE)
  })
  it('a download that fails changes nothing, and the next start tries again', async () => {
    const root = profileWith(TURBO)
    const failing = recorder()
    const real = failing.deps.download
    failing.deps.download = async (url, ...rest) => { if (file(url) === PARAKEET) throw new Error('fetch failed'); return real(url, ...rest) }
    const first = setup({ modelsDir: root }, failing)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      await first.c.start(); await first.c.idle()
      expect(first.c.state.phase).toBe('ready')
      expect(first.c.installed()!.asr).toContain(TURBO)
      expect(first.c.installed()!.parakeet).toBeUndefined()
    } finally { warn.mockRestore() }
    const next = setup({ modelsDir: root })
    await next.c.start(); await next.c.idle()
    expect(next.c.installed()!.parakeet).toContain(PARAKEET)
  })
  it('once Parakeet is in, later starts use it from the beginning and keep the bigger whisper for other languages', async () => {
    const root = profileWith(TURBO)
    const first = setup({ modelsDir: root })
    await first.c.start(); await first.c.idle()
    const rec = recorder({ hold: () => true })
    const next = setup({ modelsDir: root }, rec)
    void next.c.start()
    await vi.waitFor(() => expect(next.c.state.phase).toBe('ready'))
    expect(next.c.installed()).toMatchObject({ asr: expect.stringContaining(TURBO), parakeet: expect.stringContaining(PARAKEET), lid: expect.stringContaining(BASE) })
    rec.release()
  })
})

describe('Parakeet is tried before it is adopted', () => {
  const quiet = () => { const w = vi.spyOn(console, 'warn').mockImplementation(() => {}); return () => w.mockRestore() }

  it('a Mac tries it once on the bundled clip, the way meetings run it, before a new install adopts it', async () => {
    const tried: string[] = []
    const first = setup({ parakeet: parakeet({ measure: async (m) => { tried.push(m); return 0.01 } }) })
    await first.c.start(); await first.c.idle()
    expect(tried).toHaveLength(1)
    expect(tried[0]).toContain(PARAKEET)
    expect(first.c.installed()!.parakeet).toContain(PARAKEET)
    expect(first.rec.asked).not.toContain(TURBO)
    // it passed: later starts don't try it again
    const next = setup({ modelsDir: first.root, parakeet: parakeet({ measure: async (m) => { tried.push(m); return 0.01 } }) })
    await next.c.start(); await next.c.idle()
    expect(tried).toHaveLength(1)
    expect(next.c.installed()!.parakeet).toContain(PARAKEET)
  })
  it('falls back to Whisper when Parakeet is too slow, deaf, or cannot start, then retries at the next start', async () => {
    const restore = quiet()
    try {
      for (const broken of [async () => 0.51, async () => null, async () => { throw new Error('Metal: no device') }]) {
        const first = setup({ parakeet: parakeet({ measure: broken }) })
        await first.c.start(); await first.c.idle()
        expect(first.c.state.phase).toBe('ready')
        expect(first.c.installed()!.parakeet).toBeUndefined()
        expect(first.c.installed()!.asr).toContain(TURBO)
        let tries = 0
        const next = setup({ modelsDir: first.root, parakeet: parakeet({ measure: async () => { tries++; return 0.01 } }) })
        await next.c.start(); await next.c.idle()
        expect(tries).toBe(1)
        expect(next.c.installed()).toMatchObject({ asr: expect.stringContaining(TURBO), parakeet: expect.stringContaining(PARAKEET) })
      }
    } finally { restore() }
  })
  it('a Mac from before Parakeet: downloaded in the background, tried, and only then used', async () => {
    const restore = quiet()
    try {
      const bad = setup({ modelsDir: profileWith(TURBO), parakeet: parakeet({ measure: async () => null }) })
      await bad.c.start(); await bad.c.idle()
      expect(bad.c.installed()!.parakeet).toBeUndefined()
      const good = setup({ modelsDir: profileWith(TURBO), parakeet: parakeet({ measure: async () => 0.01 }) })
      await good.c.start(); await good.c.idle()
      expect(good.c.installed()!.parakeet).toContain(PARAKEET)
    } finally { restore() }
  })
  it('a meeting that starts while Parakeet is timed in the background: that time is thrown away, and it is timed again once the meeting is over', async () => {
    let meeting = false, tries = 0
    const measure = async () => { tries++; if (tries === 1) { meeting = true; setTimeout(() => { meeting = false }, 30); return 0.9 } return 0.2 }
    const { c, root } = setup({ modelsDir: profileWith(TURBO), parakeet: parakeet({ measure, quiet: () => !meeting }) })
    await c.start(); await c.idle()
    expect(tries).toBe(2)
    expect(existsSync(join(root, 'asr', PARAKEET + '.tested'))).toBe(true)
    expect(c.installed()!.parakeet).toContain(PARAKEET)
  })
  it('tells when the bigger whisper is in, so meetings the small one read can be read again', async () => {
    const { c } = setup()
    const landed: number[] = []
    c.onWhisper(() => landed.push(1))
    await c.start(); await c.idle()
    expect(landed).toEqual([])
    c.wantWhisper()
    await c.idle()
    expect(landed).toEqual([1])
  })
})
