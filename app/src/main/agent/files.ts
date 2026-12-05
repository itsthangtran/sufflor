import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Card } from '../../shared/agent'
import { SYSTEM_PROMPT } from './prompt'

export const projectName = (x: unknown): x is string => typeof x === 'string' && /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,59}$/.test(x)

const projectsDir = (userData: string) => join(userData, 'projects')

export function listProjects(userData: string): string[] {
  try { return readdirSync(projectsDir(userData)).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3)).sort() } catch { return [] }
}

export function readProject(userData: string, name: string): string | null {
  try { return readFileSync(join(projectsDir(userData), name + '.md'), 'utf8') } catch { return null }
}

export function writeProject(userData: string, name: string, markdown: string): void {
  mkdirSync(projectsDir(userData), { recursive: true })
  writeFileSync(join(projectsDir(userData), name + '.md'), markdown)
}

export type AgentState = { project: string | null; model: string | null; ompPath: string | null }

export function readState(userData: string): AgentState {
  const str = (v: unknown) => (typeof v === 'string' ? v : null)
  try {
    const s = JSON.parse(readFileSync(join(userData, 'agent.json'), 'utf8'))
    return { project: str(s?.project), model: str(s?.model), ompPath: str(s?.ompPath) }
  } catch { return { project: null, model: null, ompPath: null } }
}

export function writeState(userData: string, s: AgentState): void {
  mkdirSync(userData, { recursive: true })
  writeFileSync(join(userData, 'agent.json'), JSON.stringify(s), { mode: 0o600 })
}

export function agentDir(userData: string): string {
  const d = join(userData, 'agent')
  mkdirSync(d, { recursive: true })
  return d
}

/** Sufflor owns this file; openReadonly rewrites it at every start */
export const overlayPath = (userData: string) => join(agentDir(userData), 'omp-readonly.yml')
export const allowPath = (userData: string) => join(agentDir(userData), 'mcp-allow.txt')

export function ensureAllow(userData: string): string {
  const p = allowPath(userData)
  try { writeFileSync(p, '# Read-only MCP tools the meeting agent may call, one name per line, e.g. mcp__github_get_file_contents\n', { flag: 'wx' }) } catch { /* exists */ }
  return p
}

export function readAllow(userData: string): string[] {
  let text: string
  try { text = readFileSync(allowPath(userData), 'utf8') } catch { return [] }
  return text.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#') && /^mcp__[A-Za-z0-9_.-]+$/.test(l))
}

export function writePromptFile(userData: string, name = 'prompt.md', text = SYSTEM_PROMPT): string {
  const p = join(agentDir(userData), name)
  writeFileSync(p, text)
  return p
}

const cardsPath = (userData: string, meetingId: string) => join(userData, 'meetings', meetingId, 'agent-cards.json')

export function readCards(userData: string, meetingId: string): Card[] {
  try {
    const c = JSON.parse(readFileSync(cardsPath(userData, meetingId), 'utf8'))
    return Array.isArray(c) ? c : []
  } catch { return [] }
}

export function writeCards(userData: string, meetingId: string, cards: Card[]): void {
  mkdirSync(join(userData, 'meetings', meetingId), { recursive: true })
  writeFileSync(cardsPath(userData, meetingId), JSON.stringify(cards))
}

const briefPath = (userData: string, meetingId: string) => join(userData, 'meetings', meetingId, 'agent-brief.md')

export function readBrief(userData: string, meetingId: string): string | null {
  try { return readFileSync(briefPath(userData, meetingId), 'utf8') } catch { return null }
}

export function writeBrief(userData: string, meetingId: string, markdown: string): void {
  mkdirSync(join(userData, 'meetings', meetingId), { recursive: true })
  writeFileSync(briefPath(userData, meetingId), markdown)
}
