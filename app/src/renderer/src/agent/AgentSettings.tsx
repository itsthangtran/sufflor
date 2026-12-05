// shortcut: English only; move to t() and add every locale table when the agent ships
import { useEffect, useState } from 'react'
import { DEFAULT_MODEL } from '../../../shared/agent'

type Status = { fake: boolean; omp: string | null; project: string | null; projects: string[]; model: string | null }
type Editing = { name: string; markdown: string; error?: string }

/** omp path, model, allowed MCP tools, and the project picker and editor */
export function AgentSettings({ status, onChange }: { status: Status; onChange: () => void }) {
  const agent = window.yogurt.agent
  const [models, setModels] = useState<string[]>([])
  const [editing, setEditing] = useState<Editing | null>(null)
  const [ompPath, setOmpPath] = useState('')
  const [ompError, setOmpError] = useState(false)
  const hasOmp = !!status.omp || status.fake
  useEffect(() => { if (hasOmp) void agent.models().then((m) => setModels(m ?? [])) }, [hasOmp])

  const save = async () => {
    if (!editing) return
    const r = await agent.saveProject(editing.name, editing.markdown)
    if (!r) return setEditing({ ...editing, error: 'Use a name of letters, digits, spaces, dots, dashes or underscores' })
    if ('error' in r) return setEditing({ ...editing, error: r.error })
    await agent.selectProject(editing.name)
    setEditing(null)
    onChange()
  }

  return (
    <div data-testid="agent-settings" className="agent-settings flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <div data-testid="agent-omp" className="flex flex-wrap items-center gap-2">
          {!hasOmp ? (
            <>
              <p className="text-[12px]">Oh My Pi (omp) was not found. Install it, or enter the path to the omp binary.</p>
              <input aria-label="Path to omp" value={ompPath} onChange={(e) => { setOmpPath(e.target.value); setOmpError(false) }} placeholder="/Users/you/.bun/bin/omp" />
              {ompError && <p className="agent-card-warning text-[12px]">Not an executable file</p>}
              <button type="button" className="workspace-button" onClick={async () => { if (await agent.setOmpPath(ompPath)) onChange(); else setOmpError(true) }}>Save</button>
            </>
          ) : (
            <>
              <select data-testid="agent-model" aria-label="Model" value={status.model ?? ''} onChange={async (e) => { await agent.setModel(e.target.value || null); onChange() }}>
                <option value="">{`Default (${DEFAULT_MODEL})`}</option>
                {models.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
              <button type="button" className="workspace-button shrink-0" title="Opens the list of read-only MCP tools the agent may call" onClick={() => void agent.openMcpAllow()}>Allowed MCP tools</button>
            </>
          )}
        </div>

        <div data-testid="agent-project" className="flex items-center gap-2">
          <select aria-label="Project" value={status.project ?? ''} onChange={async (e) => { await agent.selectProject(e.target.value); onChange() }}>
            {!status.project && <option value="">Choose a project</option>}
            {status.projects.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <button type="button" className="workspace-button shrink-0" disabled={!status.project} onClick={async () => {
            if (status.project) setEditing({ name: status.project, markdown: (await agent.readProject(status.project)) ?? '' })
          }}>Edit</button>
          <button type="button" className="workspace-button shrink-0" onClick={async () => setEditing({ name: '', markdown: await agent.template() })}>New project</button>
        </div>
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
    </div>
  )
}
