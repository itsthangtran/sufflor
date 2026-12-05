// shortcut: English only; move to t() and add every locale table when the agent ships
import { useEffect, useState } from 'react'

export type BriefStatus = { status: 'preparing' | 'ready' | 'error'; message?: string } | null

export const briefStatusText = (s: BriefStatus) => (!s ? '' : s.status === 'preparing' ? 'Preparing the brief…' : s.status === 'ready' ? 'Brief ready' : s.message ?? 'Could not prepare the brief')

/** paste an agenda, let the agent research the repos, and edit the brief the live agent will use */
export function AgentBrief({ meetingId }: { meetingId: string }) {
  const agent = window.yogurt.agent
  const [agenda, setAgenda] = useState('')
  const [brief, setBrief] = useState<string | null>(null)
  const [status, setStatus] = useState<BriefStatus>(null)
  useEffect(() => {
    setAgenda('')
    setBrief(null)
    setStatus(null)
    let live = true // a read that lands after a switch to another meeting must not show or save its brief there
    void agent.briefRead(meetingId).then((b) => { if (live && b) { setBrief(b); setStatus({ status: 'ready' }) } })
    const off = agent.onEvent((e) => {
      if (e.t !== 'brief' || e.meetingId !== meetingId) return
      setStatus({ status: e.status, message: e.message })
      if (e.markdown != null) setBrief(e.markdown)
    })
    return () => { live = false; off() }
  }, [meetingId])
  return <AgentBriefView agenda={agenda} brief={brief} status={status} onAgenda={setAgenda} onBrief={setBrief}
    onPrepare={() => void agent.briefPrepare(meetingId, agenda)} onSave={() => void agent.briefSave(meetingId, brief ?? '')} />
}

export function AgentBriefView(p: { agenda: string; brief: string | null; status: BriefStatus; onAgenda: (v: string) => void; onBrief: (v: string) => void; onPrepare: () => void; onSave: () => void }) {
  const preparing = p.status?.status === 'preparing'
  return (
    <details data-testid="agent-brief" className="agent-brief">
      <summary className="cursor-pointer text-[13px] font-semibold">Brief{p.status && <span className="text-[12px] font-normal text-muted"> · {briefStatusText(p.status)}</span>}</summary>
      <div className="agent-brief-body">
        <textarea data-testid="agent-brief-agenda" className="agent-brief-text" rows={4} maxLength={5000} placeholder="Paste the meeting agenda"
          value={p.agenda} onChange={(e) => p.onAgenda(e.target.value)} />
        <div className="flex items-center gap-3">
          <button type="button" data-testid="agent-brief-prepare" disabled={preparing || !p.agenda.trim()} onClick={p.onPrepare}>Prepare</button>
          <span data-testid="agent-brief-status" className="text-[12px] text-muted" role="status">{briefStatusText(p.status)}</span>
        </div>
        {p.brief != null && <>
          <textarea data-testid="agent-brief-text" className="agent-brief-text" rows={12} maxLength={20000} value={p.brief} onChange={(e) => p.onBrief(e.target.value)} />
          <div><button type="button" data-testid="agent-brief-save" onClick={p.onSave}>Save</button></div>
        </>}
      </div>
    </details>
  )
}
