// shortcut: English only; move to t() and add every locale table when the agent ships
import type { TurnActivity } from '../../../shared/agent'

/** the running turn and its scouts, like OMP's Agent Hub; `now` comes in so the view stays pure */
export function AgentLive({ turn, now }: { turn: TurnActivity | null; now: number }) {
  if (!turn) return null
  return (
    <section data-testid="agent-live" className="agent-live" aria-live="polite">
      <span className="text-[11px] text-muted">Running</span>
      <div data-testid="agent-live-turn" className="flex items-center gap-2">
        <span className="agent-live-dot" />
        {`Turn · ${turn.model ?? 'starting'} · ${Math.max(0, Math.round((now - turn.startedAt) / 1000))} s · ${turn.toolCount} tools · $${turn.costUsd.toFixed(3)}`}
      </div>
      {turn.scouts.map((s) => (
        <div key={s.id} data-testid="agent-live-scout" data-status={s.status}>
          {`↳ ${s.agent} · ${s.model ?? '…'} · ${s.status} · `}
          <span className="agent-live-tool" title={s.tool ?? ''}>{s.tool ?? 'thinking'}</span>
          {` · ${s.toolCount} tools · $${s.costUsd.toFixed(3)} · ${Math.round(s.durationMs / 1000)} s`}
        </div>
      ))}
    </section>
  )
}
