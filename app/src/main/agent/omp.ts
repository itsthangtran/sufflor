import { execFileSync, spawn } from 'node:child_process'
import { accessSync, constants, renameSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

/** tools that only read; task runs subagents, which get the same denies */
export const READ_TOOLS = new Set(['read', 'grep', 'glob', 'find', 'ast_grep', 'wait', 'yield', 'todo', 'think', 'checkpoint', 'rewind', 'recall', 'reflect', 'task'])

/** denied by name: subagents run in yolo mode, where only explicit denies hold (oh-my-pi task/executor.ts) */
export const STATIC_DENY = ['edit', 'write', 'bash', 'eval', 'ast_edit', 'lsp', 'debug', 'github', 'gitlab', 'security_scan', 'manage_skill', 'learn', 'retain', 'memory_edit', 'context_notes', 'new_context', 'generate_image', 'tts', 'vibe_spawn', 'vibe_send', 'vibe_kill', 'computer', 'web_search', 'ask']

export function readonlyOverlay(deny: string[], allow: string[]): string {
  const denied = [...new Set(deny)].filter((n) => !allow.includes(n))
  return [
    '# Written by Sufflor at every start; edits are overwritten. Allow MCP tools in Settings → Agent.',
    'tools:',
    // MCP tools as top-level tools, so each is denied or allowed by name; as bash commands they would hide behind bash
    '  commands: false',
    '  approvalMode: always-ask',
    '  approval:',
    '    task: allow',
    ...allow.map((n) => `    ${JSON.stringify(n)}: allow`),
    ...denied.map((n) => `    ${JSON.stringify(n)}: deny`),
    'async:',
    '  enabled: false',
    'mcp:',
    '  enableProjectConfig: false',
    // every server joins before ready, so get_state lists all MCP tools and each gets an allow or deny by name
    '  startupTimeoutMs: 0',
    '',
  ].join('\n')
}

/** tool names the session offers that are neither read-only, allowed, nor denied */
export const unsafeTools = (names: string[], allow: string[], denied: string[]) =>
  names.filter((n) => !READ_TOOLS.has(n) && !allow.includes(n) && !denied.includes(n))

/** an executable file; folders have the execute bit too */
export const runnable = (p: string) => { try { accessSync(p, constants.X_OK); return statSync(p).isFile() } catch { return false } }

/** the omp binary: the configured path, ~/.bun/bin/omp, fixed paths, then the login shell's PATH (an app opened from Finder has no shell PATH) */
export function findOmp(configured: string | null, home: string, shell = process.env.SHELL || '/bin/zsh', fixed = ['/opt/homebrew/bin/omp', '/usr/local/bin/omp']): string | null {
  for (const p of [configured, join(home, '.bun/bin/omp'), ...fixed]) if (p && runnable(p)) return p
  try {
    // login shells can print banners; the path is the last line
    const p = execFileSync(shell, ['-lc', 'command -v omp'], { encoding: 'utf8', timeout: 5000 }).trim().split('\n').pop() ?? ''
    return p && runnable(p) ? p : null
  } catch { return null }
}

export function ompArgs(p: { repos: string[]; overlay: string; promptFile: string; model?: string | null }): string[] {
  return [
    '--mode', 'rpc', '--no-ui', '--no-session',
    '--approval-mode', 'always-ask',
    '--config', p.overlay,
    '--append-system-prompt', p.promptFile,
    ...p.repos.slice(1).flatMap((d) => ['--add-dir', d]),
    ...(p.model ? ['--model', p.model] : []),
  ]
}

export type Frame = { type: string; id?: string; [k: string]: unknown }

export type OmpSession = {
  /** a command's response frame; rejects on success: false, timeout, or exit */
  request(cmd: Record<string, unknown>, timeoutMs?: number): Promise<Frame>
  /** every frame from sending the prompt until its prompt_result, or session_settled if the session was not settled yet */
  prompt(message: string): AsyncIterable<Frame>
  abort(): void
  /** end stdin, SIGTERM after 3 s, SIGKILL after 6 s; resolves when the process is gone */
  close(): Promise<void>
  ready: Frame
}

export async function openOmp(p: { bin: string; args: string[]; cwd: string; readyTimeoutMs?: number; onLog?: (line: string) => void }): Promise<OmpSession> {
  const child = spawn(p.bin, p.args, { cwd: p.cwd, env: { ...process.env, PATH: `${dirname(p.bin)}:${process.env.PATH ?? ''}` } })
  child.stdout.setEncoding('utf8') // keeps multibyte characters split across chunks intact
  child.stderr.setEncoding('utf8')
  child.stdin.on('error', () => {}) // EPIPE after omp died; 'close' reports the exit
  let logged = 0
  child.stderr.on('data', (d: string) => {
    if (logged < 200) p.onLog?.(d.slice(0, 500))
    else if (logged === 200) p.onLog?.('stderr truncated')
    logged++
  })
  const listeners = new Set<(f: Frame | null) => void>() // null: the process is gone
  let exited = false
  const exit = new Promise<void>((resolve) => {
    const gone = () => { if (exited) return; exited = true; for (const l of [...listeners]) l(null); resolve() }
    child.on('close', gone)
    child.on('error', (e) => { p.onLog?.(`omp failed to start: ${e.message}`); gone() })
  })
  let buffer = ''
  child.stdout.on('data', (d: string) => {
    buffer += d
    let nl: number
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).trim()
      buffer = buffer.slice(nl + 1)
      if (!line) continue
      let f: Frame
      try { f = JSON.parse(line) } catch { p.onLog?.(`unparsed: ${line.slice(0, 200)}`); continue }
      for (const l of [...listeners]) l(f)
    }
  })
  const send = (o: Record<string, unknown>) => { if (!exited) child.stdin.write(JSON.stringify(o) + '\n') }
  const waitFor = (match: (f: Frame) => boolean, timeoutMs: number) => new Promise<Frame>((resolve, reject) => {
    if (exited) return reject(new Error('omp exited'))
    const t = setTimeout(() => { listeners.delete(on); reject(new Error('omp did not answer in time')) }, timeoutMs)
    const on = (f: Frame | null) => {
      if (f === null) { clearTimeout(t); listeners.delete(on); reject(new Error('omp exited')) }
      else if (match(f)) { clearTimeout(t); listeners.delete(on); resolve(f) }
    }
    listeners.add(on)
  })
  let n = 0
  const nextId = () => `s${++n}`
  let ready: Frame
  try { ready = await waitFor((f) => f.type === 'ready', p.readyTimeoutMs ?? 20_000) } catch (e) { child.kill('SIGKILL'); throw e }
  const session: OmpSession = {
    ready,
    async request(cmd, timeoutMs = 60_000) {
      const id = nextId()
      const res = waitFor((f) => f.type === 'response' && f.id === id, timeoutMs)
      send({ ...cmd, id })
      const r = await res
      if (r.success !== true) throw new Error(`omp ${String(cmd.type)} failed: ${String(r.error)}`)
      return r
    },
    async *prompt(message) {
      const id = nextId()
      const queue: (Frame | null)[] = []
      let wake: (() => void) | null = null
      const on = (f: Frame | null) => { queue.push(f); wake?.(); wake = null }
      listeners.add(on)
      if (exited) on(null)
      send({ id, type: 'prompt', message })
      let yielded = false
      try {
        for (;;) {
          if (!queue.length) await new Promise<void>((r) => { wake = r })
          const f = queue.shift()!
          if (f === null) throw new Error('omp exited')
          if (f.type === 'response' && f.id === id) {
            if (f.success !== true) throw new Error(`omp prompt failed: ${String(f.error)}`)
            if ((f.data as { agentInvoked?: boolean } | undefined)?.agentInvoked === false) return
          }
          yield f
          if (f.type === 'prompt_result' && f.id === id) { if (f.sessionSettled !== false) return; yielded = true }
          else if (yielded && f.type === 'session_settled') return
        }
      } finally { listeners.delete(on) }
    },
    abort() { send({ type: 'abort' }) },
    async close() {
      if (exited) return
      child.stdin.end()
      const a = setTimeout(() => child.kill('SIGTERM'), 3000)
      const b = setTimeout(() => child.kill('SIGKILL'), 6000)
      await exit
      clearTimeout(a)
      clearTimeout(b)
    },
  }
  try { await session.request({ type: 'set_subagent_subscription', level: 'events' }) } catch (e) { child.kill('SIGKILL'); throw e }
  return session
}

