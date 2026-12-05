import type { Card } from '../../../shared/agent'

export function AgentCard({ card, onTrace, tracing }: { card: Card; onTrace: () => void; tracing: boolean }) {
  return (
    <article data-testid="agent-card" data-card-id={card.id} className="agent-card">
      <header className="flex items-baseline gap-2">
        <time className="text-[11px] text-muted tabular-nums">{new Date(card.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
        <h3 data-testid="agent-card-topic" className="text-[13px] font-semibold">{card.topic}</h3>
      </header>
      {card.question !== null && <p data-testid="agent-card-question" className="text-[12px] text-muted">{card.question}</p>}
      <p data-testid="agent-card-explanation" className="text-[13px]">{card.explanation}</p>
      <div data-testid="agent-card-say" className="agent-card-say">
        <span className="text-[11px] text-muted">You could say</span>
        <p className="text-[13px]">{card.say}</p>
      </div>
      {!card.grounded && <p data-testid="agent-card-ungrounded" className="agent-card-warning text-[12px]">Assumption: no source in the code backs this</p>}
      {card.sources.length > 0 && (
        <ul className="agent-card-sources">
          {card.sources.map((s) => <li key={s.path + ':' + s.line} data-testid="agent-card-source">{`${s.path}:${s.line}`}</li>)}
        </ul>
      )}
      <div>
        <button type="button" data-testid="agent-card-trace" aria-expanded={tracing} className="workspace-button" onClick={onTrace}>Trace</button>
      </div>
    </article>
  )
}
