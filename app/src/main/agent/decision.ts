import { existsSync, realpathSync } from 'node:fs'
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

/** the main agent's INTENT line (written before its first tool call) or ANSWER line (what it knows so far, before it checks more); null when the text has none or it is unreadable */
export function parseIntent(reply: string, tag: 'INTENT' | 'ANSWER' = 'INTENT'): Intent | null {
  const m = new RegExp(`^${tag}\\s+(\\{.*\\})\\s*$`, 'm').exec(reply)
  if (!m) return null
  let d: Record<string, unknown>
  try { d = JSON.parse(m[1]) } catch { return null }
  const topic = text(d.topic, 80)
  const say = text(d.say, 300)
  if (!topic || !say) return null
  return { update: typeof d.update === 'string' ? d.update : null, topic, quote: text(d.quote, 300) || null, say }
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
    // relative to a repo, or <repo folder>/<path> as saved cards and the brief write it
    const resolved = isAbsolute(p) ? p : [...repos.map((r) => join(r, p)), ...repos.filter((r) => p.startsWith(basename(r) + '/')).map((r) => join(r, p.slice(basename(r).length + 1)))].find((c) => existsSync(c))
    const repo = resolved ? insideRepos(resolved, repos) : null
    if (!resolved || !repo) continue
    sources.push({ path: basename(repo) + '/' + relative(realpathSync.native(repo), realpathSync.native(resolved)), line: s.line })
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
