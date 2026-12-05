// Frame shapes as recorded in test/fixtures/agent/omp-frames.json (omp 19.4), where they differ from rpc-wire:
// - task args are { context, tasks: [{ name, agent, task }] }; a single-task form { agent, name?, task } is also accepted;
// - find args are { query, ... }, not { pattern };
// - subagent_lifecycle 'started' carries description: null; the 'completed' frame has it, so a start is labeled with its id (the task name);
// - read paths can carry a selector such as `:raw` or `:50-80`.
// - 'started' arrives before its parent task call's tool_execution_start: steps are not parent-first, link them by id.
import { basename } from 'node:path'
import type { ScoutActivity, Session, SessionBlock, SessionMessage, TurnActivity } from '../../shared/agent'
import type { Frame } from './omp'

type Args = Record<string, unknown>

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

const cut = (s: string, max: number) => (s.length > max ? s.slice(0, max) + ' …' : s)
type RawBlock = { type?: string; text?: unknown; thinking?: unknown; name?: unknown; arguments?: unknown }
type RawMessage = { role?: string; toolName?: unknown; isError?: unknown; content?: unknown }

/** one OMP message as the session pane shows it; text is cut to 8000 characters and arguments to 2000, so saved cards stay small */
export function toMessage(m: RawMessage): SessionMessage | null {
  if (m.role !== 'user' && m.role !== 'assistant' && m.role !== 'toolResult') return null
  const raw: RawBlock[] = Array.isArray(m.content) ? m.content : typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : []
  const blocks: SessionBlock[] = []
  for (const b of raw) {
    if (b?.type === 'text' && typeof b.text === 'string') blocks.push({ type: 'text', text: cut(b.text, 8000) })
    else if (b?.type === 'thinking' && typeof b.thinking === 'string') blocks.push({ type: 'thinking', text: cut(b.thinking, 8000) })
    else if (b?.type === 'toolCall') blocks.push({ type: 'call', name: String(b.name ?? ''), args: cut(JSON.stringify(b.arguments ?? {}), 2000) })
  }
  return { role: m.role, ...(typeof m.toolName === 'string' ? { tool: m.toolName } : {}), ...(m.isError === true ? { isError: true } : {}), blocks }
}

/** the turn's sessions after one frame, with the changed session last; null when the frame adds no message */
export function foldSession(sessions: Session[], f: Frame): Session[] | null {
  const p = f.payload as { id?: string; event?: Frame } | undefined
  const hit = f.type === 'message_end' ? { id: 'main', raw: f.message }
    : f.type === 'subagent_event' && typeof p?.id === 'string' && p.event?.type === 'message_end' ? { id: p.id, raw: p.event.message }
    : null
  if (!hit) return null
  const msg = toMessage((hit.raw ?? {}) as RawMessage)
  if (!msg) return null
  const old = sessions.find((s) => s.id === hit.id)
  return [...sessions.filter((s) => s.id !== hit.id), { id: hit.id, messages: [...(old?.messages ?? []), msg] }]
}
