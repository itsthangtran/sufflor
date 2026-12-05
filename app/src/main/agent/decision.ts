import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { basename, isAbsolute, join, relative } from 'node:path'
import type { Source } from '../../shared/agent'

export type Draft = { update: string | null; topic: string; question: string | null; quote: string | null; say: string; sources: Source[]; grounded: boolean }

/** the repo that contains path, comparing real paths; null when the file is missing or outside every repo */
export function insideRepos(path: string, repos: string[]): string | null {
  let real: string
  try { real = realpathSync.native(path) } catch { return null }
  for (const repo of repos) {
    let r: string
    try { r = realpathSync.native(repo) } catch { continue }
    if (real === r || real.startsWith(r + '/')) return repo
  }
  return null
}

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export type Intent = { update: string | null; topic: string; quote: string | null; say: string }

/** the main agent's INTENT line, written before it calls the task tool; null when the text has none or it is unreadable */
export function parseIntent(reply: string): Intent | null {
  const m = /^INTENT\s+(\{.*\})\s*$/m.exec(reply)
  if (!m) return null
  let d: Record<string, unknown>
  try { d = JSON.parse(m[1]) } catch { return null }
  const topic = text(d.topic, 80)
  const say = text(d.say, 300)
  if (!topic || !say) return null
  return { update: typeof d.update === 'string' ? d.update : null, topic, quote: text(d.quote, 300) || null, say }
}

/** up to 3 lines either side of `line`, each cut to 200 characters; undefined for big or missing files or a line past the end */
export function readSnippet(file: string, line: number): { start: number; lines: string[] } | undefined {
  try {
    if (statSync(file).size > 1_000_000) return undefined
    const all = readFileSync(file, 'utf8').split('\n')
    if (line > all.length) return undefined
    const start = Math.max(1, line - 3)
    return { start, lines: all.slice(start - 1, Math.min(all.length, line + 3)).map((l) => l.slice(0, 200)) }
  } catch { return undefined }
}

/** the main agent's final answer: the last json block, or the last bare {"action"…} object */
export function parseDecision(reply: string, repos: string[]): { action: 'none'; error?: string } | { action: 'card'; draft: Draft } {
  const fenced = [...reply.matchAll(/```json\s*\n([\s\S]*?)```/g)].pop()?.[1]
  const bare = [...reply.matchAll(/\{\s*"action"/g)].pop()
  const raw = fenced ?? (bare ? reply.slice(bare.index) : null)
  if (raw == null) return { action: 'none', error: 'no decision' }
  let d: Record<string, unknown>
  try { d = JSON.parse(raw) } catch { return { action: 'none', error: 'unreadable decision' } }
  if (d?.action !== 'card') return { action: 'none' }
  const topic = text(d.topic, 80)
  const say = text(d.say, 300)
  if (!topic || !say) return { action: 'none', error: 'incomplete card' }
  const sources: Source[] = []
  for (const s of Array.isArray(d.sources) ? d.sources : []) {
    if (sources.length >= 6) break
    if (typeof s?.path !== 'string' || !Number.isInteger(s.line) || s.line < 1) continue
    const p = s.path.replace(/:\d+(-\d+)?$/, '')
    const resolved = isAbsolute(p) ? p : repos.map((r) => join(r, p)).find((c) => existsSync(c))
    const repo = resolved ? insideRepos(resolved, repos) : null
    if (!resolved || !repo) continue
    // resolved has passed insideRepos, so only files inside the repos are read
    sources.push({ path: basename(repo) + '/' + relative(realpathSync.native(repo), realpathSync.native(resolved)), line: s.line, snippet: readSnippet(resolved, s.line) })
  }
  return {
    action: 'card',
    draft: {
      update: typeof d.update === 'string' ? d.update : null,
      topic,
      question: typeof d.question === 'string' ? d.question.slice(0, 300) : null,
      quote: text(d.quote, 300) || null,
      say,
      sources,
      grounded: d.grounded === true && sources.length > 0,
    },
  }
}
