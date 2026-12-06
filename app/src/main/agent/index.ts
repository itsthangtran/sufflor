import { writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, isAbsolute, join } from 'node:path'
import { type BrowserWindow, type IpcMainInvokeEvent, ipcMain } from 'electron'
import { type AgentEvent, DEFAULT_MODEL, type Project } from '../../shared/agent'
import { isId } from '../ipcArgs'
import type { Segment, Store } from '../store'
import { BRIEF_MAX, BRIEF_SYSTEM_PROMPT, prepareBrief } from './brief'
import { fakeSession } from './fakeSession'
import { agentDir, oldProjectFiles, overlayPath, readAllow, readBrief, readCards, readState, writeAllow, writeBrief, writeCards, writePromptFile, writeState } from './files'
import { resolveAgentFolder } from './folder'
import { findOmp, ompArgs, openOmp, openReadonly, runnable } from './omp'
import { parseProject, PROJECT_TEMPLATE } from './project'
import { readReplay, scheduleReplay } from './replay'
import { createAgent } from './runner'

const MODEL = /^[\w.-]+\/[\w.:@-]+$/

type FolderRef = { id: string; name: string }
type ToolList = { tools: { name: string; allowed: boolean }[] } | { error: string }

export function startMeetingAgent(d: {
  win: () => BrowserWindow | null | undefined; userData: string; fake: boolean
  store: Pick<Store, 'folderContext' | 'setFolderContext' | 'agentFolder' | 'setAgentFolder' | 'contextFolders' | 'foldersOf' | 'folder' | 'meeting'>
  changed: () => void
}) {
  const send = (e: AgentEvent) => d.win()?.webContents.send('agent:event', e)
  // the login-shell lookup is slow and synchronous: once, until the path changes
  let bin: string | null | undefined
  const ompBin = () => (bin === undefined ? (bin = findOmp(readState(d.userData).ompPath, homedir())) : bin)
  const deny: string[] = [] // grows when omp offers unknown tools; kept for the app's lifetime
  const start = (repos: string[], promptFile: string) => {
    const b = ompBin()
    if (!b) throw new Error('Oh My Pi (omp) was not found. Set its path in Settings → Agent.')
    return openReadonly({ bin: b, repos, overlayFile: overlayPath(d.userData), promptFile, model: readState(d.userData).model ?? DEFAULT_MODEL, allow: readAllow(d.userData), deny, onLog: (l) => console.info('OMP', l) })
  }
  const open = async (project: Project, brief = false) => {
    if (!d.fake) return start(project.repos, brief ? writePromptFile(d.userData, 'brief-prompt.md', BRIEF_SYSTEM_PROMPT) : writePromptFile(d.userData))
    // fake mode never starts the real omp
    const frames = process.env.YOGURT_AGENT_FAKE_FRAMES
    if (!frames) throw new Error('Fake mode needs YOGURT_AGENT_FAKE_FRAMES')
    return fakeSession(frames, project.repos)
  }
  const agent = createAgent({ open, emit: send, save: (id, cards) => writeCards(d.userData, id, cards) })
  let active: { id: string; startedAt: number } | null = null
  let cancelReplay: (() => void) | undefined

  /** the meeting's folder and its parsed context; only recording and Prepare save a new pin, never opening a note */
  const meetingProject = (meetingId: string, save: boolean): { project: Project; folder: FolderRef } | { error: string; folder: FolderRef } | { choose: FolderRef[] } => {
    const r = resolveAgentFolder({ pinned: d.store.agentFolder(meetingId), meetingFolderIds: d.store.foldersOf(meetingId).map((f) => f.id), contextFolders: d.store.contextFolders() })
    if ('choose' in r) return r
    const folder = { id: r.folder.id, name: r.folder.name }
    if (r.pin && save) { d.store.setAgentFolder(meetingId, folder.id); d.changed() }
    const parsed = parseProject(folder.name, r.folder.context, homedir())
    return 'error' in parsed ? { error: parsed.error, folder } : { project: parsed.project, folder }
  }

  const begin = () => {
    if (!active) return
    const a = active
    void agent.stop(a.id)
    cancelReplay?.()
    cancelReplay = undefined
    const r = meetingProject(a.id, true)
    if ('choose' in r) { send({ t: 'status', meetingId: a.id, status: 'error', message: 'Choose a folder for this meeting' }); return }
    if ('error' in r) { send({ t: 'status', meetingId: a.id, status: 'error', message: r.error }); return }
    agent.start(a.id, r.project, a.startedAt, readCards(d.userData, a.id), readBrief(d.userData, a.id))
    const replay = process.env.YOGURT_AGENT_REPLAY
    if (replay) cancelReplay = scheduleReplay(readReplay(replay), Number(process.env.YOGURT_AGENT_REPLAY_SPEED ?? 1), (l) => agent.final({ ...l, meetingId: a.id }))
  }

  const ours = (e: IpcMainInvokeEvent) => e.sender === d.win()?.webContents
  let models: Promise<string[]> | null = null // one omp start at a time
  const listModels = async () => {
    const s = await start([homedir()], writePromptFile(d.userData))
    try {
      const r = await s.request({ type: 'get_available_models' }, 120_000)
      // only provider and id: other fields (headers) can hold credentials
      return ((r.data as { models?: { provider: string; id: string }[] } | undefined)?.models ?? []).map((m) => `${m.provider}/${m.id}`)
    } finally { await s.close() }
  }

  ipcMain.handle('agent:status', (e) => {
    if (!ours(e)) return null
    return { fake: d.fake, omp: d.fake ? null : ompBin(), model: readState(d.userData).model, oldProjects: oldProjectFiles(d.userData) }
  })
  ipcMain.handle('agent:models', async (e) => {
    if (!ours(e)) return null
    if (d.fake) return ['fake/model']
    models ??= listModels().catch(() => []).finally(() => { models = null })
    return models
  })
  ipcMain.handle('agent:model:set', (e, model: unknown) => {
    if (!ours(e) || !(model === null || (typeof model === 'string' && model.length <= 200 && MODEL.test(model)))) return false
    writeState(d.userData, { ...readState(d.userData), model })
    return true
  })
  ipcMain.handle('agent:omp:set', (e, path: unknown) => {
    // the renderer picks which binary runs: only an absolute, executable file named omp
    if (!ours(e) || typeof path !== 'string' || !isAbsolute(path) || basename(path) !== 'omp') return false
    if (!runnable(path)) return false
    writeState(d.userData, { ...readState(d.userData), ompPath: path })
    bin = undefined
    return true
  })
  let tools: Promise<ToolList> | null = null // one omp start at a time
  const listTools = async (): Promise<ToolList> => {
    const b = ompBin()
    if (!b) throw new Error('Oh My Pi (omp) was not found. Set its path in Settings → Agent.')
    // omp shows MCP tools as bash commands unless tools.commands is off, and joins servers slower than 250 ms later;
    // 10 s lets slow servers in while one that hangs only goes missing. This process never gets a prompt, so no tool can run in it.
    const overlay = join(agentDir(d.userData), 'omp-list.yml')
    writeFileSync(overlay, 'tools:\n  commands: false\nasync:\n  enabled: false\nmcp:\n  enableProjectConfig: false\n  startupTimeoutMs: 10000\n')
    const s = await openOmp({ bin: b, cwd: homedir(), readyTimeoutMs: 35_000, onLog: (l) => console.info('OMP', l), args: ompArgs({ repos: [homedir()], overlay, promptFile: writePromptFile(d.userData) }) })
    let offered: string[]
    try {
      const dump = ((await s.request({ type: 'get_state' })).data as { dumpTools?: { name: string }[] } | undefined)?.dumpTools ?? []
      offered = dump.map((t) => t.name).filter((n) => n.startsWith('mcp__'))
    } finally { await s.close() }
    const allow = readAllow(d.userData)
    return { tools: [...new Set([...allow, ...offered])].sort().map((name) => ({ name, allowed: allow.includes(name) })) }
  }
  ipcMain.handle('agent:mcp:list', (e) => {
    if (!ours(e)) return null
    if (d.fake) return { tools: [] }
    tools ??= listTools().catch((err) => ({ error: err instanceof Error ? err.message : String(err) })).finally(() => { tools = null })
    return tools
  })
  ipcMain.handle('agent:mcp:set', (e, names: unknown) => {
    if (!ours(e) || !Array.isArray(names) || names.length > 500 || !names.every((n) => typeof n === 'string' && /^mcp__[A-Za-z0-9_.-]+$/.test(n))) return false
    writeAllow(d.userData, names)
    return true
  })
  ipcMain.handle('agent:template', (e) => (ours(e) ? PROJECT_TEMPLATE : null))
  ipcMain.handle('agent:folder-context', (e, folderId: unknown) => (ours(e) && isId(folderId) ? d.store.folderContext(folderId) : null))
  ipcMain.handle('agent:folder-context:save', (e, folderId: unknown, markdown: unknown) => {
    if (!ours(e) || !isId(folderId) || typeof markdown !== 'string' || markdown.length > 50_000) return null
    const folder = d.store.folder(folderId)
    if (!folder) return null
    if (!markdown.trim()) { d.store.setFolderContext(folderId, null); return { ok: true } }
    const parsed = parseProject(folder.name, markdown, homedir())
    if ('error' in parsed) return { error: parsed.error }
    d.store.setFolderContext(folderId, markdown)
    return { ok: true }
  })
  ipcMain.handle('agent:meeting-folder', (e, meetingId: unknown) => {
    if (!ours(e) || !isId(meetingId) || !d.store.meeting(meetingId)) return null
    const r = meetingProject(meetingId, false)
    if ('choose' in r) return { folder: null, folders: r.choose, error: null }
    return { folder: r.folder, folders: d.store.contextFolders().map(({ id, name }) => ({ id, name })), error: 'error' in r ? r.error : null }
  })
  ipcMain.handle('agent:meeting-folder:set', (e, meetingId: unknown, folderId: unknown) => {
    if (!ours(e) || !isId(meetingId) || !isId(folderId) || !d.store.meeting(meetingId)) return false
    if (!d.store.contextFolders().some((f) => f.id === folderId)) return false
    d.store.setAgentFolder(meetingId, folderId)
    d.changed()
    if (active?.id === meetingId) begin()
    return true
  })
  ipcMain.handle('agent:cards', (e, meetingId: unknown) => {
    if (!ours(e) || !isId(meetingId)) return null
    const live = agent.cards(meetingId)
    return live.length ? live : readCards(d.userData, meetingId)
  })
  ipcMain.handle('agent:rate', (e, meetingId: unknown, cardId: unknown, rating: unknown, reason: unknown) => {
    if (!ours(e) || !isId(meetingId) || !isId(cardId) || (rating !== 'useful' && rating !== 'wrong')) return false
    if (!(reason === null || (typeof reason === 'string' && reason.length <= 300))) return false
    const why = reason?.trim() || null
    if (agent.rate(meetingId, cardId, rating, why)) return true
    // a meeting from an earlier run: no live state, so rate the saved file
    const cards = readCards(d.userData, meetingId)
    const card = cards.find((c) => c.id === cardId)
    if (!card) return false
    card.rating = rating
    if (why) card.reason = why
    else delete card.reason
    writeCards(d.userData, meetingId, cards)
    console.info('AGENT', `rate ${cardId} ${rating}`)
    send({ t: 'card', card })
    return true
  })

  const preparing = new Set<string>() // one prepare at a time per meeting
  ipcMain.handle('agent:brief:read', (e, meetingId: unknown) => (ours(e) && isId(meetingId) ? readBrief(d.userData, meetingId) : null))
  ipcMain.handle('agent:brief:save', (e, meetingId: unknown, markdown: unknown) => {
    if (!ours(e) || !isId(meetingId) || typeof markdown !== 'string' || markdown.length > BRIEF_MAX) return false
    writeBrief(d.userData, meetingId, markdown)
    agent.setBrief(meetingId, markdown)
    return true
  })
  ipcMain.handle('agent:brief:prepare', async (e, meetingId: unknown, agenda: unknown) => {
    if (!ours(e) || !isId(meetingId) || typeof agenda !== 'string' || !agenda.trim() || agenda.length > 5_000) return false
    if (preparing.has(meetingId)) return false
    preparing.add(meetingId)
    send({ t: 'brief', meetingId, status: 'preparing' })
    const t0 = Date.now()
    try {
      const r = meetingProject(meetingId, true)
      if ('choose' in r) throw new Error('Choose a folder for this meeting')
      if ('error' in r) throw new Error(r.error)
      const session = await open(r.project, true)
      let markdown: string
      try { markdown = await prepareBrief({ session, agenda, project: r.project }) } finally { await session.close().catch(() => {}) }
      writeBrief(d.userData, meetingId, markdown)
      agent.setBrief(meetingId, markdown)
      console.info('AGENT', `brief ${Date.now() - t0} ms`)
      send({ t: 'brief', meetingId, status: 'ready', markdown })
    } catch (err) {
      send({ t: 'brief', meetingId, status: 'error', message: err instanceof Error ? err.message : String(err) })
    } finally { preparing.delete(meetingId) }
    return true
  })

  return {
    started(m: { id: string; startedAt: number }) { active = m; begin() },
    segment(seg: Omit<Segment, 'id'>) {
      if (process.env.YOGURT_AGENT_REPLAY || seg.meetingId !== active?.id || seg.hidden) return
      agent.final({ meetingId: seg.meetingId, startMs: seg.startMs, endMs: seg.endMs, speaker: seg.speaker, track: seg.track, text: seg.text })
    },
    stopped(id: string) {
      if (active?.id !== id) return
      cancelReplay?.()
      cancelReplay = undefined
      void agent.stop(id)
      active = null
    },
  }
}
