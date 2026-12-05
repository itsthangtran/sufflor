import { expect, it } from 'vitest'
import type { TraceStep } from '../src/shared/agent'
import { curve, layout } from '../src/renderer/src/agent/traceLayout'

const step = (id: string, parentId?: string): TraceStep => ({ id, at: 0, kind: 'tool', label: id, ...(parentId ? { parentId } : {}) })
const depths = (steps: TraceStep[]) => layout(steps).map((e) => [e.step.id, e.depth])

it('nests a subagent, tool and result chain', () => {
  expect(depths([step('sub'), step('tool', 'sub'), step('res', 'tool')])).toEqual([['sub', 0], ['tool', 1], ['res', 2]])
})

it('puts a parent before a child that arrived first', () => {
  expect(depths([step('child', 'parent'), step('parent')])).toEqual([['parent', 0], ['child', 1]])
})

it('treats a step with an unknown parent as a root', () => {
  expect(depths([step('a', 'gone')])).toEqual([['a', 0]])
})

it('draws a cubic curve through the midpoint', () => {
  expect(curve(0, 0, 100, 50)).toBe('M 0 0 C 50 0, 50 50, 100 50')
})
