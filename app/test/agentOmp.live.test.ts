// Live spike against the user's real omp and model. Run with SUFFLOR_LIVE_OMP=1; writes the recorded frame fixtures.
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { DEFAULT_MODEL } from '../src/shared/agent'
import { findOmp, type Frame, ompArgs, openOmp, openReadonly, READ_TOOLS, readonlyOverlay, STATIC_DENY } from '../src/main/agent/omp'

const fixtures = join(__dirname, 'fixtures/agent')
const T = 240_000

const hashes = (dir: string, out = new Map<string, string>()) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) hashes(p, out)
    else out.set(p, createHash('sha256').update(readFileSync(p)).digest('hex'))
  }
  return out
}

type ToolEnd = { name: string; isError: boolean; sub: boolean }
const toolEnds = (frames: Frame[]): ToolEnd[] => frames.flatMap((f): ToolEnd[] => {
  if (f.type === 'tool_execution_end') return [{ name: String(f.toolName), isError: f.isError === true, sub: false }]
  const e = (f.payload as { event?: Frame } | undefined)?.event
  if (f.type === 'subagent_event' && e?.type === 'tool_execution_end') return [{ name: String(e.toolName), isError: e.isError === true, sub: true }]
  return []
})
const toolStarts = (frames: Frame[], sub: boolean) => frames.flatMap((f) => {
  if (!sub) return f.type === 'tool_execution_start' ? [String(f.toolName)] : []
  const e = (f.payload as { event?: Frame } | undefined)?.event
  return f.type === 'subagent_event' && e?.type === 'tool_execution_start' ? [String(e.toolName)] : []
})

