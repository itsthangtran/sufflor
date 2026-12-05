import { realpathSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { parseDecision } from '../src/main/agent/decision'

const repos = ['repo-revenue', 'repo-inventory'].map((r) => realpathSync.native(join(__dirname, 'fixtures/agent', r)))
const card = (o: Record<string, unknown> = {}) => JSON.stringify({ action: 'card', update: null, topic: 'Slicer', question: null, explanation: 'It filters by date.', say: 'The slicer has no region filter.', sources: [{ path: 'reports/Slicer.ts', line: 6 }], grounded: true, ...o })

it('reads a fenced json card', () => {
  expect(parseDecision('Looked it up.\n```json\n' + card() + '\n```', repos)).toMatchObject({ action: 'card', draft: { topic: 'Slicer', grounded: true } })
})

it('reads bare JSON after prose', () => {
  expect(parseDecision('Here it is: ' + card(), repos)).toMatchObject({ action: 'card', draft: { topic: 'Slicer' } })
})

it('reads none', () => {
  expect(parseDecision('```json\n{"action":"none"}\n```', repos)).toEqual({ action: 'none' })
})

it('reports garbage as unreadable', () => {
  expect(parseDecision('{"action": oops', repos)).toEqual({ action: 'none', error: 'unreadable decision' })
})

it('reports a card without say as incomplete', () => {
  expect(parseDecision(card({ say: '' }), repos)).toEqual({ action: 'none', error: 'incomplete card' })
})

it('drops a source outside the repositories', () => {
  expect(parseDecision(card({ sources: [{ path: '/etc/hosts', line: 1 }, { path: 'reports/Slicer.ts', line: 6 }] }), repos)).toMatchObject({ draft: { sources: [{ path: 'repo-revenue/reports/Slicer.ts', line: 6 }] } })
})

it('resolves a relative source with a line selector against the repositories', () => {
  expect(parseDecision(card({ sources: [{ path: 'reports/Slicer.ts:6', line: 6 }] }), repos)).toMatchObject({ draft: { sources: [{ path: 'repo-revenue/reports/Slicer.ts', line: 6 }] } })
})

it('keeps an absolute source in the second repository', () => {
  expect(parseDecision(card({ sources: [{ path: join(repos[1], 'jobs/syncStock.ts'), line: 2 }] }), repos)).toMatchObject({ draft: { sources: [{ path: 'repo-inventory/jobs/syncStock.ts', line: 2 }] } })
})

it('marks a card without a valid source as not grounded', () => {
  expect(parseDecision(card({ sources: [{ path: 'nope.ts', line: 1 }] }), repos)).toMatchObject({ draft: { sources: [], grounded: false } })
})

it('cuts a long explanation to 700 characters', () => {
  const r = parseDecision(card({ explanation: 'x'.repeat(2000) }), repos)
  expect(r.action === 'card' && r.draft.explanation.length).toBe(700)
})
