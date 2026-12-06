import { dirname } from 'node:path'

/** Launch Services retains the installed app's identity and Info.plist environment after a permission restart. */
export function relaunchOptions(packaged: boolean, executable: string) {
  if (!packaged) return undefined
  return { execPath: '/usr/bin/open', args: ['-n', '-a', dirname(dirname(dirname(executable)))] }
}
