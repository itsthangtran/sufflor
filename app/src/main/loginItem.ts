import { app } from 'electron'

type MacStatus = 'not-registered' | 'enabled' | 'requires-approval' | 'not-found'

/**
 * At launch: put the login item back only when the person wants it and the Mac lost it (Sufflor moved or reinstalled).
 * Turned off in System Settings, or waiting for their approval there: theirs to decide, left alone.
 */
export function loginOnStart(wanted: boolean | undefined, status: MacStatus): 'register' | 'unregister' | 'none' {
  if (wanted === true && (status === 'not-registered' || status === 'not-found')) return 'register'
  if (wanted === false && status === 'enabled') return 'unregister'
  return 'none'
}

/** Only installed Sufflor touches login items: a dev run would register Electron itself. */
export function setLoginItem(on: boolean) {
  if (!app.isPackaged) return
  app.setLoginItemSettings({ openAtLogin: on })
}
/** What the computer says now; the saved choice off a real install */
export function loginItemOn(saved: boolean | undefined): boolean {
  if (!app.isPackaged) return !!saved
  return app.getLoginItemSettings().openAtLogin
}
export function syncLoginItem(saved: boolean | undefined) {
  if (!app.isPackaged) return
  const act = loginOnStart(saved, app.getLoginItemSettings().status)
  if (act !== 'none') setLoginItem(act === 'register')
}
/** Opened by the Mac at login: start in the menu bar, no window. */
export const openedAtLogin = (): boolean => app.isPackaged && app.getLoginItemSettings().wasOpenedAtLogin
