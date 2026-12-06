// shortcut: English only; move to t() and add every locale table when the agent ships
import { useEffect, useRef, useState } from 'react'

/** whether the note shows the Agent tab, whether a folder has an agent context (to open the tab when recording starts), and cards that arrived while the tab was not shown */
export function useAgentTab(meetingId: string, active: boolean, recording: boolean) {
  const [status, setStatus] = useState<{ fake: boolean } | null>(null)
  const [folder, setFolder] = useState(false)
  const [hasCards, setHasCards] = useState(false)
  const [unread, setUnread] = useState<string[]>([])
  const shown = useRef(active)
  shown.current = active
  useEffect(() => {
    void window.yogurt.agent.status().then((s) => setStatus(s && { fake: s.fake }))
    void window.yogurt.agent.meetingFolder(meetingId).then((r) => setFolder(!!r?.folder || !!r?.folders.length))
  }, [meetingId, active])
  useEffect(() => {
    setHasCards(false)
    setUnread([])
    void window.yogurt.agent.cards(meetingId).then((c) => setHasCards(!!c?.length))
  }, [meetingId])
  useEffect(() => window.yogurt.agent.onEvent((e) => {
    if (e.t !== 'card' || e.card.meetingId !== meetingId) return
    setHasCards(true)
    if (!shown.current) setUnread((u) => (u.includes(e.card.id) ? u : [...u, e.card.id]))
  }), [meetingId])
  useEffect(() => { if (active) setUnread([]) }, [active])
  return { available: !!status && (folder || hasCards || (!status.fake && recording)), project: folder, unread: unread.length }
}

export function AgentTabLabel({ unread }: { unread: number }) {
  return <>Agent{unread > 0 && <span data-testid="note-agent-unread" className="agent-unread" aria-label={`${unread} new`}>{unread}</span>}</>
}
