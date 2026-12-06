import { app, Menu, nativeImage, powerMonitor, systemPreferences, Tray, type MenuItemConstructorOptions } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { activeMeeting, onMeetingChange } from './meeting'
import { formatTrayTime, nextTrayEvent, trayItems, trayLook, type TrayItem } from './trayMenu'
import { daysAgo } from '../shared/dates'
import { onLanguage } from '../shared/i18n'
import { onRecordingEvent, recordingPaused } from './capture'
import { matchesEvent, type CalEvent } from './calendar'
import { quitByUser } from './quitByUser'

function systemTrayTime(start: number, dated: boolean): string {
  let hour12: boolean | undefined
  if (systemPreferences.getUserDefault('AppleICUForce24HourTime', 'boolean')) hour12 = false
  else if (systemPreferences.getUserDefault('AppleICUForce12HourTime', 'boolean')) hour12 = true
  return formatTrayTime(start, dated, app.getSystemLocale() || undefined, hour12)
}

function iconPath(name: string): string {
  const candidates = [
    process.resourcesPath && join(process.resourcesPath, `${name}.png`),
    join(__dirname, `../../resources/${name}.png`),
  ].filter((x): x is string => !!x)
  return candidates.find((c) => existsSync(c)) ?? candidates.at(-1)!
}

/**
 * Sufflor stays in the menu bar with its window closed, so it still notices calls.
 * The menu says what is recording. Tests run without it on screen (show: false) and read the menu through items().
 */
