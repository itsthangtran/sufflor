import { randomUUID } from 'node:crypto'
import type { AgentEvent, Card, Line, Project, TraceStep, TurnActivity } from '../../shared/agent'
import { parseDecision } from './decision'
import type { Frame } from './omp'
import { buildPrompt } from './prompt'
import { nextActivity, toSteps, withVia } from './trace'

/** what the runner needs from OMP: phase 1's OmpSession satisfies it */
export type AgentSession = { prompt(message: string): AsyncIterable<Frame>; abort(): void; close(): Promise<void> }
export type AgentDeps = {
  open: (project: Project) => Promise<AgentSession>
  emit: (e: AgentEvent) => void
  save: (meetingId: string, cards: Card[]) => void
  now?: () => number          // default Date.now
  windowMs?: number           // default 5000: wait after the first new line before a turn
  newId?: () => string        // default crypto.randomUUID
}

type State = {
  id: string; project: Project; startedAt: number; pending: Line[]; cards: Card[]; first: boolean
  omp: AgentSession | null; opening: Promise<AgentSession> | null; running: boolean; stopped: boolean
  timer: ReturnType<typeof setTimeout> | undefined
}

export function createAgent(d: AgentDeps) {
  const now = d.now ?? Date.now
  const windowMs = d.windowMs ?? 5000
  const newId = d.newId ?? randomUUID
  const states = new Map<string, State>()
  const status = (s: State, st: 'idle' | 'thinking' | 'stopped' | 'error', message?: string) =>
    d.emit({ t: 'status', meetingId: s.id, status: st, ...(message ? { message } : {}) })

  /** one prompt for one batch; returns true when it emitted an error status */
  async function turn(s: State, batch: Line[]): Promise<boolean> {
    let fromSession = true
    try {
      if (!s.omp) {
        s.opening ??= d.open(s.project)
        try { s.omp = await s.opening } catch (e) {
          s.opening = null
          if (s.stopped) return false
          status(s, 'error', e instanceof Error ? e.message : String(e))
          return true
        }
      }
      const omp = s.omp
      if (s.stopped) { await omp.close(); return false }
      const text = buildPrompt({ project: s.project, first: s.first, batch, cards: s.cards })
      s.first = false
      const trace: TraceStep[] = []
      let lastText = ''
      let result: Frame | undefined
      let activity: TurnActivity = { startedAt: now(), model: null, toolCount: 0, costUsd: 0, scouts: [] }
      d.emit({ t: 'activity', meetingId: s.id, turn: activity })
      // cleared before any later error status, which must stay the last event
      try {
        for await (const f of omp.prompt(text)) {
          if (s.stopped) return false
          trace.push(...toSteps(f, now(), s.project.repos))
          const next = nextActivity(activity, f, s.project.repos)
          if (next) { activity = next; d.emit({ t: 'activity', meetingId: s.id, turn: activity }) }
          const m = f.message as { role?: string; content?: { type?: string; text?: string }[] } | undefined
          if (f.type === 'message_end' && m?.role === 'assistant') {
            const t = (m.content ?? []).filter((b) => b.type === 'text').map((b) => b.text ?? '').join('')
            if (t.trim()) lastText = t // a tool-call-only message must not erase the decision
          }
          if (f.type === 'prompt_result') result = f
        }
      } finally { d.emit({ t: 'activity', meetingId: s.id, turn: null }) }
      fromSession = false
      if (s.stopped) return false
      if (!result) return false // agentInvoked: false, the agent did not run; nothing to decide
      if (result.status !== 'completed') {
        const msg = (result.error as { message?: string } | undefined)?.message
        status(s, 'error', 'Agent turn ' + String(result.status) + (msg ? ': ' + msg : ''))
        return true
      }
      const decision = parseDecision(lastText, s.project.repos)
      if (decision.action === 'none') { if (decision.error) console.info('AGENT', decision.error); return false }
      const { update, quote: said, ...draft } = decision.draft
      const heard = batch.slice(-4)
      // only a verbatim quote is highlighted; a paraphrase would point at words nobody said
      const quote = said && heard.some((l) => l.text.includes(said)) ? said : null
      const fields = { ...draft, sources: withVia(draft.sources, trace), heard, quote }
      const latencyMs = now() - (s.startedAt + Math.max(...batch.map((l) => l.endMs)))
      const existing = update ? s.cards.find((c) => c.id === update) : undefined
      let card: Card
      if (existing) {
        Object.assign(existing, fields, { updatedAt: now(), trace, latencyMs })
        // a rating judged the old text, not this one
        delete existing.rating
        delete existing.reason
        card = existing
      } else {
        card = { id: newId(), meetingId: s.id, ...fields, createdAt: now(), updatedAt: now(), latencyMs, trace }
        s.cards.push(card)
      }
      d.emit({ t: 'card', card: { ...card } })
      console.info('AGENT', `card ${card.id} latency ${latencyMs} ms`) // read by scripts/agent-latency.mjs
      return false
    } catch (e) {
      if (s.stopped) return false
      if (fromSession) {
        void s.omp?.close().catch(() => {})
        s.omp = null
        s.opening = null
        s.first = true
      }
      status(s, 'error', String(e))
      return true
    }
  }

  async function flush(s: State) {
    clearTimeout(s.timer)
    s.timer = undefined
    if (s.running || !s.pending.length) return
    s.running = true
    const batch = s.pending.splice(0)
    status(s, 'thinking')
    let failed = false
    try { failed = await turn(s, batch) } finally {
      s.running = false
      if (!s.stopped) {
        if (!failed) status(s, 'idle')
        if (s.pending.length) s.timer = setTimeout(() => void flush(s), windowMs)
      }
    }
  }

  async function stop(id: string) {
    const s = states.get(id)
    if (!s || s.stopped) return
    s.stopped = true
    clearTimeout(s.timer)
    s.timer = undefined
    status(s, 'stopped')
    d.save(id, s.cards)
    // an open still in flight is closed by the turn awaiting it
    s.omp?.abort()
    await s.omp?.close()
  }

  /** set or change a card's rating; saved at once so a later stop cannot overwrite it */
  function rate(meetingId: string, cardId: string, rating: 'useful' | 'wrong', reason: string | null): Card | null {
    const s = states.get(meetingId)
    const card = s?.cards.find((c) => c.id === cardId)
    if (!s || !card) return null
    card.rating = rating
    if (reason) card.reason = reason
    else delete card.reason
    d.save(meetingId, s.cards)
    console.info('AGENT', `rate ${cardId} ${rating}`) // read by scripts/agent-latency.mjs
    d.emit({ t: 'card', card: { ...card } })
    return { ...card }
  }

  return {
    start(meetingId: string, project: Project, startedAt: number, cards?: Card[]) {
      const old = states.get(meetingId)
      if (old && !old.stopped) void stop(meetingId)
      const s: State = { id: meetingId, project, startedAt, pending: [], cards: cards ?? [], first: true, omp: null, opening: null, running: false, stopped: false, timer: undefined }
      states.set(meetingId, s)
      status(s, 'idle')
    },
    final(line: Line) {
      const s = states.get(line.meetingId)
      if (!s || s.stopped || !line.text.trim()) return
      s.pending.push(line)
      if (!s.timer && !s.running) s.timer = setTimeout(() => void flush(s), windowMs)
    },
    stop,
    rate,
    cards: (meetingId: string) => states.get(meetingId)?.cards ?? [],
  }
}
