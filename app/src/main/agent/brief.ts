import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { basename, isAbsolute, join, relative } from 'node:path'
import type { Project } from '../../shared/agent'
import { insideRepos } from './decision'
import type { Frame } from './omp'
import type { AgentSession } from './runner'

/** fake mode recognises a prepare prompt by this marker */
export const PREPARE_MARKER = 'PREPARE_BRIEF'
export const BRIEF_MAX = 20_000
/** the brief session's system prompt; the live meeting prompt would ask it for INTENT lines and a JSON decision */
export const BRIEF_SYSTEM_PROMPT = "You are Sufflor's meeting brief writer. You never edit files or run commands. Follow the instructions in each message and reply with Markdown only."

export const PREPARE_PROMPT = [
  PREPARE_MARKER,
  "You are preparing a brief before a meeting. The message gives the agenda, the project context and the repositories. This is not time-critical: be thorough, and never edit files or run commands.",
  'Research every agenda topic in the repositories with grep, find and read. Use the task tool with agent "scout" to look into topics in parallel.',
  'Reply with Markdown only, no preamble. For each topic write a "## <topic>" heading, then:',
  '- 2 to 6 bullet facts, each ending with an absolute path:line that you read, such as /repo/src/file.ts:42.',
  '- Likely questions people may ask, each with a one or two sentence answer in natural spoken English, in the first person.',
  '- An "Unknown:" line for what the code does not show.',
  'Cite only path:line you read. Never invent a path or a line.',
].join('\n')

// a path with an extension, then :line or :line-line
const CITE = /(?<![\w./-])(\/?[\w.@+-]+(?:\/[\w.@+-]+)*\.[A-Za-z0-9]+):(\d+)(?:-(\d+))?/g

const lineCount = (file: string) => {
  const t = readFileSync(file, 'utf8')
  return t.split('\n').length - (t.endsWith('\n') ? 1 : 0)
}

/** each path:line citation resolved inside the repos and within the file becomes <repo>/<relative>:<line>; any other becomes (unverified) */
export function verifyCitations(md: string, repos: string[]): string {
  return md.replace(CITE, (_all, path: string, a: string, b?: string) => {
    const bases = repos.map((r) => [basename(r), r] as const)
    const tried = isAbsolute(path) ? [path] : [
      ...repos.map((r) => join(r, path)),
      // a path already in <repo basename>/<relative> form, as written by an earlier verification
      ...bases.filter(([n]) => path.startsWith(n + '/')).map(([n, r]) => join(r, path.slice(n.length + 1))),
    ]
    const file = tried.find((c) => existsSync(c))
    const repo = file ? insideRepos(file, repos) : null
    if (!file || !repo) return '(unverified)'
    try {
      const last = Number(b ?? a)
      if (Number(a) < 1 || last < Number(a) || last > lineCount(file)) return '(unverified)'
      return `${basename(repo)}/${relative(realpathSync.native(repo), realpathSync.native(file))}:${a}${b ? '-' + b : ''}`
    } catch { return '(unverified)' }
  })
}

/** one read-only turn that researches the agenda; throws when the turn does not complete with text */
export async function prepareBrief(p: { session: AgentSession; agenda: string; project: Project }): Promise<string> {
  const message = [PREPARE_PROMPT, '## Agenda', p.agenda, '## Project context', p.project.markdown, 'Repositories: ' + p.project.repos.join(', ')].join('\n\n')
  let text = ''
  let result: Frame | undefined
  for await (const f of p.session.prompt(message)) {
    const m = f.message as { role?: string; content?: { type?: string; text?: string }[] } | undefined
    if (f.type === 'message_end' && m?.role === 'assistant') {
      const t = (m.content ?? []).filter((b) => b.type === 'text').map((b) => b.text ?? '').join('')
      if (t.trim()) text = t
    }
    if (f.type === 'prompt_result') result = f
  }
  if (result?.status !== 'completed') {
    const msg = (result?.error as { message?: string } | undefined)?.message
    throw new Error('The brief turn ' + String(result?.status ?? 'did not run') + (msg ? ': ' + msg : ''))
  }
  if (!text.trim()) throw new Error('The brief turn returned no text')
  return verifyCitations(text.trim(), p.project.repos).slice(0, BRIEF_MAX)
}
