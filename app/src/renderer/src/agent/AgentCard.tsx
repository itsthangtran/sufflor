// shortcut: English only; move to t() and add every locale table when the agent ships
import { type ReactNode, useState } from 'react'
import type { Card, Line } from '../../../shared/agent'
import { RunRows } from './AgentLive'

const clock = (ms: number) => {
  const s = Math.floor(ms / 1000)
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}
const who = (l: Line) => (l.track === 'me' ? 'Me' : l.speaker ?? 'Them')

/** one prompt: what was asked, the line to say, and a rating once it is answered */
export function AgentCard({ card, onRate, onOpen }: { card: Card; onRate: (rating: 'useful' | 'wrong', reason: string | null) => void; onOpen: (sessionId: string) => void }) {
  const [wrong, setWrong] = useState(false)
  const [reason, setReason] = useState(card.reason ?? '')
  const stage = card.stage ?? 'answered'
  const heard = card.heard ?? []
  const quote = card.quote
  // only the last line that holds the quote is marked
  const marked = quote ? heard.map((l) => l.text.includes(quote)).lastIndexOf(true) : -1
  const text = (l: Line, i: number): ReactNode => {
    if (i !== marked || !quote) return l.text
    const at = l.text.lastIndexOf(quote)
    return <>{l.text.slice(0, at)}<mark data-testid="agent-heard-quote">{quote}</mark>{l.text.slice(at + quote.length)}</>
  }

  return (
    <article data-testid="agent-card" data-card-id={card.id} data-stage={stage} className="agent-card">
      <header className="flex items-baseline gap-2">
        <time className="text-[11px] text-muted tabular-nums">{new Date(card.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
        <h3 data-testid="agent-card-topic" className="text-[13px] font-semibold">{card.topic}</h3>
        {stage === 'answered' && <span className="text-[11px] text-muted tabular-nums">{`answered in ${Math.max(0, Math.round(card.latencyMs / 1000))} s`}</span>}
        {stage === 'checking' && <span data-testid="agent-card-checking" className="agent-card-checking text-[11px]">Checking the code…</span>}
        {stage === 'partial' && <span data-testid="agent-card-partial" className="agent-card-checking text-[11px]">Partial answer, still checking</span>}
        {stage === 'unanswered' && <span data-testid="agent-card-unanswered" className="text-[11px] text-muted">No answer found</span>}
      </header>
      <div data-testid="agent-card-heard" className="flex flex-col gap-1 text-[12px] text-muted">
        {heard.length ? heard.map((l, i) => <p key={i}>{`[${clock(l.startMs)}] ${who(l)}: `}{text(l, i)}</p>) : <p>{card.question}</p>}
      </div>
      <div data-testid="agent-card-say" className="agent-card-say text-[15px]">{card.say}</div>
      {stage === 'answered' && !card.grounded && <p data-testid="agent-card-ungrounded" className="agent-card-warning text-[12px]">Assumption: no source in the code backs this</p>}
      {card.run && <RunRows run={card.run} seconds={Math.max(0, Math.round((card.updatedAt - card.run.startedAt) / 1000))} onOpen={onOpen} />}
      {stage === 'answered' && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <button type="button" data-testid="agent-rate-useful" aria-pressed={card.rating === 'useful'} className="workspace-button" onClick={() => onRate('useful', null)}>Useful</button>
            <button type="button" data-testid="agent-rate-wrong" aria-pressed={card.rating === 'wrong'} className="workspace-button" onClick={() => setWrong(true)}>Wrong</button>
            {card.reason && <span className="text-[12px] text-muted">{card.reason}</span>}
          </div>
          {wrong && (
            <div className="flex items-center gap-2">
              <input data-testid="agent-rate-reason" aria-label="Why is it wrong?" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
              <button type="button" data-testid="agent-rate-save" className="workspace-button primary" onClick={() => { onRate('wrong', reason.trim() || null); setWrong(false) }}>Save</button>
            </div>
          )}
        </div>
      )}
    </article>
  )
}
