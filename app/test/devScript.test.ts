import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'

it.each(['dev.mjs', 'native.mjs'])('%s fails on unsupported hosts before starting work', script => {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'sufflor-host-'))
  try {
    const entry = join(dir, 'scripts', script)
    mkdirSync(join(dir, 'scripts'))
    copyFileSync(join(__dirname, '../scripts', script), entry)
    const host = join(dir, 'host.cjs')
    writeFileSync(host, "Object.defineProperty(process, 'platform', { value: process.env.TEST_HOST })\n")
    for (const platform of ['linux', 'win32']) {
      const result = spawnSync(process.execPath, ['--require', host, entry], {
        encoding: 'utf8', cwd: dir, env: { ...process.env, TEST_HOST: platform },
      })
      expect(result.status).toBe(1)
      expect(result.stderr).toMatch(/macOS-only/)
      expect(readdirSync(dir).sort()).toEqual(['host.cjs', 'scripts'])
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

it.each(['native.sh', 'release-mac.sh'])('%s rejects a non-Mac host before building or removing files', script => {
  const dir = mkdtempSync(join(tmpdir(), 'sufflor-host-'))
  try {
    const entry = join(dir, 'scripts', script)
    mkdirSync(join(dir, 'scripts'))
    copyFileSync(join(__dirname, '../scripts', script), entry)
    mkdirSync(join(dir, 'dist'))
    writeFileSync(join(dir, 'dist', 'keep'), '')
    writeFileSync(join(dir, 'uname'), '#!/bin/sh\nprintf "%s\\n" Linux\n', { mode: 0o755 })
    const result = spawnSync('/bin/sh', [entry], {
      encoding: 'utf8', cwd: dir, env: { PATH: `${dir}:/usr/bin:/bin` },
    })
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/macOS-only/)
    expect(readdirSync(dir).sort()).toEqual(['dist', 'scripts', 'uname'])
    expect(readdirSync(join(dir, 'dist'))).toEqual(['keep'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
