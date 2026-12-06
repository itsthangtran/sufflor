// shortcut: English only; move to t() and add every locale table when the agent ships
import './agent.css'
import { useEffect, useState } from 'react'

/** a folder's agent context: Purpose, Glossary and the Repos the meeting agent reads for its meetings */
export function FolderContext({ folderId, onDone }: { folderId: string; onDone: () => void }) {
  const agent = window.yogurt.agent
  const [text, setText] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    void (async () => {
      const md = (await agent.folderContext(folderId)) ?? (await agent.template())
      if (live) setText(md)
    })()
    return () => { live = false }
  }, [folderId])

  const save = async () => {
    const r = await agent.saveFolderContext(folderId, text ?? '')
    if (!r) setError('Could not save the context')
    else if ('error' in r) setError(r.error)
    else onDone()
  }

  return (
    <div data-testid="folder-agent-context" className="agent-settings flex flex-col gap-2">
      <p className="text-[12px] text-muted">The meeting agent reads these repositories and this context for meetings in this folder.</p>
      <textarea aria-label="Agent context" rows={14} value={text ?? ''} disabled={text === null} onChange={(e) => { setText(e.target.value); setError(null) }} />
      {error && <p data-testid="folder-agent-context-error" className="agent-card-warning text-[12px]">{error}</p>}
      <div className="flex gap-2">
        <button type="button" data-testid="folder-agent-context-save" className="workspace-button primary" disabled={text === null} onClick={() => void save()}>Save</button>
        <button type="button" className="workspace-button" onClick={onDone}>Cancel</button>
      </div>
    </div>
  )
}
