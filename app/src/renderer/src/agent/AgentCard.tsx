// shortcut: English only; move to t() and add every locale table when the agent ships
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react'
import type { Card, Line } from '../../../shared/agent'
import { curve } from './traceLayout'

const clock = (ms: number) => {
  const s = Math.floor(ms / 1000)
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}
const who = (l: Line) => (l.track === 'me' ? 'Me' : l.speaker ?? 'Them')

/** one suggestion with its evidence: the lines it answers, what to say, sources with their code, the steps, and a rating */
export function AgentCard({ card, onTrace, tracing, onRate }: {
  card: Card
  onTrace: () => void
  tracing: boolean
  onRate?: (rating: 'useful' | 'wrong', reason: string | null) => void
}) {
  const [open, setOpen] = useState<number | null>(null)
  const [wrong, setWrong] = useState(false)
  const [reason, setReason] = useState(card.reason ?? '')
  const grid = useRef<HTMLDivElement>(null)
  const mark = useRef<HTMLElement>(null)
  const say = useRef<HTMLDivElement>(null)
  const [link, setLink] = useState<string | null>(null)

  const heard = card.heard ?? []
  const quote = card.quote
  // only the last line that holds the quote is marked
  const marked = quote ? heard.map((l) => l.text.includes(quote)).lastIndexOf(true) : -1

  useLayoutEffect(() => {
    const el = grid.current
    if (!el) return
    const measure = () => {
      if (!mark.current || !say.current) return setLink(null)
      const g = el.getBoundingClientRect()
      const m = mark.current.getBoundingClientRect()
      const s = say.current.getBoundingClientRect()
      setLink(curve(m.right - g.left, m.top + m.height / 2 - g.top, s.left - g.left, s.top + s.height / 2 - g.top))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [card.quote, card.heard, card.say])

  const text = (l: Line, i: number): ReactNode => {
    if (i !== marked || !quote) return l.text
    const at = l.text.lastIndexOf(quote)
    return <>{l.text.slice(0, at)}<mark ref={mark} data-testid="agent-heard-quote">{quote}</mark>{l.text.slice(at + quote.length)}</>
  }
  const steps = card.trace.filter((t) => t.kind === 'subagent' || t.kind === 'tool').map((t) => t.label)
  const source = open !== null ? card.sources[open] : undefined

  return (
    <article data-testid="agent-card" data-card-id={card.id} className="agent-card">
      <header className="flex items-baseline gap-2">
        <time className="text-[11px] text-muted tabular-nums">{new Date(card.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
        <h3 data-testid="agent-card-topic" className="text-[13px] font-semibold">{card.topic}</h3>
        <span className="text-[11px] text-muted tabular-nums">{`${Math.round(card.latencyMs / 1000)} s`}</span>
      </header>

      <div ref={grid} className="agent-card-grid">
        <div data-testid="agent-card-heard" className="flex flex-col gap-1 text-[12px]">
          <span className="text-[11px] text-muted">Heard</span>
          {heard.length
            ? heard.map((l, i) => <p key={i}>{`[${clock(l.startMs)}] ${who(l)}: `}{text(l, i)}</p>)
            : <p className="text-muted">{card.question}</p>}
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-[11px] text-muted">You could say</span>
          <div ref={say} data-testid="agent-card-say" className="agent-card-say text-[13px]">{card.say}</div>
          <span className="text-[11px] text-muted">Explanation</span>
          <p data-testid="agent-card-explanation" className="text-[13px]">{card.explanation}</p>
          {!card.grounded && <p data-testid="agent-card-ungrounded" className="agent-card-warning text-[12px]">Assumption: no source in the code backs this</p>}
          {card.sources.length > 0 && <span className="text-[11px] text-muted">Sources</span>}
          {card.sources.map((s, i) => (
            <button key={s.path + ':' + s.line} type="button" data-testid="agent-card-source" aria-expanded={open === i} onClick={() => setOpen((o) => (o === i ? null : i))}>
              {`${s.path}:${s.line}`}
            </button>
          ))}
        </div>
        <svg aria-hidden="true" className="agent-card-links">
          {link && <path data-testid="agent-heard-link" d={link} />}
        </svg>
      </div>

      {source && (
        <div data-testid="agent-source-detail" className="flex flex-col gap-1">
          <p className="text-[11px] text-muted">{`Found by: ${source.via ?? 'not recorded'}`}</p>
          {source.snippet
            ? <pre data-testid="agent-source-snippet">{source.snippet.lines.map((l, i) => {
                const n = source.snippet!.start + i
                return <div key={n} className={n === source.line ? 'hit' : undefined}>{`${String(n).padStart(4)}  ${l}`}</div>
              })}</pre>
            : <p className="text-[12px] text-muted">No snippet saved</p>}
        </div>
      )}

      <div className="flex items-center gap-2">
        <p data-testid="agent-card-steps" className="min-w-0 flex-1 truncate text-[11px] text-muted">
          {steps.slice(0, 6).join(' → ') + (steps.length > 6 ? ' …' : '')}
        </p>
        <button type="button" data-testid="agent-card-trace" aria-expanded={tracing} className="workspace-button" onClick={onTrace}>Trace</button>
      </div>

      {onRate && (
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