export function createTray(d: { show: boolean; visible?: boolean; showNextMeeting?: boolean; showRecordingPill?(): boolean; open(): void; newNote(): void; stop(id: string): void
  pause(id: string, paused: boolean): void; ask(): void; settings(): void; openNote(id: string): void
  events(): Promise<CalEvent[]>; event(event: CalEvent, join: boolean): void | Promise<void>
  recent(): { id: string; title: string; startedAt: number }[]; elapsed(): number; now?: () => number
}) {
  let iconName = ''
  let showNextMeeting = d.showNextMeeting !== false
  let lastTitle: string | undefined, lastTooltip: string | undefined
  let clock: NodeJS.Timeout | undefined
  let boundary: NodeJS.Timeout | undefined
  let tray: Tray | undefined
  let items: TrayItem[] = []
  let events: CalEvent[] = []
  let fallingBehindId: string | undefined
  const now = d.now ?? Date.now
  const recordEvent = async (eventId: string, join: boolean) => {
    const candidates = (await d.events()).filter(e => matchesEvent(e, eventId))
    const at = now(), event = nextTrayEvent(candidates, at)
    if (!event || !showNextMeeting || activeMeeting() || (join && !event.url?.trim())) return
    if (event.start <= at || daysAgo(event.start, at) === 0) return d.event(event, join)
  }
  const act = (id: TrayItem['id'], eventId?: string) => {
    const m = activeMeeting()
    if (id === 'open') d.open()
    else if (id === 'new' && !m) d.newNote()
    else if (id === 'ask') d.ask()
    else if (id === 'settings') d.settings()
    else if (id.startsWith('note:')) d.openNote(id.slice(5))
    else if ((id === 'record' || id === 'join') && eventId && !m && showNextMeeting) {
      void recordEvent(eventId, id === 'join').catch(error => console.error('Menu bar event action failed', error))
    }
    else if (id === 'pause' && m) d.pause(m.id, !recordingPaused(m.id))
    else if (id === 'stop' && m) d.stop(m.id)
    else if (id === 'quit') quitByUser()
  }
  const look = (m: ReturnType<typeof activeMeeting>, next?: CalEvent, at = now()) =>
    trayLook(m ? { paused: recordingPaused(m.id) } : null, m ? d.elapsed() : 0, next, at, systemTrayTime)
  const image = (name: string) => {
    const icon = nativeImage.createFromPath(iconPath(name))
    icon.setTemplateImage(true)
    return icon
  }
  const updateLook = () => {
    clearTimeout(boundary)
    if (!tray) return
    const m = activeMeeting(), at = now()
    const next = !m && showNextMeeting ? nextTrayEvent(events, at) : undefined
    if (next) {
      // Count down on the meeting's minute boundary, even for off-minute starts.
      const untilStart = next.start - at
      let untilChange = next.end - at
      if (untilStart > 3_600_000) untilChange = untilStart - 3_600_000
      else if (untilStart > 0) untilChange = untilStart % 60_000 || 60_000
      if (untilChange < 60_000 - at % 60_000) boundary = setTimeout(updateLook, untilChange).unref()
    }
    const l = look(m, next, at)
    if (l.icon !== iconName) { tray.setImage(image(l.icon)); iconName = l.icon }
    if (l.title !== lastTitle) { tray.setTitle(l.title, { fontType: 'monospacedDigit' }); lastTitle = l.title }
    if (l.tooltip !== lastTooltip) { tray.setToolTip(l.tooltip); lastTooltip = l.tooltip }
  }
  const template = (list: TrayItem[]): MenuItemConstructorOptions[] => list.map(i => i.id === 'sep' ? { type: 'separator' }
    : { label: i.label, enabled: i.enabled, accelerator: i.accelerator, ...(i.submenu ? { submenu: template(i.submenu) } : { click: () => act(i.id, i.eventId) }) })
  const refresh = () => {
    const m = activeMeeting()
    const paused = !!m && recordingPaused(m.id)
    if (tray && m && !paused) clock ??= setInterval(updateLook, 1000).unref()
    else { clearInterval(clock); clock = undefined }
    const at = now()
    if (m?.id !== fallingBehindId) fallingBehindId = undefined
    const fallingBehind = !!m && fallingBehindId === m.id && d.showRecordingPill?.() === false
    items = trayItems(m ? { id: m.id, title: m.title, paused, fallingBehind } : null, showNextMeeting ? nextTrayEvent(events, at) : undefined, d.recent(), at, systemTrayTime)
    if (!tray) return
    tray.setContextMenu(Menu.buildFromTemplate(template(items)))
    updateLook()
  }
  const setVisible = (on: boolean) => {
    if (!on || !d.show) {
      clearTimeout(boundary)
      tray?.destroy()
      tray = undefined
      lastTitle = lastTooltip = undefined
    } else if (!tray) {
      iconName = look(activeMeeting()).icon
      tray = new Tray(image(iconName))
      tray.on('mouse-down', refresh)
    }
    refresh()
  }
  let calendarRevision = 0
  const refreshCalendar = async () => {
    const revision = ++calendarRevision
    try {
      const result = await d.events()
      if (revision === calendarRevision) { events = result; refresh() }
    } catch (error) {
      if (revision === calendarRevision) { events = []; refresh() }
      console.warn('Menu bar calendar unavailable', error)
    }
  }
  setVisible(d.visible !== false)
  let calendar: NodeJS.Timeout
  const tick = () => {
    clearTimeout(calendar)
    calendar = setTimeout(tick, 60_000 - now() % 60_000).unref()
    updateLook()
    void refreshCalendar()
  }
  tick()
  powerMonitor.on('resume', tick)
  app.on('will-quit', () => {
    clearInterval(clock); clearTimeout(calendar); clearTimeout(boundary); powerMonitor.off('resume', tick)
  })
  onMeetingChange(refresh)
  onLanguage(refresh)
  onRecordingEvent((e) => {
    if (e.t === 'paused') refresh()
    if (e.t === 'warn' && e.code === 'falling-behind' && !fallingBehindId) {
      fallingBehindId = activeMeeting()?.id
      if (fallingBehindId && d.showRecordingPill?.() === false) refresh()
    }
  })
  return {
    setVisible, setShowNextMeeting: (on: boolean) => { showNextMeeting = on; refresh() },
    refresh, refreshCalendar, items: () => { refresh(); return items.map((i) => i.label) },
    click: (id: TrayItem['id']) => act(id, items.find(i => i.id === id)?.eventId),
  }
}
