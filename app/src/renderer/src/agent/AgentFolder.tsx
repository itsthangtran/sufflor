// shortcut: English only; move to t() and add every locale table when the agent ships
import { useEffect, useState } from 'react'
import { OldProjects } from './AgentSettings'

type MeetingFolder = { folder: { id: string; name: string } | null; folders: { id: string; name: string }[]; error: string | null }

/** the folder whose context the agent uses for this meeting, and a picker to choose or change it */
export function AgentFolder({ meetingId }: { meetingId: string }) {
  const agent = window.yogurt.agent
  const [state, setState] = useState<MeetingFolder | null>(null)
  const [changing, setChanging] = useState(false)
  const [failed, setFailed] = useState(false)
  const [old, setOld] = useState<string[]>([])
  const none = state?.folders.length === 0
  // no folder has a context yet: someone upgrading may still have project files from before
  useEffect(() => { if (none) void agent.status().then((s) => setOld(s?.oldProjects ?? [])) }, [none])
  useEffect(() => {
    setChanging(false)
    setFailed(false)
    let live = true // a slow answer for the previous meeting must not land on this one
    const load = () => void agent.meetingFolder(meetingId).then((r) => { if (live) setState(r) })
    load()
    const off = agent.onEvent((e) => { if (e.t === 'status' && e.meetingId === meetingId) load() })
    return () => { live = false; off() }
  }, [meetingId])
  if (!state) return null

  const choose = async (id: string) => {
    if (!id) return
    const ok = await agent.setMeetingFolder(meetingId, id)
    setFailed(!ok)
    if (!ok) return
    setChanging(false)
    setState(await agent.meetingFolder(meetingId))
  }
  const picker = !state.folders.length
    ? <span>Add an agent context to a folder first (folder page → Agent context).</span>
    : <select data-testid="agent-folder-choose" aria-label="Folder" value="" onChange={(e) => void choose(e.target.value)}>
      <option value="">Choose…</option>
      {state.folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
    </select>
  return (
    <div data-testid="agent-folder" className="flex flex-wrap items-center gap-2 text-[12px]">
      {state.folder ? <>
        <span>Folder: <b>{state.folder.name}</b></span>
        {changing ? picker : <button type="button" className="workspace-button" onClick={() => setChanging(true)}>Change</button>}
        {state.error && <span className="agent-card-warning">{state.error}</span>}
      </> : <>
        <span>Choose a folder for this meeting</span>
        {picker}
      </>}
      {failed && <span className="agent-card-warning">Could not use that folder</span>}
      {none && <OldProjects files={old} />}
    </div>
  )
}
