// Frame shapes as recorded in test/fixtures/agent/omp-frames.json (omp 19.4), where they differ from rpc-wire:
// - task args are { context, tasks: [{ name, agent, task }] }; a single-task form { agent, name?, task } is also accepted;
// - find args are { query, ... }, not { pattern };
// - subagent_lifecycle 'started' carries description: null; the 'completed' frame has it, so a start is labeled with its id (the task name);
// - read paths can carry a selector such as `:raw` or `:50-80`.
// - 'started' arrives before its parent task call's tool_execution_start: steps are not parent-first, link them by id.
import { basename } from 'node:path'
import type { Source, TraceStep } from '../../shared/agent'
import type { Frame } from './omp'

type Args = Record<string, unknown>

/** a tool result as text: a string, or the joined text of its content blocks; whitespace collapsed, 140 characters */
export function summary(result: unknown): string {
  const content = (result as { content?: unknown } | null)?.content
  const raw = typeof result === 'string' ? result
    : Array.isArray(content) ? content.map((b: { type?: string; text?: string }) => (b?.type === 'text' ? b.text ?? '' : '')).join(' ')
    : ''
  return raw.replace(/\s+/g, ' ').trim().slice(0, 140)
}

const show = (p: unknown, repos: string[]) => {
  const s = String(p ?? '.').replace(/:(raw|[\d,+-]+)(:raw)?$/, '')
  const repo = repos.find((r) => s === r || s.startsWith(r + '/'))
  return repo ? basename(repo) + s.slice(repo.length) : s
}

export function describe(name: string, args: Args, repos: string[]): string {
  if (name === 'read') return `Read ${show(args.path, repos)}`
  if (name === 'grep') return `Grep "${String(args.pattern ?? '')}" in ${show(args.path, repos)}`
  if (name === 'find' || name === 'glob') return `Find ${String(args.pattern ?? args.query ?? '')}`
  if (name === 'task') {
    const t = (Array.isArray(args.tasks) && args.tasks[0]) || args
    return `Scout: ${String(t.name ?? t.agent ?? '')}: ${String(t.task ?? '').slice(0, 80)}`
  }
  if (name.startsWith('mcp__')) return `MCP ${name}`
  return name
}

const tool = (f: Frame, now: number, repos: string[], prefix: string, parent?: string): TraceStep[] => {
  const id = prefix + String(f.toolCallId)
  if (f.type === 'tool_execution_start') {
    const name = String(f.toolName)
    return [{ id, at: now, kind: name === 'task' ? 'subagent' : 'tool', label: describe(name, (f.args ?? {}) as Args, repos), ...(parent ? { parentId: parent } : {}) }]
  }
  if (f.type === 'tool_execution_end') return [{ id: id + ':result', at: now, kind: f.isError ? 'error' : 'result', label: summary(f.result), parentId: id }]
  return []
}

/** trace steps for one OMP frame; only real execution events produce steps */
export function toSteps(f: Frame, now: number, repos: string[]): TraceStep[] {
  if (f.type === 'tool_execution_start' || f.type === 'tool_execution_end') return tool(f, now, repos, '')
  const p = f.payload as { id?: string; status?: string; agent?: string; description?: string | null; parentToolCallId?: string; event?: Frame } | undefined
  if (f.type === 'subagent_lifecycle' && p?.status === 'started') {
    return [{ id: 'sub:' + p.id, at: now, kind: 'subagent', label: p.description ?? p.id ?? p.agent ?? 'subagent', ...(p.parentToolCallId ? { parentId: p.parentToolCallId } : {}) }]
  }
  if (f.type === 'subagent_event' && p?.event) return tool(p.event, now, repos, p.id + ':', 'sub:' + p.id)
  if (f.type === 'prompt_result') {
    const ok = f.status === 'completed'
    return [{ id: 'run:' + now, at: now, kind: ok ? 'run' : 'error', label: ok ? 'Turn completed' : 'Turn ' + String(f.status) }]
  }
  return []
}

/** each source with `via`: the label of the first tool step whose label names the source's file */
export const withVia = (sources: Source[], trace: TraceStep[]): Source[] =>
  sources.map((s) => {
    const step = trace.find((t) => t.kind === 'tool' && t.label.includes(s.path))
    return step ? { ...s, via: step.label } : s
  })
