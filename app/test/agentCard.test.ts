import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { AgentCard } from '../src/renderer/src/agent/AgentCard'
import { AgentLive } from '../src/renderer/src/agent/AgentLive'
import type { Card } from '../src/shared/agent'

const base: Card = {
  id: 'c1', meetingId: 'm1', topic: 'Revenue slicer', question: 'Can the slicer filter by region?', explanation: 'Date and product only.', say: 'It has no region filter.',
  sources: [{ path: 'repo-revenue/reports/Slicer.ts', line: 6, snippet: { start: 3, lines: ['', 'export type S = {}', '', 'export function applySlicer() {'] }, via: 'Read repo-revenue/reports/Slicer.ts' }],
  grounded: true, createdAt: 0, updatedAt: 0, latencyMs: 14000,
  trace: [{ id: 't', at: 0, kind: 'tool', label: 'Read repo-revenue/reports/Slicer.ts' }],
  heard: [{ meetingId: 'm1', startMs: 9000, endMs: 14000, speaker: 'Priya', track: 'them', text: 'What about the slicer? Can it filter by region?' }],
  quote: 'Can it filter by region?',
}
const render = (o: Partial<Card> = {}) => renderToStaticMarkup(createElement(AgentCard, { card: { ...base, ...o }, onTrace: () => {}, tracing: false, onRate: () => {} }))

it('highlights the verbatim quote in the heard line', () => {
  const html = render()
  expect(html).toContain('data-testid="agent-heard-quote"')
  expect(html).toMatch(/<mark[^>]*>Can it filter by region\?<\/mark>/)
})

it('falls back to the question without heard lines', () => {
  const html = render({ heard: undefined, quote: undefined })
  expect(html).toContain('Can the slicer filter by region?')
  expect(html).not.toContain('<mark')
})

it('lists the steps the agent ran', () => {
  const html = render()
  expect(html).toContain('data-testid="agent-card-steps"')
  expect(html).toContain('Read repo-revenue/reports/Slicer.ts')
})

it('shows the rating as pressed', () => {
  expect(render({ rating: 'useful' })).toMatch(/<button(?=[^>]*data-testid="agent-rate-useful")(?=[^>]*aria-pressed="true")[^>]*>/)
})

it('shows the live turn and its scouts', () => {
  const html = renderToStaticMarkup(createElement(AgentLive, {
    turn: { startedAt: 0, model: 'claude-sonnet-5-5', toolCount: 1, costUsd: 0.02, scouts: [{ id: 's', agent: 'scout', model: 'anthropic/claude-haiku-5-5', status: 'running', tool: 'Grep "slicer" in repo-revenue', toolCount: 2, costUsd: 0.001, durationMs: 2100 }] },
    now: 6200,
  }))
  expect(html).toContain('claude-sonnet-5-5')
  expect(html).toContain('6 s')
  expect(html).toContain('Grep &quot;slicer&quot; in repo-revenue')
  expect(html).toContain('data-testid="agent-live-scout"')
})

it('shows nothing when no turn runs', () => {
  expect(renderToStaticMarkup(createElement(AgentLive, { turn: null, now: 0 }))).toBe('')
})
