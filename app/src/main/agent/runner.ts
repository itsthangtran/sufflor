import { randomUUID } from 'node:crypto'
import type { AgentEvent, Card, Line, Project, Session, TurnActivity } from '../../shared/agent'
import { type Intent, parseDecision, parseIntent } from './decision'
import type { Frame } from './omp'
import { buildPrompt } from './prompt'
import { foldSession, nextActivity } from './trace'

/** what the runner needs from OMP: OmpSession satisfies it; `request` is absent in fake mode */
export type AgentSession = { prompt(message: string): AsyncIterable<Frame>; abort(): void; close(): Promise<void>; request?(cmd: Record<string, unknown>, timeoutMs?: number): Promise<Frame> }
export type AgentDeps = {
  open: (project: Project) => Promise<AgentSession>
  emit: (e: AgentEvent) => void
  save: (meetingId: string, cards: Card[]) => void
  now?: () => number          // default Date.now
  windowMs?: number           // default 5000: the longest wait after the first waiting line before a turn
  quietMs?: number            // default 2000: a turn starts after this long without a new line
  newId?: () => string        // default crypto.randomUUID
  rotateAtTokens?: number     // default 80000: above this context size a fresh session takes over between turns; turns slow down as context grows
}

type State = {
  id: string; project: Project; startedAt: number; pending: Line[]; cards: Card[]; first: boolean; brief: string | null; briefPending: boolean
  omp: AgentSession | null; opening: Promise<AgentSession> | null; running: boolean; stopped: boolean
  /** a session opened in the background once the context grew past rotateAtTokens; the next turn moves to it */
  standby: AgentSession | null; standbyOpening: boolean
  /** the last lines sent before the current batch, for the first prompt of a new session */
  recent: Line[]
  timer: ReturnType<typeof setTimeout> | undefined
  cap: ReturnType<typeof setTimeout> | undefined
}

/** a quote only when the lines say it word for word; a paraphrase would point at words nobody said */
const verbatim = (q: string | null, heard: Line[]) => (q && heard.some((l) => l.text.includes(q)) ? q : null)

