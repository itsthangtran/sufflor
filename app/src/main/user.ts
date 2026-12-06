import { execFileSync } from 'node:child_process'
import { userInfo } from 'node:os'

let cached: string | undefined
/** The full name of the person using this Mac, or the login name if it isn't available. */
export function macFullName(): string {
  if (cached) return cached
  try { cached = execFileSync('id', ['-F'], { encoding: 'utf8', timeout: 2000, stdio: ['ignore', 'pipe', 'ignore'] }).trim() } catch { cached = '' }
  return (cached ||= userInfo().username)
}
