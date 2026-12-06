// pnpm dev: electron-vite's dev server and Electron, after the checks that otherwise end in an unclear crash.
// - Electron's own download is there: a skipped postinstall leaves only "Error: Electron uninstall".
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

if (process.platform !== 'darwin') {
  console.error('Sufflor development is macOS-only.')
  process.exit(1)
}

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const resolve = createRequire(join(app, 'package.json')).resolve
const electronDir = dirname(resolve('electron/package.json'))
const run = (cmd, args) => spawnSync(cmd, args, { cwd: app, stdio: 'inherit' }).status ?? 1

if (!existsSync(join(electronDir, 'path.txt'))) {
  console.log("Electron's download is missing: fetching it")
  if (run(process.execPath, [join(electronDir, 'install.js')]) !== 0) process.exit(1)
}

const args = process.argv.slice(2)
const electronVite = join(dirname(resolve('electron-vite/package.json')), 'bin', 'electron-vite.js')
process.exit(run(process.execPath, [electronVite, 'dev', ...(args.length ? ['--', ...args] : [])]))
