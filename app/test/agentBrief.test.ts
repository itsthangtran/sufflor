import { realpathSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import type { Project } from '../src/shared/agent'
import { BRIEF_MAX, prepareBrief, verifyCitations } from '../src/main/agent/brief'
import type { Frame } from '../src/main/agent/omp'
import type { AgentSession } from '../src/main/agent/runner'
import { AgentBriefView } from '../src/renderer/src/agent/AgentBrief'

const fx = join(__dirname, 'fixtures/agent')
const repo = realpathSync.native(join(fx, 'repo-revenue'))
const other = realpathSync.native(join(fx, 'repo-inventory'))
const project: Project = { name: 'Demo', markdown: '# Demo', repos: [repo] }

it('rewrites valid citations to <repo>/<relative>:<line>', () => {
  expect(verifyCitations(`a ${repo}/reports/Slicer.ts:6 b reports/Slicer.ts:2-3`, [repo]))
    .toBe('a repo-revenue/reports/Slicer.ts:6 b repo-revenue/reports/Slicer.ts:2-3')
})
it('keeps an already verified citation valid', () => {
  expect(verifyCitations('repo-revenue/reports/Slicer.ts:6', [repo])).toBe('repo-revenue/reports/Slicer.ts:6')
})
it('marks missing files, outside-repo files and lines past the end as unverified', () => {
  const md = verifyCitations(`${repo}/nope.ts:1 ${other}/package.json:1 ${repo}/reports/Slicer.ts:9 /System/Library/CoreServices/SystemVersion.plist:1`, [repo])
  expect(md).toBe('(unverified) (unverified) (unverified) (unverified)')
})

const session = (frames: Frame[]): AgentSession => ({ async *prompt() { yield* frames }, abort() {}, close: async () => {} })
const answer = (text: string, status = 'completed'): Frame[] => [
  { type: 'message_end', message: { role: 'assistant', content: [{ type: 'text', text }] } },
  { type: 'prompt_result', id: 'x', status },
]

it('verifies the last assistant message and caps it', async () => {
  const md = await prepareBrief({ session: session(answer(`## T\n- x ${repo}/reports/Slicer.ts:6\n${'y'.repeat(BRIEF_MAX)}`)), agenda: 'a', project })
  expect(md).toContain('repo-revenue/reports/Slicer.ts:6')
  expect(md.length).toBe(BRIEF_MAX)
})
it('throws on a failed turn or empty text', async () => {
  await expect(prepareBrief({ session: session(answer('x', 'failed')), agenda: 'a', project })).rejects.toThrow('failed')
  await expect(prepareBrief({ session: session(answer('  ')), agenda: 'a', project })).rejects.toThrow('no text')
})

it('renders the brief panel with its status and the editable brief', () => {
  const html = renderToStaticMarkup(createElement(AgentBriefView, { agenda: 'A', brief: '## T', status: { status: 'ready' }, onAgenda() {}, onBrief() {}, onPrepare() {}, onSave() {} }))
  for (const id of ['agent-brief"', 'agent-brief-agenda', 'agent-brief-prepare', 'agent-brief-status', 'agent-brief-text', 'agent-brief-save']) expect(html).toContain('data-testid="' + id)
  expect(html).toContain('Brief ready')
  expect(renderToStaticMarkup(createElement(AgentBriefView, { agenda: 'A', brief: null, status: { status: 'preparing' }, onAgenda() {}, onBrief() {}, onPrepare() {}, onSave() {} }))).toMatch(/<button[^>]*disabled[^>]*data-testid="agent-brief-prepare"|<button[^>]*data-testid="agent-brief-prepare"[^>]*disabled/)
})
