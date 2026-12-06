import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, it } from 'vitest'

// The Mac release smoke runs Whisper and Parakeet without the app bundler.
const LOADED_BY_SMOKE = ['src/main/asr/server.ts', 'src/main/asr/transcribe.ts', 'src/main/asr/parakeet.ts']

it.each(LOADED_BY_SMOKE)('%s loads in plain Node, as the release smoke tests load it', (file) => {
  const dir = mkdtempSync(join(tmpdir(), 'yogurt-plain-node-'))
  try {
    const script = join(dir, 'load.mjs')
    writeFileSync(script, `import { registerHooks } from 'node:module'
registerHooks({ resolve(spec, ctx, next) { try { return next(spec, ctx) } catch (e) { if (spec.startsWith('.')) return next(spec + '.ts', ctx); throw e } } })
await import(process.argv[2])
console.log('loaded')
`)
    const out = execFileSync(process.execPath, [script, pathToFileURL(resolve(file)).href], { encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '' } })
    expect(out).toContain('loaded')
  } finally { rmSync(dir, { recursive: true, force: true }) }
}, 60_000)
