import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import type { TraceStep, TurnActivity } from '../src/shared/agent'
import type { Frame } from '../src/main/agent/omp'
import { nextActivity, toSteps, withVia } from '../src/main/agent/trace'

const repos = ['<REPO_REVENUE>', '<REPO_INVENTORY>']

it('builds a linked trace from recorded omp frames', () => {
  const frames: Frame[] = JSON.parse(readFileSync(join(__dirname, 'fixtures/agent/omp-frames.json'), 'utf8'))
  const steps: TraceStep[] = frames.flatMap((f, i) => toSteps(f, i, repos))
  expect(steps.some((s) => s.kind === 'subagent' && s.label.startsWith('Scout: '))).toBe(true)
  expect(steps.some((s) => s.kind === 'tool' && s.id.includes(':'))).toBe(true)
  expect(steps.filter((s) => s.kind === 'run')).toHaveLength(1)
  // omp emits subagent_lifecycle 'started' before its parent task call's tool_execution_start, so parents are checked by id, not order
  const ids = new Set(steps.map((s) => s.id))
  for (const s of steps) if (s.parentId) expect(ids, `${s.id} -> ${s.parentId}`).toContain(s.parentId)
  // real subagent reads carry a :raw selector, which the label drops
  expect(steps.map((s) => s.label)).toContain('Read <REPO_REVENUE>/reports/Slicer.ts')
})

it('labels a read inside a repository by its basename', () => {
  expect(toSteps({ type: 'tool_execution_start', toolCallId: 't', toolName: 'read', args: { path: '<REPO_REVENUE>/reports/Slicer.ts' } }, 1, repos))
    .toEqual([{ id: 't', at: 1, kind: 'tool', label: 'Read <REPO_REVENUE>/reports/Slicer.ts' }])
})

it('marks a failed tool as an error', () => {
  expect(toSteps({ type: 'tool_execution_end', toolCallId: 't', toolName: 'bash', result: { content: [{ type: 'text', text: 'denied' }] }, isError: true }, 1, repos))
    .toEqual([{ id: 't:result', at: 1, kind: 'error', label: 'denied', parentId: 't' }])
})

it('ignores streaming updates', () => {
  expect(toSteps({ type: 'message_update' }, 1, repos)).toEqual([])
})

it('names the step that found a source', () => {
  expect(withVia([{ path: 'repo-revenue/reports/Slicer.ts', line: 6 }], [{ id: 't', at: 0, kind: 'tool', label: 'Read repo-revenue/reports/Slicer.ts' }])[0].via)
    .toBe('Read repo-revenue/reports/Slicer.ts')
})

it('builds the live turn from recorded frames', () => {
  const frames: Frame[] = JSON.parse(readFileSync(join(__dirname, 'fixtures/agent/omp-frames.json'), 'utf8'))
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
