// Check the host before invoking sh, which is not available on every unsupported host.
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

if (process.platform !== 'darwin') {
  console.error('Sufflor builds are macOS-only.')
  process.exit(1)
}

const here = dirname(fileURLToPath(import.meta.url))
const result = spawnSync('sh', [join(here, 'native.sh')], { stdio: 'inherit' })
if (result.error) console.error(`Could not start the native build: ${result.error.message}`)
process.exit(result.status ?? 1)
