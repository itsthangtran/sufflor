import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { readReplay, type ReplayLine, scheduleReplay } from '../src/main/agent/replay'

const fixture = join(__dirname, 'fixtures/agent/replay-revenue.json')
const line = (endMs: number, text: string): ReplayLine => ({ startMs: 0, endMs, speaker: null, track: 'them', text })

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

it('feeds lines in order at endMs / speed', async () => {
  const fed: string[] = []
  scheduleReplay([line(4000, 'a'), line(2000, 'b')], 2, (l) => fed.push(l.text))
  await vi.advanceTimersByTimeAsync(999)
  expect(fed).toEqual([])
  await vi.advanceTimersByTimeAsync(1)
  expect(fed).toEqual(['b'])
  await vi.advanceTimersByTimeAsync(1000)
  expect(fed).toEqual(['b', 'a'])
})

it('stops feeding once cancelled', async () => {
  const fed: string[] = []
  const cancel = scheduleReplay([line(1000, 'a'), line(3000, 'b')], 1, (l) => fed.push(l.text))
  await vi.advanceTimersByTimeAsync(1000)
  cancel()
  await vi.advanceTimersByTimeAsync(5000)
  expect(fed).toEqual(['a'])
})

it('reads the fixture as six lines', () => {
  expect(readReplay(fixture)).toHaveLength(6)
})
