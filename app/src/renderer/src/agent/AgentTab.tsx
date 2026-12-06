// shortcut: English only; move to t() and add every locale table when the agent ships
import './agent.css'
import { useEffect, useState } from 'react'
import type { AgentEvent, Card, Session, TurnActivity } from '../../../shared/agent'
import { AgentBrief } from './AgentBrief'
import { AgentCard } from './AgentCard'
import { AgentLive } from './AgentLive'
import { AgentSession } from './AgentSession'
import { AgentSettings } from './AgentSettings'

type Status = { fake: boolean; omp: string | null; project: string | null; projects: string[]; model: string | null }

const STATUS_TEXT = { idle: 'Listening', thinking: 'Thinking…', stopped: 'Stopped' }

/** the note's Agent tab: settings, the running turn, the prompts, and a pane with one session */
export function AgentTab({ meetingId }: { meetingId: string }) {
  const agent = window.yogurt.agent
  const [status, setStatus] = useState<Status | null>(null)
  const [cards, setCards] = useState<Card[]>([])
  const [agentStatus, setAgentStatus] = useState<Extract<AgentEvent, { t: 'status' }> | null>(null)
  const [turn, setTurn] = useState<TurnActivity | null>(null)
  const [live, setLive] = useState<{ turnId: string; sessions: Session[] } | null>(null)
  const [open, setOpen] = useState<{ turnId: string; sessionId: string } | null>(null)
  const [now, setNow] = useState(Date.now)

  const refresh = () => void agent.status().then(setStatus)
  useEffect(refresh, [])
  useEffect(() => {
    setCards([])
    setAgentStatus(null)
    setTurn(null)
    setLive(null)
    setOpen(null)
    void agent.cards(meetingId).then((c) => setCards(c ?? []))
    return agent.onEvent((e) => {
      if (e.t === 'card' && e.card.meetingId === meetingId) setCards((cs) => [e.card, ...cs.filter((c) => c.id !== e.card.id)])
      else if (e.t === 'status' && e.meetingId === meetingId) setAgentStatus(e)
      else if (e.t === 'activity' && e.meetingId === meetingId) setTurn(e.turn)
      else if (e.t === 'session' && e.meetingId === meetingId) setLive((l) => ({
        turnId: e.turnId,
        sessions: [...(l?.turnId === e.turnId ? l.sessions.filter((s) => s.id !== e.session.id) : []), e.session],
      }))
    })
  }, [meetingId])
  // keyed on whether a turn runs, not on each activity event, or the frequent events would keep restarting the clock
  const running = turn !== null
  useEffect(() => {
    if (!running) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [running])

  if (!status) return null
  const s = agentStatus?.status ?? 'idle'
  // the live copy while its turn runs, then the one saved on the card
  const sessions = open ? (live?.turnId === open.turnId ? live.sessions : cards.find((c) => c.run?.id === open.turnId)?.sessions) : undefined
  const session = open ? sessions?.find((x) => x.id === open.sessionId) : undefined
  return (
    <div data-testid="agent-tab" className="agent-tab" data-session-open={!!open}>
      <div className="agent-tab-main">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-[13px] font-semibold">Agent</h2>
          <span data-testid="agent-status" data-status={s} className="agent-status text-[12px] text-muted" role="status">
            {s === 'error' ? agentStatus?.message ?? 'Error' : STATUS_TEXT[s]}
          </span>
          <AgentSettings status={status} onChange={refresh} />
        </div>
        <AgentBrief meetingId={meetingId} />
        <AgentLive turn={turn} now={now} onOpen={(id) => { if (turn) setOpen({ turnId: turn.id, sessionId: id }) }} />
        {cards.length === 0 ? <p className="text-[12px] text-muted">Suggestions appear here when a technical topic or question comes up.</p>
          : [...cards].sort((a, b) => b.updatedAt - a.updatedAt).map((c) => (
            <AgentCard key={c.id} card={c} onRate={(r, why) => void agent.rate(meetingId, c.id, r, why)}
              onOpen={(id) => { if (c.run) setOpen({ turnId: c.run.id, sessionId: id }) }} />
          ))}
      </div>
      {open && <AgentSession title={open.sessionId === 'main' ? 'Main agent' : open.sessionId} session={session} onClose={() => setOpen(null)} />}
    </div>
  )
}
