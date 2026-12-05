// shortcut: English only; move to t() and add every locale table when the agent ships
import './agent.css'
import { useEffect, useState } from 'react'
import { type AgentEvent, type Card, DEFAULT_MODEL } from '../../../shared/agent'
import { AgentCard } from './AgentCard'
import { AgentTrace } from './AgentTrace'

type Status = { fake: boolean; omp: string | null; project: string | null; projects: string[]; model: string | null }
type Editing = { name: string; markdown: string; error?: string }

const STATUS_TEXT = { idle: 'Listening', thinking: 'Thinking…', stopped: 'Stopped' }

export function AgentPanel({ meetingId, recording }: { meetingId: string; recording: boolean }) {
  const agent = window.yogurt.agent
  const [status, setStatus] = useState<Status | null>(null)
  const [models, setModels] = useState<string[]>([])
  const [cards, setCards] = useState<Card[]>([])
  const [agentStatus, setAgentStatus] = useState<Extract<AgentEvent, { t: 'status' }> | null>(null)
  const [editing, setEditing] = useState<Editing | null>(null)
  const [tracing, setTracing] = useState<string | null>(null)
  const [ompPath, setOmpPath] = useState('')
  const [ompError, setOmpError] = useState(false)

  const refresh = () => void agent.status().then(setStatus)
  useEffect(refresh, [])
  useEffect(() => {
    setCards([])
    setAgentStatus(null)
    void agent.cards(meetingId).then((c) => setCards(c ?? []))
  }, [meetingId])
  useEffect(() => agent.onEvent((e) => {
    if (e.t === 'card' && e.card.meetingId === meetingId) setCards((cs) => [e.card, ...cs.filter((c) => c.id !== e.card.id)])
    else if (e.t === 'status' && e.meetingId === meetingId) setAgentStatus(e)
  }), [meetingId])

  const visible = !!status && (status.fake ? !!status.project : recording || cards.length > 0)
  const hasOmp = !!status && (!!status.omp || status.fake)
  useEffect(() => {
    if (!visible) return
    document.documentElement.dataset.agentPanel = 'open'
    return () => { delete document.documentElement.dataset.agentPanel }
  }, [visible])
  useEffect(() => { if (visible && hasOmp) void agent.models().then((m) => setModels(m ?? [])) }, [visible, hasOmp])

  if (!visible || !status) return null
  const s = agentStatus?.status ?? 'idle'
  const save = async () => {
    if (!editing) return
    const r = await agent.saveProject(editing.name, editing.markdown)
    if (!r) return setEditing({ ...editing, error: 'Use a name of letters, digits, spaces, dots, dashes or underscores' })
    if ('error' in r) return setEditing({ ...editing, error: r.error })
    await agent.selectProject(editing.name)
    setEditing(null)
    refresh()
  }

  return (
    <aside data-testid="agent-panel" className="agent-panel" aria-label="Meeting agent">
      <header className="flex items-center justify-between">
        <h2 className="text-[13px] font-semibold">Agent</h2>
        <span data-testid="agent-status" data-status={s} className="agent-status text-[12px] text-muted" role="status">
          {s === 'error' ? agentStatus?.message ?? 'Error' : STATUS_TEXT[s]}
        </span>
      </header>

      <div data-testid="agent-omp" className="flex flex-col gap-2">
        {!hasOmp ? (
          <>
            <p className="text-[12px]">Oh My Pi (omp) was not found. Install it, or enter the path to the omp binary.</p>
            <input aria-label="Path to omp" value={ompPath} onChange={(e) => { setOmpPath(e.target.value); setOmpError(false) }} placeholder="/Users/you/.bun/bin/omp" />
            {ompError && <p className="agent-card-warning text-[12px]">Not an executable file</p>}
            <div><button type="button" className="workspace-button" onClick={async () => { if (await agent.setOmpPath(ompPath)) refresh(); else setOmpError(true) }}>Save</button></div>
          </>
        ) : (
          <div className="flex items-center gap-2">
            <select data-testid="agent-model" aria-label="Model" value={status.model ?? ''} onChange={async (e) => { await agent.setModel(e.target.value || null); refresh() }}>
              <option value="">{`Default (${DEFAULT_MODEL})`}</option>
              {models.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            <button type="button" className="workspace-button shrink-0" title="Opens the list of read-only MCP tools the agent may call" onClick={() => void agent.openMcpAllow()}>Allowed MCP tools</button>
          </div>
        )}
      </div>

      <div data-testid="agent-project" className="flex items-center gap-2">
        <select aria-label="Project" value={status.project ?? ''} onChange={async (e) => { await agent.selectProject(e.target.value); refresh() }}>
          {!status.project && <option value="">Choose a project</option>}
          {status.projects.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <button type="button" className="workspace-button shrink-0" disabled={!status.project} onClick={async () => {
          if (status.project) setEditing({ name: status.project, markdown: (await agent.readProject(status.project)) ?? '' })
        }}>Edit</button>
        <button type="button" className="workspace-button shrink-0" onClick={async () => setEditing({ name: '', markdown: await agent.template() })}>New project</button>
      </div>

      {editing && (
        <div data-testid="agent-project-editor" className="flex flex-col gap-2">
          <input aria-label="Project name" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value, error: undefined })} />
          <textarea aria-label="Project context" rows={14} value={editing.markdown} onChange={(e) => setEditing({ ...editing, markdown: e.target.value, error: undefined })} />
          {editing.error && <p data-testid="agent-project-error" className="agent-card-warning text-[12px]">{editing.error}</p>}
          <div className="flex gap-2">
            <button type="button" className="workspace-button primary" onClick={() => void save()}>Save</button>
            <button type="button" className="workspace-button" onClick={() => setEditing(null)}>Cancel</button>
          </div>
        </div>
      )}

      {cards.length === 0 ? <p className="text-[12px] text-muted">Suggestions appear here when a technical topic or question comes up.</p>
        : [...cards].sort((a, b) => b.updatedAt - a.updatedAt).map((c) => (
          <div key={c.id}>
            <AgentCard card={c} tracing={tracing === c.id} onTrace={() => setTracing((t) => (t === c.id ? null : c.id))} />
            {tracing === c.id && <AgentTrace card={c} />}
          </div>
        ))}
    </aside>
  )
}
