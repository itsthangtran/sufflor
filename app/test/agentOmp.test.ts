import { chmodSync, mkdirSync, mkdtempSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, matchesGlob } from 'node:path'
import { expect, it } from 'vitest'
import { findOmp, type Frame, hasInterceptor, mcpBlockGlobs, ompArgs, openOmp, openReadonly, readonlyOverlay, STATIC_DENY, unsafeTools } from '../src/main/agent/omp'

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
  // no allowed MCP tool: MCP tools stay bash commands, behind the bash deny
  expect(o).toContain('commands: true')
  expect(o).toContain('- tools: ["mcp__?*"]')
  expect(readonlyOverlay([], ['mcp__x_y'])).toContain('commands: false')
})

it('blocks every MCP tool name except the allowed ones', () => {
  const globs = mcpBlockGlobs(['mcp__context7_resolve_library_id', 'mcp__a-b', 'mcp__a.c'])
  const blocked = (name: string) => globs.some((g) => matchesGlob(name, g))
  for (const n of ['mcp__context7_resolve_library_id', 'mcp__a-b', 'mcp__a.c']) expect(blocked(n), n).toBe(false)
  for (const n of ['mcp__context7_query_docs', 'mcp__render_themes', 'mcp__context7', 'mcp__context7_resolve_library_idx', 'mcp__a', 'mcp__a-', 'mcp__a.cd', 'mcp__b']) expect(blocked(n), n).toBe(true)
  expect(blocked('read')).toBe(false)
})

const fakeBin = (env = '') => {
  const dir = mkdtempSync(join(tmpdir(), 'fake-omp-'))
  const bin = join(dir, 'omp')
  writeFileSync(bin, `#!/bin/sh\n${env} exec "${process.execPath}" "${fake}" "$@"\n`)
  chmodSync(bin, 0o755)
  writeFileSync(join(dir, 'p.md'), '')
  return { bin, repos: [dir], overlayFile: join(dir, 'o.yml'), promptFile: join(dir, 'p.md') }
}

it('denies unknown MCP tools by name, and a server joining between the two starts does not fail the start', async () => {
  const logs: string[] = []
  const deny: string[] = []
  await (await openReadonly({ ...fakeBin('FAKE_OMP_LATE=mcp__late'), allow: [], deny, onLog: (l) => logs.push(l) })).close()
  expect(logs).toEqual(['denying mcp__x_y', 'late MCP tools, blocked by the interceptor: mcp__late'])
  expect(deny).toEqual(['mcp__x_y', 'mcp__late'])
})

it('fails the start when a tool that is not MCP joins between the two starts, interceptor or not', async () => {
  await expect(openReadonly({ ...fakeBin('FAKE_OMP_LATE=late_tool'), allow: [], deny: [] })).rejects.toThrow('late_tool')
})

it('fails the start when an MCP tool joins late on an omp without the interceptor', async () => {
  await expect(openReadonly({ ...fakeBin('FAKE_OMP_VERSION=19.4.0 FAKE_OMP_LATE=mcp__late'), allow: [], deny: [] })).rejects.toThrow('mcp__late')
})

it('checks the omp version again when the binary is replaced in place', async () => {
  const { bin } = fakeBin()
  expect(await hasInterceptor(bin)).toBe(true)
  // a downgrade: a new file at the same path
  writeFileSync(bin + '.new', `#!/bin/sh\nFAKE_OMP_VERSION=19.4.0 exec "${process.execPath}" "${fake}" "$@"\n`, { mode: 0o755 })
  renameSync(bin + '.new', bin)
  expect(await hasInterceptor(bin)).toBe(false)
})

it('denies an unknown tool and restarts once, and allows no MCP tool, on an omp without the tool interceptor', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fake-omp-old-'))
  const bin = join(dir, 'omp')
  writeFileSync(bin, `#!/bin/sh\nFAKE_OMP_VERSION=19.4.0 exec "${process.execPath}" "${fake}" "$@"\n`)
  chmodSync(bin, 0o755)
  writeFileSync(join(dir, 'p.md'), '')
  const logs: string[] = []
  const deny: string[] = []
  await (await openReadonly({ bin, repos: [dir], overlayFile: join(dir, 'o.yml'), promptFile: join(dir, 'p.md'), allow: ['mcp__x_y'], deny, onLog: (l) => logs.push(l) })).close()
  expect(logs[0]).toContain('19.4.1')
  expect(logs).toContain('denying mcp__x_y')
  expect(deny).toEqual(['mcp__x_y'])
})
