// shortcut: English only; move to t() and add every locale table when the agent ships
import type { Session } from '../../../shared/agent'

/** one whole session as OMP shows it: the prompt or task, thinking, tool calls with arguments, results, and the answer */
export function AgentSession({ title, session, onClose }: { title: string; session: Session | undefined; onClose: () => void }) {
  return (
    <aside data-testid="agent-session" className="agent-session" aria-label={title}>
      <header className="flex items-center justify-between gap-2">
        <h3 className="text-[13px] font-semibold">{title}</h3>
        <button type="button" data-testid="agent-session-close" aria-label="Close session" className="workspace-button" onClick={onClose}>✕</button>
      </header>
      {!session?.messages.length ? <p className="text-[12px] text-muted">Waiting for the first message…</p> : session.messages.map((m, i) => (
        m.role === 'toolResult' ? (
          <details key={i} data-testid="agent-session-result" className="agent-session-result">
            <summary>{`${m.tool ?? 'tool'} result${m.isError ? ' (error)' : ''}`}</summary>
            <pre>{m.blocks.map((b) => (b.type === 'call' ? '' : b.text)).join('\n')}</pre>
          </details>
        ) : (
          <div key={i} className="agent-session-message" data-role={m.role}>
            {m.role === 'user' && <span className="agent-session-caption">{session.id === 'main' ? 'Prompt' : 'Task'}</span>}
            {m.blocks.map((b, j) => (b.type === 'call'
              ? <div key={j} data-testid="agent-session-call" className="agent-session-call">{`▸ ${b.name} ${b.args}`}</div>
              : b.type === 'thinking'
                ? <p key={j} className="agent-session-thinking">{b.text}</p>
                : <p key={j} data-testid="agent-session-text" className="agent-session-text">{b.text}</p>))}
          </div>
        )
      ))}
    </aside>
  )
}
