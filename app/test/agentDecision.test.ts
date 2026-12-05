import { realpathSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { parseDecision, parseIntent } from '../src/main/agent/decision'

const repos = ['repo-revenue', 'repo-inventory'].map((r) => realpathSync.native(join(__dirname, 'fixtures/agent', r)))
const card = (o: Record<string, unknown> = {}) => JSON.stringify({ action: 'card', update: null, topic: 'Slicer', question: null, say: 'The slicer has no region filter.', sources: [{ path: 'reports/Slicer.ts', line: 6 }], grounded: true, ...o })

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

it('cuts a long say to 300 characters', () => {
  const r = parseDecision(card({ say: 'x'.repeat(2000) }), repos)
  expect(r.action === 'card' && r.draft.say.length).toBe(300)
})

it('reads the quote, or null when empty', () => {
  const quote = (q: string) => { const r = parseDecision(card({ quote: q }), repos); return r.action === 'card' ? r.draft.quote : 'no card' }
  expect(quote('  Can it filter by region? ')).toBe('Can it filter by region?')
  expect(quote('')).toBeNull()
})

it('reads the INTENT line before a tool call', () => {
  expect(parseIntent('Checking.\nINTENT {"update":null,"topic":"Slicer","quote":"filter by region","say":"Let me check."}'))
    .toEqual({ update: null, topic: 'Slicer', quote: 'filter by region', say: 'Let me check.' })
})

it('reads no intent from a reply without the line', () => {
  expect(parseIntent('```json\n{"action":"none"}\n```')).toBeNull()
})

it('reads no intent without a holding sentence', () => {
  expect(parseIntent('INTENT {"topic":"Slicer","say":""}')).toBeNull()
})

it('reads an ANSWER line, not an INTENT line, when asked for one', () => {
  const reply = 'INTENT {"topic":"Sync","say":"Let me check."}\nANSWER {"update":"c1","topic":"Sync","quote":null,"say":"It retries with backoff; let me check how many times."}'
  expect(parseIntent(reply, 'ANSWER')).toEqual({ update: 'c1', topic: 'Sync', quote: null, say: 'It retries with backoff; let me check how many times.' })
  expect(parseIntent('INTENT {"topic":"Sync","say":"Let me check."}', 'ANSWER')).toBeNull()
})

it('resolves a source in the <repo folder>/<path> form the brief and saved cards use', () => {
  expect(parseDecision(card({ sources: [{ path: 'repo-revenue/reports/Slicer.ts:6', line: 6 }] }), repos)).toMatchObject({ draft: { sources: [{ path: 'repo-revenue/reports/Slicer.ts', line: 6 }], grounded: true } })
})
