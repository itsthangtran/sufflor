// shortcut: English only; move to t() and add every locale table when the agent ships
import './agent.css'
import { useEffect, useState } from 'react'
import type { AgentEvent, Card, TurnActivity } from '../../../shared/agent'
import { AgentCard } from './AgentCard'
import { AgentLive } from './AgentLive'
import { AgentSettings } from './AgentSettings'
import { AgentTrace } from './AgentTrace'

type Status = { fake: boolean; omp: string | null; project: string | null; projects: string[]; model: string | null }

const STATUS_TEXT = { idle: 'Listening', thinking: 'Thinking…', stopped: 'Stopped' }

/** the note's Agent tab: settings, the running turn, and the cards */
export function AgentTab({ meetingId }: { meetingId: string }) {
  const agent = window.yogurt.agent
  const [status, setStatus] = useState<Status | null>(null)
  const [cards, setCards] = useState<Card[]>([])
  const [agentStatus, setAgentStatus] = useState<Extract<AgentEvent, { t: 'status' }> | null>(null)
  const [turn, setTurn] = useState<TurnActivity | null>(null)
  const [tracing, setTracing] = useState<string | null>(null)
  const [now, setNow] = useState(Date.now)

  const refresh = () => void agent.status().then(setStatus)
  useEffect(refresh, [])
  useEffect(() => {
    setCards([])
    setAgentStatus(null)
    setTurn(null)
    void agent.cards(meetingId).then((c) => setCards(c ?? []))
    return agent.onEvent((e) => {
      if (e.t === 'card' && e.card.meetingId === meetingId) setCards((cs) => [e.card, ...cs.filter((c) => c.id !== e.card.id)])
      else if (e.t === 'status' && e.meetingId === meetingId) setAgentStatus(e)
      else if (e.t === 'activity' && e.meetingId === meetingId) setTurn(e.turn)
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
  return (
    <div data-testid="agent-tab" className="agent-tab">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-[13px] font-semibold">Agent</h2>
        <span data-testid="agent-status" data-status={s} className="agent-status text-[12px] text-muted" role="status">
          {s === 'error' ? agentStatus?.message ?? 'Error' : STATUS_TEXT[s]}
        </span>
        <AgentSettings status={status} onChange={refresh} />
      </div>
      <AgentLive turn={turn} now={now} />
      {cards.length === 0 ? <p className="text-[12px] text-muted">Suggestions appear here when a technical topic or question comes up.</p>
        : [...cards].sort((a, b) => b.updatedAt - a.updatedAt).map((c) => (
          <div key={c.id}>
            <AgentCard card={c} tracing={tracing === c.id} onTrace={() => setTracing((t) => (t === c.id ? null : c.id))}
              onRate={(r, why) => void agent.rate(meetingId, c.id, r, why)} />
            {tracing === c.id && <AgentTrace card={c} />}
          </div>
        ))}
    </div>
  )
}
