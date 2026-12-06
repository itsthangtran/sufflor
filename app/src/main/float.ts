type Floating = { setAlwaysOnTop(on: boolean, level: 'floating'): void; setVisibleOnAllWorkspaces(on: boolean, o: { visibleOnFullScreen: boolean; skipTransformProcessType: boolean }): void }

/**
 * Keeps a small window (the widget, the "Take notes?" card) above other apps, full-screen calls included.
 * skipTransformProcessType: otherwise Electron turns the whole app into a menu-bar-only one and the Dock icon goes.
 */
export function floatOverFullScreen(w: Floating): void {
  w.setAlwaysOnTop(true, 'floating')
  w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
}
