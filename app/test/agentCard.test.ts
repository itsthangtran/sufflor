import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { AgentCard } from '../src/renderer/src/agent/AgentCard'
import { AgentLive } from '../src/renderer/src/agent/AgentLive'
import { AgentSession } from '../src/renderer/src/agent/AgentSession'
import type { Card } from '../src/shared/agent'

const base: Card = {
  id: 'c1', meetingId: 'm1', topic: 'Revenue slicer', question: 'Can the slicer filter by region?', say: 'It has no region filter.',
  sources: [{ path: 'repo-revenue/reports/Slicer.ts', line: 6 }], grounded: true, createdAt: 0, updatedAt: 0, latencyMs: 14000,
  heard: [{ meetingId: 'm1', startMs: 9000, endMs: 14000, speaker: 'Priya', track: 'them', text: 'What about the slicer? Can it filter by region?' }],
  quote: 'Can it filter by region?',
}
const render = (o: Partial<Card> = {}) => renderToStaticMarkup(createElement(AgentCard, { card: { ...base, ...o }, onRate: () => {}, onOpen: () => {} }))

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

it('shows the rating as pressed', () => {
  expect(render({ rating: 'useful' })).toMatch(/<button(?=[^>]*data-testid="agent-rate-useful")(?=[^>]*aria-pressed="true")[^>]*>/)
})

it('shows negative answer latency as zero and rounds positive latency to seconds', () => {
  expect(render({ latencyMs: -1500 })).toContain('answered in 0 s')
  expect(render({ latencyMs: 1500 })).toContain('answered in 2 s')
})

it('shows a checking card with its holding line and no rating', () => {
  const html = render({ stage: 'checking', say: 'Let me check the slicer code.', grounded: false })
  expect(html).toContain('data-stage="checking"')
  expect(html).toContain('Let me check the slicer code.')
  expect(html).not.toContain('agent-rate-useful')
  expect(html).not.toContain('agent-card-ungrounded')
})

it('shows the live turn and its scouts', () => {
  const html = renderToStaticMarkup(createElement(AgentLive, {
    turn: { id: 't', startedAt: 0, model: 'claude-sonnet-5-5', toolCount: 1, costUsd: 0.02, scouts: [{ id: 's', agent: 'scout', model: 'anthropic/claude-haiku-5-5', status: 'running', tool: 'Grep "slicer" in repo-revenue', toolCount: 2, costUsd: 0.001, durationMs: 2100 }] },
    now: 6200,
    onOpen: () => {},
  }))
  expect(html).toContain('claude-sonnet-5-5')
  expect(html).toContain('6 s')
  expect(html).toContain('Grep &quot;slicer&quot; in repo-revenue')
  expect(html).toContain('data-session="s"')
})

it('shows nothing when no turn runs', () => {
  expect(renderToStaticMarkup(createElement(AgentLive, { turn: null, now: 0, onOpen: () => {} }))).toBe('')
})

it('shows the turn rows under an answered card', () => {
  const html = render({ updatedAt: 9000, run: { id: 'm1:1', startedAt: 0, model: 'claude-sonnet-5-5', toolCount: 1, costUsd: 0.02, scouts: [{ id: 'RevenueSlicerScout', agent: 'scout', model: 'anthropic/claude-haiku-5-5', status: 'completed', tool: null, toolCount: 3, costUsd: 0.004, durationMs: 9000 }] } })
  expect(html).toContain('data-session="main"')
  expect(html).toContain('data-session="RevenueSlicerScout"')
  expect(html).toContain('● Main · claude-sonnet-5-5 · 1 tools · $0.020 · 9 s')
})

it('shows a whole scout session', () => {
  const html = renderToStaticMarkup(createElement(AgentSession, {
    title: 'RevenueSlicerScout',
    onClose: () => {},
    session: { id: 'RevenueSlicerScout', messages: [
      { role: 'user', blocks: [{ type: 'text', text: 'Find the slicer.' }] },
      { role: 'assistant', blocks: [{ type: 'thinking', text: 'Probably in reports.' }, { type: 'call', name: 'grep', args: '{"pattern":"slicer"}' }] },
      { role: 'toolResult', tool: 'grep', blocks: [{ type: 'text', text: 'reports/Slicer.ts' }] },
      { role: 'assistant', blocks: [{ type: 'text', text: 'It filters by date only.' }] },
    ] },
  }))
  expect(html).toContain('Task')
  expect(html).toContain('Probably in reports.')
  expect(html).toContain('data-testid="agent-session-call"')
  expect(html).toContain('<details')
  expect(html).toContain('grep result')
  expect(html).toContain('It filters by date only.')
})

it('waits for the first message of a session', () => {
  expect(renderToStaticMarkup(createElement(AgentSession, { title: 'Main agent', session: undefined, onClose: () => {} }))).toContain('Waiting for the first message…')
})

it('shows a partial answer without a rating', () => {
  const html = render({ stage: 'partial', say: 'It retries with backoff; let me check how many times.' })
  expect(html).toContain('data-stage="partial"')
  expect(html).toContain('Partial answer, still checking')
  expect(html).not.toContain('agent-rate-useful')
})
