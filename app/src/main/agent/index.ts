import { homedir } from 'node:os'
import { basename, isAbsolute } from 'node:path'
import { type BrowserWindow, type IpcMainInvokeEvent, ipcMain, shell } from 'electron'
import { type AgentEvent, DEFAULT_MODEL, type Project } from '../../shared/agent'
import { isId } from '../ipcArgs'
import type { Segment } from '../store'
import { BRIEF_MAX, BRIEF_SYSTEM_PROMPT, prepareBrief } from './brief'
import { fakeSession } from './fakeSession'
import { ensureAllow, listProjects, overlayPath, projectName, readAllow, readBrief, readCards, readProject, readState, writeBrief, writeCards, writePromptFile, writeProject, writeState } from './files'
import { findOmp, openReadonly, runnable } from './omp'
import { parseProject, PROJECT_TEMPLATE } from './project'
import { readReplay, scheduleReplay } from './replay'
import { createAgent } from './runner'

const MODEL = /^[\w.-]+\/[\w.:@-]+$/

export function startMeetingAgent(d: { win: () => BrowserWindow | null | undefined; userData: string; fake: boolean }) {
  const send = (e: AgentEvent) => d.win()?.webContents.send('agent:event', e)
  // the login-shell lookup is slow and synchronous: once, until the path changes
  let bin: string | null | undefined
  const ompBin = () => (bin === undefined ? (bin = findOmp(readState(d.userData).ompPath, homedir())) : bin)
  const deny: string[] = [] // grows when omp offers unknown tools; kept for the app's lifetime
  const start = (repos: string[], promptFile: string) => {
    const b = ompBin()
    if (!b) throw new Error('Oh My Pi (omp) was not found. Set its path in the Agent tab.')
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

  const begin = () => {
    if (!active) return
    const a = active
    void agent.stop(a.id)
    cancelReplay?.()
    cancelReplay = undefined
    const state = readState(d.userData)
    if (!state.project) { send({ t: 'status', meetingId: a.id, status: 'error', message: 'Choose a project for this meeting' }); return }
    const parsed = parseProject(state.project, readProject(d.userData, state.project) ?? '', homedir())
    if ('error' in parsed) { send({ t: 'status', meetingId: a.id, status: 'error', message: parsed.error }); return }
    agent.start(a.id, parsed.project, a.startedAt, readCards(d.userData, a.id), readBrief(d.userData, a.id))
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
    const s = readState(d.userData)
    return { fake: d.fake, omp: d.fake ? null : ompBin(), project: s.project, projects: listProjects(d.userData), model: s.model }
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
    begin()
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
  ipcMain.handle('agent:mcp:open', async (e) => ours(e) && (await shell.openPath(ensureAllow(d.userData))) === '')
  ipcMain.handle('agent:template', (e) => (ours(e) ? PROJECT_TEMPLATE : null))
  ipcMain.handle('agent:project:read', (e, name: unknown) => (ours(e) && projectName(name) ? readProject(d.userData, name) : null))
  ipcMain.handle('agent:project:save', (e, name: unknown, markdown: unknown) => {
    if (!ours(e) || !projectName(name) || typeof markdown !== 'string' || markdown.length > 50_000) return null
    const parsed = parseProject(name, markdown, homedir())
    if ('error' in parsed) return { error: parsed.error }
    writeProject(d.userData, name, markdown)
    return { ok: true }
  })
  ipcMain.handle('agent:project:select', (e, name: unknown) => {
    if (!ours(e) || !projectName(name) || !listProjects(d.userData).includes(name)) return false
    writeState(d.userData, { ...readState(d.userData), project: name })
    begin()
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
      const state = readState(d.userData)
      if (!state.project) throw new Error('Choose a project for this meeting')
      const parsed = parseProject(state.project, readProject(d.userData, state.project) ?? '', homedir())
      if ('error' in parsed) throw new Error(parsed.error)
      const session = await open(parsed.project, true)
      let markdown: string
      try { markdown = await prepareBrief({ session, agenda, project: parsed.project }) } finally { await session.close().catch(() => {}) }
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
