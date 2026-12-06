// shortcut: English only; move to t() and add every locale table when the agent ships
import './agent.css'
import { useEffect, useState } from 'react'
import { DEFAULT_MODEL } from '../../../shared/agent'

type Status = { fake: boolean; omp: string | null; model: string | null; oldProjects: string[] }
type Tools = { tools: { name: string; allowed: boolean }[] } | { error: string }

/** project files from before folders held the agent's context: Sufflor no longer reads them, so it says where they are */
export function OldProjects({ files }: { files: string[] }) {
  if (!files.length) return null
  return (
    <div data-testid="agent-old-projects" className="agent-card-warning flex basis-full flex-col gap-1 text-[12px]">
      <p>Sufflor no longer reads these project files. Copy each one into a folder's Agent context (folder page → Agent context), then move the file out of this folder:</p>
      {files.map((f) => <code key={f} className="break-all">{f}</code>)}
    </div>
  )
}

/** Settings → Agent: the omp path, the model and the MCP tools the agent may call, shared by every meeting */
export function AgentSettings({ active }: { active: boolean }) {
  const agent = window.yogurt.agent
  const [status, setStatus] = useState<Status | null>(null)
  const [models, setModels] = useState<string[] | null>(null)
  const [ompPath, setOmpPath] = useState('')
  const [ompError, setOmpError] = useState(false)
  const [tools, setTools] = useState<Tools | 'loading' | null>(null)
  const refresh = () => void agent.status().then(setStatus)
  // Settings search renders every page at once: nothing here may look for or start omp until the page is shown
  useEffect(() => { if (active && !status) refresh() }, [active])
  const hasOmp = !!status && (!!status.omp || status.fake)
  useEffect(() => { if (active && hasOmp && !models) void agent.models().then((m) => setModels(m ?? [])) }, [active, hasOmp])

  const findTools = async () => {
    setTools('loading')
    setTools((await agent.mcpTools()) ?? { error: 'Could not list the MCP tools' })
  }
  const toggle = (name: string, allowed: boolean) => {
    if (!tools || tools === 'loading' || 'error' in tools) return
    const next = tools.tools.map((x) => (x.name === name ? { ...x, allowed } : x))
    setTools({ tools: next })
    void agent.setMcpAllow(next.filter((x) => x.allowed).map((x) => x.name)).then((ok) => { if (!ok) setTools({ error: 'Could not save the allowed tools' }) })
  }

  return (
    <div data-testid="settings-agent" className="settings-group agent-settings">
      {status && <>
        <OldProjects files={status.oldProjects} />
        <div data-testid="agent-omp" className="settings-row flex flex-wrap items-center gap-2">
          <p className="settings-label">Oh My Pi (omp)</p>
          <p className="settings-description">{status.fake ? 'Fake mode' : status.omp ?? 'Not found'}</p>
          <input aria-label="Path to omp" value={ompPath} onChange={(e) => { setOmpPath(e.target.value); setOmpError(false) }} placeholder="/Users/you/.bun/bin/omp" />
          <button type="button" className="workspace-button" onClick={async () => { if (await agent.setOmpPath(ompPath)) refresh(); else setOmpError(true) }}>Save</button>
          {ompError && <p className="agent-card-warning text-[12px]">Not an executable file</p>}
        </div>
        <div className="settings-row flex flex-wrap items-center gap-2">
          <label htmlFor="agent-model" className="settings-label">Model</label>
          <select id="agent-model" data-testid="agent-model" aria-label="Model" value={status.model ?? ''} onChange={async (e) => { await agent.setModel(e.target.value || null); refresh() }}>
            <option value="">{`Default (${DEFAULT_MODEL})`}</option>
            {(models ?? []).map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          <p className="settings-description">Applies from the next recording.</p>
        </div>
        <div data-testid="agent-mcp" className="settings-row flex flex-col items-start gap-2">
          <p className="settings-label">MCP tools</p>
          <p className="settings-description">Only allow tools that read. The agent never needs tools that write.</p>
          <button type="button" data-testid="agent-mcp-find" className="workspace-button" disabled={tools === 'loading'} onClick={() => void findTools()}>Find MCP tools</button>
          {tools === 'loading' ? <p className="text-[12px] text-muted">Looking for tools…</p>
            : tools && 'error' in tools ? <p className="agent-card-warning text-[12px]">{tools.error}</p>
            : tools && !tools.tools.length ? <p className="text-[12px] text-muted">No MCP tools found in your Oh My Pi setup.</p>
            : tools?.tools.map((x) => (
              <label key={x.name} className="flex items-center gap-2 text-[12px]">
                <input type="checkbox" data-testid={`agent-mcp-tool-${x.name}`} checked={x.allowed} onChange={(e) => toggle(x.name, e.target.checked)} />{x.name}
              </label>
            ))}
        </div>
      </>}
    </div>
  )
}
