import { ipcMain } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { helperFile } from '../../shared/platform'
import type { Store } from '../store'
import { createMcp, type McpApp } from './server'
import { serveMcp, type McpSocket } from './socket'

/** yogurt-mcp, the program an AI app starts: it passes messages between that app and Sufflor */
export function mcpHelperPath(): string {
  const file = helperFile('mcp')
  const candidates = [
    process.resourcesPath && join(process.resourcesPath, 'bin', file),
    join(__dirname, '../../resources/bin', file),
  ].filter((x): x is string => !!x)
  return candidates.find((c) => existsSync(c)) ?? candidates.at(-1)!
}

/**
 * MCP for AI apps on this Mac, behind Settings (off until turned on). The socket is always there, so an app that
 * connects while it's off is told where to turn it on instead of failing without a word.
 */
export async function hookMcp(d: {
  /** The profile folder holds the Unix socket the Swift helper opens. */
  store: Store; profile: string; enabled: () => boolean; setEnabled: (on: boolean) => void; me: () => string; version: string
  /** "Let AI apps make changes": off unless the person turned it on */
  changesEnabled: () => boolean; setChangesEnabled: (on: boolean) => void
  /** the app's own actions, for the tools that ask or change something */
  app: McpApp
  audio: (id: string) => Promise<Array<{ track: 'me' | 'them'; path: string }>>
  /** Settings is told when apps come and go */
  send: (clients: string[]) => void
}) {
  const mcp = createMcp({ store: d.store, enabled: d.enabled, changesEnabled: d.changesEnabled, me: d.me, version: d.version, audio: d.audio, app: d.app })
  let server: McpSocket | undefined
  try {
    server = await serveMcp(join(d.profile, 'mcp.sock'), mcp, d.send)
  } catch (e) { console.error('mcp: could not open its socket', e) }
  const status = () => ({ enabled: d.enabled(), changes: d.changesEnabled(), clients: server?.clients() ?? [], command: mcpHelperPath() })
  ipcMain.handle('mcp:status', status)
  ipcMain.handle('mcp:set', (_e, on: unknown) => { d.setEnabled(on === true); return status() })
  ipcMain.handle('mcp:set-changes', (_e, on: unknown) => { d.setChangesEnabled(on === true); return status() })
  return { close: () => server?.close() }
}