/**
 * Start omp read-only: write the overlay, start, read the session's tools, and if any tool is
 * neither read-only, allowed nor denied, add it to `deny` (the caller keeps the list) and restart once.
 */
export async function openReadonly(p: {
  bin: string; repos: string[]; overlayFile: string; promptFile: string; model?: string | null
  allow: string[]; deny: string[]; onLog?: (line: string) => void
}): Promise<OmpSession> {
  for (let attempt = 0; ; attempt++) {
    const denied = [...STATIC_DENY, ...p.deny]
    // write and rename: another omp starting at the same time must never read a half-written overlay
    writeFileSync(p.overlayFile + '.tmp', readonlyOverlay(denied, p.allow))
    renameSync(p.overlayFile + '.tmp', p.overlayFile)
    // a hanging MCP server holds ready back up to omp's own 30 s limit (startupTimeoutMs: 0)
    const s = await openOmp({ bin: p.bin, cwd: p.repos[0], readyTimeoutMs: 35_000, onLog: p.onLog, args: ompArgs({ repos: p.repos, overlay: p.overlayFile, promptFile: p.promptFile, model: p.model }) })
    let unsafe: string[]
    try {
      const v = s.ready.protocolVersion
      if (v !== 1 && v !== 2) throw new Error(`Unsupported omp RPC protocol ${String(v)}`)
      const tools = ((await s.request({ type: 'get_state' })).data as { dumpTools?: { name: string }[] } | undefined)?.dumpTools
      if (!tools?.length) throw new Error('omp did not report its tools')
      unsafe = unsafeTools(tools.map((t) => t.name), p.allow, denied)
    } catch (e) { await s.close(); throw e }
    if (!unsafe.length) return s
    await s.close()
    if (attempt > 0) throw new Error(`omp still offers tools that are not read-only: ${unsafe.join(', ')}`)
    p.onLog?.(`denying ${unsafe.join(', ')}`)
    p.deny.push(...unsafe)
  }
}
