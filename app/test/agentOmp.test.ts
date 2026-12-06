import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { findOmp, type Frame, ompArgs, openOmp, openReadonly, readonlyOverlay, STATIC_DENY, unsafeTools } from '../src/main/agent/omp'

const fake = join(__dirname, 'fixtures/agent/fake-omp.mjs')
const open = () => openOmp({ bin: process.execPath, args: [fake], cwd: tmpdir() })
const collect = async (it: AsyncIterable<Frame>) => { const out: Frame[] = []; for await (const f of it) out.push(f); return out }
const last = (fs: Frame[]) => fs[fs.length - 1]

it('exposes ready and has answered the subagent subscription', async () => {
  const s = await open()
  expect(s.ready.protocolVersion).toBe(1)
  await s.close()
})

it('reassembles lines and characters split across chunks', async () => {
  const s = await open()
  const frames = await collect(s.prompt('hi chào'))
  expect(last(frames)).toMatchObject({ type: 'prompt_result', status: 'completed' })
  const end = frames.find((f) => f.type === 'message_end') as { message: { content: { text: string }[] } } | undefined
  expect(end?.message.content[0].text).toBe('echo: hi chào')
  await s.close()
})

it('gives each prompt in sequence its own prompt_result', async () => {
  const s = await open()
  const a = await collect(s.prompt('one'))
  const b = await collect(s.prompt('two'))
  expect(last(a).id).not.toBe(last(b).id)
  expect(a.filter((f) => f.type === 'prompt_result')).toHaveLength(1)
  expect(b.filter((f) => f.type === 'prompt_result')).toHaveLength(1)
  await s.close()
})

it('ends a hanging prompt on abort', async () => {
  const s = await open()
  const frames: Frame[] = []
  for await (const f of s.prompt('HANG')) { frames.push(f); if (f.type === 'agent_start') s.abort() }
  expect(last(frames)).toMatchObject({ type: 'prompt_result', status: 'aborted' })
  await s.close()
})

it('rejects requests after close', async () => {
  const s = await open()
  await s.close()
  await expect(s.request({ type: 'get_state' })).rejects.toThrow('omp exited')
})

it('builds arguments and finds no omp where there is none', () => {
  const args = ompArgs({ repos: ['/a', '/b'], overlay: '/o.yml', promptFile: '/p.md', model: 'cpa/x' })
  expect(args).toEqual(expect.arrayContaining(['--add-dir', '/b', '--model', 'cpa/x', '--approval-mode', 'always-ask']))
  expect(args).not.toContain('/a')
  expect(findOmp('/nonexistent', mkdtempSync(join(tmpdir(), 'home-')), '/bin/false', [])).toBeNull()
  const folder = join(mkdtempSync(join(tmpdir(), 'omp-dir-')), 'omp')
  mkdirSync(folder)
  expect(findOmp(folder, mkdtempSync(join(tmpdir(), 'home-')), '/bin/false', [])).toBeNull()
})

it('flags tools that are neither read-only, allowed nor denied', () => {
  expect(unsafeTools(['read', 'bash', 'mcp__x_y'], ['mcp__x_y'], STATIC_DENY)).toEqual([])
  expect(unsafeTools(['read', 'bash', 'mcp__x_y'], [], [])).toEqual(['bash', 'mcp__x_y'])
  const o = readonlyOverlay(['bash'], [])
  expect(o).toContain('"bash": deny')
  expect(o).toContain('enabled: false')
  expect(o).toContain('enableProjectConfig: false')
  expect(o).toContain('commands: false')
})

it('denies an unknown tool and restarts once, or starts at once when it is allowed', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fake-omp-'))
  const bin = join(dir, 'omp')
  writeFileSync(bin, `#!/bin/sh\nexec "${process.execPath}" "${fake}" "$@"\n`)
  chmodSync(bin, 0o755)
  writeFileSync(join(dir, 'p.md'), '')
  const base = { bin, repos: [dir], overlayFile: join(dir, 'o.yml'), promptFile: join(dir, 'p.md') }
  const logs: string[] = []
  const deny: string[] = []
  await (await openReadonly({ ...base, allow: [], deny, onLog: (l) => logs.push(l) })).close()
  expect(deny).toEqual(['mcp__x_y'])
  expect(logs).toContain('denying mcp__x_y')
  const logs2: string[] = []
  await (await openReadonly({ ...base, allow: ['mcp__x_y'], deny: [], onLog: (l) => logs2.push(l) })).close()
  expect(logs2).toEqual([])
})
