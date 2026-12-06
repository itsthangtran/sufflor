/** Why this Sufflor is running, so a log says what opened it and an AI app's start can stay out of the way (#147) */
export type StartReason = 'login' | 'ai-app' | 'user'

/** what yogurt-mcp passes, next to --hidden, when an AI app starts Sufflor */
export const AI_APP_ARG = '--started-by=ai-app'

/** Explicit AI starts take precedence over native login and legacy background launches. */
export function startReason(o: { argv: string[]; env: Record<string, string | undefined>; openedAtLogin?: boolean }): StartReason {
  if (o.argv.includes(AI_APP_ARG) || o.env.YOGURT_STARTED_BY === 'ai-app') return 'ai-app'
  if (o.openedAtLogin || o.argv.includes('--hidden')) return 'login'
  return 'user'
}

/** the switches Sufflor was started with, for the log: names only, so no folder or file name lands there */
export function startArgs(argv: string[]): string {
  const flags = argv.slice(1).filter((a) => a.startsWith('--')).map((a) => (/[\\/:]/.test(a) ? a.split('=')[0] : a))
  return flags.length ? flags.join(' ') : 'none'
}
