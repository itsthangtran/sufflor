// Frame shapes as recorded in test/fixtures/agent/omp-frames.json (omp 19.4), where they differ from rpc-wire:
// - task args are { context, tasks: [{ name, agent, task }] }; a single-task form { agent, name?, task } is also accepted;
// - find args are { query, ... }, not { pattern };
// - subagent_lifecycle 'started' carries description: null; the 'completed' frame has it, so a start is labeled with its id (the task name);
// - read paths can carry a selector such as `:raw` or `:50-80`.
// - 'started' arrives before its parent task call's tool_execution_start: steps are not parent-first, link them by id.
import { basename } from 'node:path'
import type { ScoutActivity, Source, TraceStep, TurnActivity } from '../../shared/agent'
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

/** the activity after one frame, or null when the frame changes nothing shown (message_update and the like) */
export function nextActivity(a: TurnActivity, f: Frame, repos: string[]): TurnActivity | null {
  if (f.type === 'message_end') {
    const m = f.message as { role?: string; model?: string; usage?: { cost?: { total?: number } } } | undefined
    if (m?.role !== 'assistant') return null
    return { ...a, model: m.model ?? a.model, costUsd: a.costUsd + (m.usage?.cost?.total ?? 0) }
  }
  if (f.type === 'tool_execution_start') return { ...a, toolCount: a.toolCount + 1 }
  const p = f.payload as { id?: string; progress?: Record<string, unknown>; event?: Frame } | undefined
  const upsert = (id: string, change: (s: ScoutActivity) => ScoutActivity) => {
    const old = a.scouts.find((s) => s.id === id) ?? { id, agent: 'scout', model: null, status: 'running', tool: null, toolCount: 0, costUsd: 0, durationMs: 0 }
    return { ...a, scouts: [...a.scouts.filter((s) => s.id !== id), change(old)] }
  }
  if (f.type === 'subagent_progress' && p?.progress && typeof p.progress.id === 'string') {
    const g = p.progress
    return upsert(g.id as string, (s) => ({
      ...s,
      agent: typeof g.agent === 'string' ? g.agent : s.agent,
      model: typeof g.resolvedModel === 'string' ? g.resolvedModel.replace(/:\w+$/, '') : s.model,
      status: typeof g.status === 'string' ? g.status : s.status,
      toolCount: typeof g.toolCount === 'number' ? g.toolCount : s.toolCount,
      costUsd: typeof g.cost === 'number' ? g.cost : s.costUsd,
      durationMs: typeof g.durationMs === 'number' ? g.durationMs : s.durationMs,
    }))
  }
  if (f.type === 'subagent_event' && p?.id && p.event) {
    const e = p.event
    if (e.type === 'tool_execution_start') return upsert(p.id, (s) => ({ ...s, tool: describe(String(e.toolName), (e.args ?? {}) as Args, repos) }))
    if (e.type === 'tool_execution_end') return upsert(p.id, (s) => ({ ...s, tool: null }))
  }
  return null
}
