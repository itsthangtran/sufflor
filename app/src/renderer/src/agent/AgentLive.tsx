// shortcut: English only; move to t() and add every locale table when the agent ships
import type { TurnActivity } from '../../../shared/agent'

/** OMP-style rows for one turn: the main agent, then each scout; a click opens that session */
export function RunRows({ run, seconds, onOpen }: { run: TurnActivity; seconds: number; onOpen: (sessionId: string) => void }) {
  return (
    <div data-testid="agent-run-rows" className="agent-run-rows">
      <button type="button" data-testid="agent-run-row" data-session="main" className="agent-run-row" onClick={() => onOpen('main')}>
        {`● Main · ${run.model ?? 'starting'} · ${run.toolCount} tools · $${run.costUsd.toFixed(3)} · ${seconds} s`}
      </button>
      {run.scouts.map((s) => (
        <button key={s.id} type="button" data-testid="agent-run-row" data-session={s.id} data-status={s.status} className="agent-run-row" onClick={() => onOpen(s.id)}>
          {`↳ ${s.id} · ${s.model ?? '…'} · ${s.status} · `}
          <span className="agent-live-tool" title={s.tool ?? ''}>{s.tool ?? (s.status === 'running' ? 'thinking' : 'done')}</span>
          {` · ${s.toolCount} tools · $${s.costUsd.toFixed(3)} · ${Math.round(s.durationMs / 1000)} s`}
        </button>
      ))}
    </div>
  )
}

/** the running turn; `now` comes in so the view stays pure */
export function AgentLive({ turn, now, onOpen }: { turn: TurnActivity | null; now: number; onOpen: (sessionId: string) => void }) {
  if (!turn) return null
  return (
    <section data-testid="agent-live" className="agent-live" aria-live="polite">
      <span className="text-[11px] text-muted">Running</span>
      <RunRows run={turn} seconds={Math.max(0, Math.round((now - turn.startedAt) / 1000))} onOpen={onOpen} />
    </section>
  )
}
