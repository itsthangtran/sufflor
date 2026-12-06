import type { BrowserWindowConstructorOptions } from 'electron'

/** Inset traffic lights over native glass. Match the theme until first paint. */
export function windowChrome(dark: boolean): BrowserWindowConstructorOptions {
  return { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 20 }, backgroundColor: dark ? '#1B1B1D' : '#FFFFFF', vibrancy: 'under-window', visualEffectState: 'active' }
}
