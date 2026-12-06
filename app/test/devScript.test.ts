import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
// @ts-expect-error plain script, no types
import { electronArgs, sandboxProblems } from '../scripts/dev.mjs'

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

const wayland = { WAYLAND_DISPLAY: 'wayland-0', DISPLAY: ':0' }

it('pnpm dev on Wayland starts Electron on X11 itself: the app relaunching would end the dev server', () => {
  expect(electronArgs('linux', wayland, [])).toEqual(['--ozone-platform=x11'])
  expect(electronArgs('linux', wayland, ['--inspect'])).toEqual(['--ozone-platform=x11', '--inspect'])
})

it('never on X11, without XWayland, on a Mac or Windows, in fake mode, or over a switch given by hand', () => {
  expect(electronArgs('linux', { DISPLAY: ':0' }, [])).toEqual([])
  expect(electronArgs('linux', { WAYLAND_DISPLAY: 'wayland-0' }, [])).toEqual([])
  expect(electronArgs('darwin', wayland, [])).toEqual([])
  expect(electronArgs('win32', wayland, [])).toEqual([])
  expect(electronArgs('linux', { ...wayland, YOGURT_FAKE: '1' }, [])).toEqual([])
  expect(electronArgs('linux', wayland, ['--ozone-platform=wayland'])).toEqual(['--ozone-platform=wayland'])
})

const restricted = { platform: 'linux', env: {}, usernsRestricted: true, electronDir: '/home/sam/code/yogurt/node_modules/electron' }
const setuid = { uid: 0, mode: 0o104755 }

it("where the sandbox needs its setuid helper, pnpm dev says how to set it up instead of Electron's crash", () => {
  expect(sandboxProblems({ ...restricted, sandbox: { uid: 1000, mode: 0o100755 } })).toEqual([expect.stringContaining('sudo chmod 4755')])
  expect(sandboxProblems({ ...restricted, sandbox: setuid, electronDir: '/home/sam/Personal Docs/yogurt/node_modules/electron' })).toEqual([expect.stringContaining('space')])
  expect(sandboxProblems({ ...restricted, sandbox: setuid })).toEqual([])
})

it('nothing to say when user namespaces are allowed, off Linux, or with the sandbox turned off', () => {
  const broken = { ...restricted, sandbox: { uid: 1000, mode: 0o100755 }, electronDir: '/a b/electron' }
  expect(sandboxProblems({ ...broken, usernsRestricted: false })).toEqual([])
  expect(sandboxProblems({ ...broken, platform: 'darwin' })).toEqual([])
  expect(sandboxProblems({ ...broken, env: { ELECTRON_DISABLE_SANDBOX: '1' } })).toEqual([])
})