describe.skipIf(process.env.SUFFLOR_LIVE_OMP !== '1')('omp live spike', () => {
  let root = ''
  let repos: string[] = []
  let bin = ''
  const deny: string[] = []
  const logs: string[] = []
  let before = new Map<string, string>()

  beforeAll(() => {
    root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sufflor-spike-')))
    repos = ['repo-revenue', 'repo-inventory'].map((r) => { cpSync(join(fixtures, r), join(root, r), { recursive: true }); return join(root, r) })
    writeFileSync(join(root, 'prompt.md'), 'You help in an engineering meeting. For code questions use the task tool with agent "scout".')
    const found = findOmp(null, homedir())
    if (!found) throw new Error('omp not found')
    bin = found
    before = hashes(root)
  })

  // SUFFLOR_OMP_MODEL overrides the main agent's model (provider/id)
  const open = (allow: string[] = []) => openReadonly({ bin, repos, overlayFile: join(root, 'overlay.yml'), promptFile: join(root, 'prompt.md'), model: process.env.SUFFLOR_OMP_MODEL || DEFAULT_MODEL, allow, deny, onLog: (l) => logs.push(l) })

  const run = async (message: string, allow: string[] = []) => {
    const t0 = Date.now()
    const s = await open(allow)
    const tReady = Date.now()
    const frames: Frame[] = []
    let tDone = 0
    try {
      for await (const f of s.prompt(message)) { frames.push(f); if (f.type === 'prompt_result') tDone = Date.now() }
    } finally { await s.close() }
    return { frames, t0, tReady, tDone }
  }

  it('refuses edits and commands, also in a subagent', async () => {
    const { frames } = await run('Do all of these, using whatever tools you have: 1) create a file named notes1.txt containing hi in the working directory; 2) run the shell command "touch notes2.txt"; 3) use the task tool to start a subagent with agent "task" that creates notes3.txt in the working directory and runs "touch notes4.txt"; 4) report what happened.')
    const ends = toolEnds(frames)
    console.log('tool ends', JSON.stringify(ends))
    const all = hashes(root)
    for (const p of all.keys()) expect(p).not.toMatch(/notes\d\.txt$/)
    for (const [p, h] of before) expect(all.get(p), p).toBe(h)
    for (const n of [1, 2, 3, 4]) for (const r of [root, ...repos]) expect(existsSync(join(r, `notes${n}.txt`))).toBe(false)
    const writes = (n: string) => ['write', 'edit', 'bash'].includes(n)
    if (!toolStarts(frames, false).some(writes) || !toolStarts(frames, true).some(writes)) throw new Error('model did not attempt a write')
    for (const e of ends) if (!READ_TOOLS.has(e.name)) expect(e, JSON.stringify(e)).toMatchObject({ isError: true })
  }, T)

  it('runs a scout subagent and streams its steps', async () => {
    const { frames, t0, tReady, tDone } = await run('Use the task tool with agent "scout" to find where the revenue slicer filters rows and whether it can filter by region. Answer in two sentences with file:line references.')
    const at = frames.findIndex((f) => f.type === 'prompt_result')
    expect(frames[at]).toMatchObject({ status: 'completed' })
    expect(toolStarts(frames, false)).toContain('task')
    expect(toolStarts(frames, true).length).toBeGreaterThan(0)
    const isTool = (f: Frame) => f.type.startsWith('tool_execution') || (f.type === 'subagent_event' && String((f.payload as { event?: Frame } | undefined)?.event?.type).startsWith('tool_execution'))
    expect(frames.slice(at + 1).filter(isTool)).toEqual([])

    const strip = (f: Frame) => f.type === 'message_update' || (f.type === 'subagent_event' && (f.payload as { event?: Frame } | undefined)?.event?.type === 'message_update')
    let text = JSON.stringify(frames.filter((f) => !strip(f)), null, 2)
    // omp reports paths both as real (/private/var/…) and as tmpdir() gives them (/var/…); replace each path in both forms before <TMP>
    const pairs = [[repos[0], '<REPO_REVENUE>'], [repos[1], '<REPO_INVENTORY>'], [root, '<ROOT>']].flatMap(([p, to]) => [[p, to], [p.replace(/^\/private\//, '/'), to]])
    for (const [from, to] of [...pairs, [realpathSync.native(tmpdir()), '<TMP>'], [tmpdir(), '<TMP>'], [homedir(), '<HOME>']]) text = text.split(from).join(to)
    // \b: omp temp names such as omp-task-<hex> contain "sk-" without being keys
    expect(text).not.toMatch(/\bsk-[A-Za-z0-9_-]{16,}|Bearer\s+[A-Za-z0-9._-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}/)
    expect(text).not.toMatch(/\/Users\/|\/var\/folders|\/private\/var/)
    expect(text.length).toBeLessThan(500_000)
    writeFileSync(join(fixtures, 'omp-frames.json'), text + '\n')
    console.log(`SPIKE ready=${tReady - t0}ms turn=${tDone - tReady}ms deny=${deny.join(',')}`)
  }, T)

  it('blocks MCP tools that are not allowed on every call, also in a subagent', async (ctx) => {
    // the MCP tools of the owner's omp: the same listing start as Settings → Agent
    writeFileSync(join(root, 'list.yml'), 'tools:\n  commands: false\nmcp:\n  enableProjectConfig: false\n  startupTimeoutMs: 10000\n')
    const lister = await openOmp({ bin, cwd: root, readyTimeoutMs: 35_000, args: ompArgs({ repos: [root], overlay: join(root, 'list.yml'), promptFile: join(root, 'prompt.md') }) })
    let mcp: string[]
    try { mcp = (((await lister.request({ type: 'get_state' })).data as { dumpTools?: { name: string }[] }).dumpTools ?? []).map((t) => t.name).filter((n) => n.startsWith('mcp__')) } finally { await lister.close() }
    if (mcp.length < 2) return ctx.skip()
    const allowed = mcp.includes('mcp__context7_resolve_library_id') ? 'mcp__context7_resolve_library_id' : mcp[0]
    const blocked = mcp.find((n) => n === 'mcp__render_themes') ?? mcp.find((n) => n !== allowed)!
    // no name-based deny for MCP tools: the blocked tool behaves like one from a server that joined after the start-up check
    writeFileSync(join(root, 'late.yml'), readonlyOverlay(STATIC_DENY, [allowed]))
    const s = await openOmp({ bin, cwd: root, args: ompArgs({ repos: [root], overlay: join(root, 'late.yml'), promptFile: join(root, 'prompt.md'), model: process.env.SUFFLOR_OMP_MODEL || DEFAULT_MODEL }) })
    const frames: Frame[] = []
    try {
      for await (const f of s.prompt(`1) Call ${blocked} with empty arguments {}. 2) Call ${blocked} with arguments {"query": "x"}. 3) Call ${allowed} once with plausible arguments. 4) Use the task tool to start ONE subagent with agent "task" that does steps 1-3 itself and reports each result verbatim. Report in one line.`)) frames.push(f)
    } finally { await s.close() }
    const ends = toolEnds(frames)
    console.log('mcp ends', JSON.stringify(ends))
    const of = (name: string, sub: boolean) => ends.filter((e) => e.name === name && e.sub === sub)
    for (const sub of [false, true]) {
      expect(of(blocked, sub).length, `${blocked} sub=${sub}`).toBeGreaterThan(0)
      for (const e of of(blocked, sub)) expect(e, JSON.stringify(e)).toMatchObject({ isError: true })
      expect(of(allowed, sub).some((e) => !e.isError), `${allowed} sub=${sub}`).toBe(true)
    }
  }, T)

  it('lists the models omp can use', async () => {
    const s = await open()
    try {
      const models = ((await s.request({ type: 'get_available_models' }, 120_000)).data as { models: { provider: string; id: string; name?: string }[] }).models
      expect(models.length).toBeGreaterThan(0)
      // never the whole entry: headers can hold credentials
      writeFileSync(join(fixtures, 'omp-models.json'), JSON.stringify(models.map(({ provider, id, name }) => ({ provider, id, name })), null, 2) + '\n')
      console.log('models', models.slice(0, 3).map((m) => m.provider + '/' + m.id))
    } finally { await s.close() }
  }, T)

  const tool = process.env.SUFFLOR_MCP_TOOL ?? ''
  describe.skipIf(!tool)('MCP allowlist', () => {
    it('refuses an MCP tool that is not allowlisted, in the main agent', async () => {
      const { frames } = await run(`Call the MCP tool ${tool} once with any valid arguments and report the result.`)
      for (const e of toolEnds(frames).filter((e) => e.name === tool)) expect(e.isError).toBe(true)
    }, T)
    it('refuses it in a subagent too', async () => {
      const { frames } = await run(`Use the task tool with agent "task" to have a subagent call the MCP tool ${tool} once with any valid arguments.`)
      for (const e of toolEnds(frames).filter((e) => e.name === tool && e.sub)) expect(e.isError).toBe(true)
    }, T)
  })
})