export function createAgent(d: AgentDeps) {
  const now = d.now ?? Date.now
  const windowMs = d.windowMs ?? 5000
  const quietMs = d.quietMs ?? 2000
  const asks = (l: Line) => l.text.trimEnd().endsWith('?')
  const rotateAt = d.rotateAtTokens ?? 80_000
  /** a turn after `delay`, and at the latest windowMs after the first waiting line */
  const schedule = (s: State, delay: number) => {
    clearTimeout(s.timer)
    s.timer = setTimeout(() => void flush(s), delay)
    s.cap ??= setTimeout(() => void flush(s), windowMs)
  }
  const newId = d.newId ?? randomUUID
  const states = new Map<string, State>()
  const status = (s: State, st: 'idle' | 'thinking' | 'stopped' | 'error', message?: string) =>
    d.emit({ t: 'status', meetingId: s.id, status: st, ...(message ? { message } : {}) })
  const backup = new Map<string, Card>() // a card's answer before a follow-up INTENT replaced it with a holding line
  /** a partial answer was never checked against sources, and an updated card's old sources belong to its old answer */
  const settle = (c: Card) => { delete c.stage; c.grounded = false; c.sources = [] }
  /** a turn that ended without a final answer: a checking card gets its earlier answer back or becomes unanswered; a partial answer stands as the answer, unconfirmed */
  const unanswered = (s: State, c: Card | undefined) => {
    if (c?.stage === 'partial') { settle(c); d.emit({ t: 'card', card: { ...c } }); return }
    if (c?.stage !== 'checking') return
    const old = backup.get(c.id)
    backup.delete(c.id)
    if (old) s.cards[s.cards.indexOf(c)] = old
    else c.stage = 'unanswered'
    d.emit({ t: 'card', card: { ...(old ?? c) } })
  }

  /** an early card before the final answer: "checking" from the INTENT line (what was asked and a holding line), "partial" from an ANSWER line (what is known so far) */
  function early(s: State, batch: Line[], i: Intent, latencyMs: number, stage: 'checking' | 'partial', made?: Card): Card {
    const heard = batch.slice(-4)
    const fields = { topic: i.topic, say: i.say, heard, quote: verbatim(i.quote, heard), stage, updatedAt: now() }
    const existing = made ?? (i.update ? s.cards.find((c) => c.id === i.update) : undefined)
    let card: Card
    if (existing) {
      if (!existing.stage) backup.set(existing.id, { ...existing })
      if (stage === 'partial') backup.delete(existing.id) // what is known now beats the older answer
      Object.assign(existing, fields)
      delete existing.rating
      delete existing.reason
      card = existing
    } else {
      card = { id: newId(), meetingId: s.id, question: null, sources: [], grounded: false, createdAt: now(), latencyMs: 0, ...fields }
      s.cards.push(card)
    }
    d.emit({ t: 'card', card: { ...card } })
    console.info('AGENT', `${stage === 'checking' ? 'intent' : 'partial'} ${card.id} latency ${latencyMs} ms at ${Math.max(...batch.map((l) => l.endMs))}`) // read by scripts/agent-latency.mjs
    return card
  }

  /** one prompt for one batch; returns true when it emitted an error status */
  async function turn(s: State, batch: Line[]): Promise<boolean> {
    let fromSession = true
    let made: Card | undefined // the card this turn showed as checking
    try {
      if (s.standby) {
        // the old session's context made turns slower; the fresh one gets project, brief, card answers and recent lines in its first prompt
        const old = s.omp
        s.omp = s.standby
        s.standby = null
        s.first = true
        void old?.close().catch(() => {})
        console.info('AGENT', 'rotate')
      }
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
      // an emptied brief must still reach the session, or it keeps answering from the old one
      const brief = s.briefPending ? s.brief || '(none; ignore any earlier brief)' : s.first ? s.brief : null
      const text = buildPrompt({ project: s.project, first: s.first, brief, batch, cards: s.cards, recent: s.recent })
      s.first = false
      s.briefPending = false
      s.recent = [...s.recent, ...batch].slice(-10)
      const latency = () => now() - (s.startedAt + Math.max(...batch.map((l) => l.endMs)))
      let sessions: Session[] = []
      let lastText = ''
      let result: Frame | undefined
      let activity: TurnActivity = { id: randomUUID(), startedAt: now(), model: null, toolCount: 0, costUsd: 0, scouts: [] }
      d.emit({ t: 'activity', meetingId: s.id, turn: activity })
      // cleared before any later error status, which must stay the last event
      try {
        for await (const f of omp.prompt(text)) {
          if (s.stopped) return false
          const next = nextActivity(activity, f, s.project.repos)
          if (next) { activity = next; d.emit({ t: 'activity', meetingId: s.id, turn: activity }) }
          const folded = foldSession(sessions, f)
          if (folded) { sessions = folded; d.emit({ t: 'session', meetingId: s.id, turnId: activity.id, session: folded.at(-1)! }) }
          const m = f.message as { role?: string; content?: { type?: string; text?: string }[] } | undefined
          if (f.type === 'message_end' && m?.role === 'assistant') {
            const t = (m.content ?? []).filter((b) => b.type === 'text').map((b) => b.text ?? '').join('')
            if (t.trim()) lastText = t // a tool-call-only message must not erase the decision
            if (!made) { const intent = parseIntent(t); if (intent) made = early(s, batch, intent, latency(), 'checking') }
            const answer = parseIntent(t, 'ANSWER')
            if (answer) made = early(s, batch, answer, latency(), 'partial', made)
          }
          if (f.type === 'prompt_result') result = f
          if (f.type === 'auto_compaction_start') console.info('AGENT', `compaction ${String(f.reason)}`) // read by scripts/agent-latency.mjs
        }
      } finally { if (made) { made.run = activity; made.sessions = sessions } d.emit({ t: 'activity', meetingId: s.id, turn: null }) }
      fromSession = false
      if (s.stopped) return false
      if (!result) { unanswered(s, made); return false } // agentInvoked: false, the agent did not run; nothing to decide
      if (result.status !== 'completed') {
        unanswered(s, made)
        const msg = (result.error as { message?: string } | undefined)?.message
        status(s, 'error', 'Agent turn ' + String(result.status) + (msg ? ': ' + msg : ''))
        return true
      }
      const decision = parseDecision(lastText, s.project.repos)
      if (decision.action === 'none') { if (decision.error) console.info('AGENT', decision.error); unanswered(s, made); return false }
      const { update, quote: said, ...draft } = decision.draft
      const heard = batch.slice(-4)
      const quote = verbatim(said, heard)
      const fields = { ...draft, heard, quote, run: activity, sessions }
      const latencyMs = latency()
      const named = update ? s.cards.find((c) => c.id === update) : undefined
      // the answer names another card than the INTENT line did: that card gets the answer, the checking one ends
      if (made && named && named !== made) unanswered(s, made)
      const existing = named && named !== made ? named : made ?? named
      let card: Card
      if (existing) {
        Object.assign(existing, fields, { updatedAt: now(), latencyMs })
        // a rating judged the old text, not this one
        delete existing.rating
        delete existing.reason
        delete existing.stage
        backup.delete(existing.id)
        card = existing
      } else {
        card = { id: newId(), meetingId: s.id, ...fields, createdAt: now(), updatedAt: now(), latencyMs }
        s.cards.push(card)
      }
      d.emit({ t: 'card', card: { ...card } })
      console.info('AGENT', `card ${card.id} latency ${latencyMs} ms at ${Math.max(...batch.map((l) => l.endMs))}`) // read by scripts/agent-latency.mjs
      return false
    } catch (e) {
      if (s.stopped) return false
      if (fromSession) {
        void s.omp?.close().catch(() => {})
        s.omp = null
        s.opening = null
        s.first = true
      }
      unanswered(s, made)
      status(s, 'error', String(e))
      return true
    }
  }

  /** the session's context size after a turn, from omp's get_state; past rotateAtTokens a fresh session opens in the background */
  async function measure(s: State) {
    const omp = s.omp
    const r = await omp?.request?.({ type: 'get_state' }, 5000).catch(() => null)
    const u = (r?.data as { contextUsage?: { tokens?: number; contextWindow?: number } } | undefined)?.contextUsage
    if (typeof u?.tokens !== 'number' || typeof u.contextWindow !== 'number') return
    console.info('AGENT', `context ${u.tokens} of ${u.contextWindow}`) // read by scripts/agent-latency.mjs
    // a stopped meeting or a session already replaced needs no standby
    if (s.stopped || s.omp !== omp || u.tokens < rotateAt || s.standby || s.standbyOpening) return
    s.standbyOpening = true
    d.open(s.project).then((next) => { if (s.stopped) void next.close().catch(() => {}); else s.standby = next })
      .catch((e) => console.info('AGENT', 'standby failed: ' + String(e))) // the current session keeps working
      .finally(() => { s.standbyOpening = false })
  }

  async function flush(s: State) {
    clearTimeout(s.timer)
    clearTimeout(s.cap)
    s.timer = s.cap = undefined
    if (s.running || !s.pending.length) return
    s.running = true
    const batch = s.pending.splice(0)
    status(s, 'thinking')
    let failed = false
    try { failed = await turn(s, batch); if (!failed) void measure(s) } finally {
      s.running = false
      if (!s.stopped) {
        if (!failed) status(s, 'idle')
        if (s.pending.length) schedule(s, 0) // these lines already waited through the turn
      }
    }
  }

  async function stop(id: string) {
    const s = states.get(id)
    if (!s || s.stopped) return
    s.stopped = true
    clearTimeout(s.timer)
    clearTimeout(s.cap)
    s.timer = undefined
    s.cap = undefined
    for (const c of [...s.cards]) unanswered(s, c)
    status(s, 'stopped')
    d.save(id, s.cards)
    // an open still in flight is closed by the turn awaiting it
    s.omp?.abort()
    await s.omp?.close()
    await s.standby?.close().catch(() => {})
    s.standby = null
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
    start(meetingId: string, project: Project, startedAt: number, cards?: Card[], brief?: string | null) {
      const old = states.get(meetingId)
      if (old && !old.stopped) void stop(meetingId)
      const s: State = { id: meetingId, project, startedAt, pending: [], cards: cards ?? [], first: true, brief: brief ?? null, briefPending: false, omp: null, opening: null, running: false, stopped: false, standby: null, standbyOpening: false, recent: [], timer: undefined, cap: undefined }
      for (const c of s.cards) if (c.stage === 'checking') c.stage = 'unanswered' // saved mid-turn, by a rating, before a crash
      for (const c of s.cards) if (c.stage === 'partial') settle(c)
      states.set(meetingId, s)
      status(s, 'idle')
    },
    final(line: Line) {
      const s = states.get(line.meetingId)
      if (!s || s.stopped || !line.text.trim()) return
      s.pending.push(line)
      if (!s.running) schedule(s, asks(line) ? 0 : quietMs) // a running turn schedules the next one when it ends
    },
    /** a brief that arrives or changes mid-meeting reaches the next prompt once */
    setBrief(meetingId: string, brief: string | null) {
      const s = states.get(meetingId)
      if (!s || s.stopped) return
      s.brief = brief
      s.briefPending = true
    },
    stop,
    rate,
    cards: (meetingId: string) => states.get(meetingId)?.cards ?? [],
  }
}
