import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import type { Session, TurnActivity } from '../src/shared/agent'
import type { Frame } from '../src/main/agent/omp'
import { foldSession, nextActivity, toMessage } from '../src/main/agent/trace'

const repos = ['<REPO_REVENUE>', '<REPO_INVENTORY>']
const frames: Frame[] = JSON.parse(readFileSync(join(__dirname, 'fixtures/agent/omp-frames.json'), 'utf8'))

it('builds the live turn from recorded frames', () => {
  let a: TurnActivity = { id: 't', startedAt: 0, model: null, toolCount: 0, costUsd: 0, scouts: [] }
  let sawTool = false
  for (const f of frames) {
    a = nextActivity(a, f, repos) ?? a
    if (a.scouts.some((s) => s.tool)) sawTool = true
  }
  expect(a.model).toBe('claude-sonnet-5-5')
  expect(a.toolCount).toBeGreaterThanOrEqual(1)
  expect(a.costUsd).toBeGreaterThan(0)
  expect(a.scouts).toHaveLength(1)
  expect(a.scouts[0]).toMatchObject({ agent: 'scout', status: 'completed', model: expect.stringContaining('haiku') })
  expect(a.scouts[0].toolCount).toBeGreaterThanOrEqual(1)
  expect(sawTool).toBe(true)
  expect(nextActivity(a, { type: 'message_update' }, repos)).toBeNull()
})

it('rebuilds the main and scout sessions from recorded frames', () => {
  let sessions: Session[] = []
  for (const f of frames) sessions = foldSession(sessions, f) ?? sessions
  const main = sessions.find((s) => s.id === 'main')!
  const scout = sessions.find((s) => s.id === 'RevenueSlicerScout')!
  expect(main.messages[0].role).toBe('user')
  expect(main.messages.at(-1)!.role).toBe('assistant')
  expect(main.messages.at(-1)!.blocks.some((b) => b.type === 'text' && b.text.includes('applySlicer'))).toBe(true)
  expect(scout.messages[0]).toMatchObject({ role: 'user', blocks: [{ type: 'text' }] })
  expect(scout.messages.some((m) => m.blocks.some((b) => b.type === 'call' && b.name === 'grep'))).toBe(true)
  expect(scout.messages.some((m) => m.blocks.some((b) => b.type === 'thinking'))).toBe(true)
  expect(scout.messages.some((m) => m.role === 'toolResult' && m.tool === 'grep')).toBe(true)
})

it('cuts a long tool result and ignores frames without a message', () => {
  const m = toMessage({ role: 'toolResult', toolName: 'read', content: [{ type: 'text', text: 'x'.repeat(9000) }] })!
  expect(m).toMatchObject({ role: 'toolResult', tool: 'read' })
  expect(m.blocks[0].type === 'text' && m.blocks[0].text.length).toBe(8002)
  expect(foldSession([], { type: 'message_update' })).toBeNull()
})
