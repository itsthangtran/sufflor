import type { BrowserWindow } from 'electron'

/** Closing keeps the renderer alive; only the completed save/quit path may destroy it. */
export function keepMainWindow(window: BrowserWindow, d: { background: boolean; canClose(): boolean; activate(): void }) {
  let ready = false, requested = false, foreground = false
  const show = (bringForward = false) => {
    if (d.background || window.isDestroyed()) return
    requested = true; foreground ||= bringForward
    if (!ready) return
    requested = false
    if (window.isMinimized()) window.restore()
    // macOS may refuse to switch apps (the pill is a non-activating panel, Safari stays active); the window then
    // landed behind Safari, out of sight. Floating it for the show puts it on top either way.
    const lift = foreground
    if (lift) window.setAlwaysOnTop(true)
    window.show()
    if (foreground) { window.moveTop(); d.activate() }
    window.focus()
    if (lift) window.setAlwaysOnTop(false)
    foreground = false
  }
  window.once('ready-to-show', () => {
    ready = true
    // The theme-matched startup fill is no longer needed; restore the existing native glass.
    window.setBackgroundColor('#00000000')
    if (requested) show()
  })
  window.on('close', (event) => {
    if (d.canClose()) return
    event.preventDefault()
    requested = false; foreground = false
    window.hide()
  })
  return show
}
