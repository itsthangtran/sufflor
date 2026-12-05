import { realpathSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { AgentEvent, Card, Line, Project } from '../src/shared/agent'
import type { Frame } from '../src/main/agent/omp'
import { type AgentSession, createAgent } from '../src/main/agent/runner'

const repo = realpathSync.native(join(__dirname, 'fixtures/agent/repo-revenue'))
const project: Project = { name: 'Demo', markdown: '# Demo', repos: [repo] }
const M = 'm1'
const line = (text: string, endMs = 1000): Line => ({ meetingId: M, startMs: endMs - 500, endMs, speaker: 'Ann', track: 'them', text })
const decision = (o: Record<string, unknown> = {}) => '```json\n' + JSON.stringify({ action: 'card', update: null, topic: 'Slicer', question: null, say: 'It has no region filter.', sources: [{ path: 'reports/Slicer.ts', line: 6 }], grounded: true, ...o }) + '\n```'
const reply = (text: string, status = 'completed', error?: { message: string }): Frame[] => [
  { type: 'message_end', message: { role: 'assistant', content: [{ type: 'text', text }] } },
  { type: 'prompt_result', id: 'x', status, ...(error ? { error } : {}) },
]
const intent = (o: Record<string, unknown> = {}): Frame => ({ type: 'message_end', message: { role: 'assistant', content: [{ type: 'text', text: 'INTENT ' + JSON.stringify({ update: null, topic: 'Slicer', quote: 'filter by region', say: 'Let me check.', ...o }) }, { type: 'toolCall' }] } })

/** a session whose prompts answer from a queue; a Promise entry waits for the test to resolve it */
function fake() {
  const prompts: string[] = []
  const answers: (Frame[] | Promise<Frame[]> | Error)[] = []
  const s = {
    async *prompt(message: string) {
      prompts.push(message)
      const a = answers.shift() ?? reply('```json\n{"action":"none"}\n```')
      if (a instanceof Error) throw a
      yield* await a
    },
    abort: vi.fn(() => {}),
    close: vi.fn(async () => {}),
  } satisfies AgentSession
  return { s, prompts, answers }
}
// the app's TS lib predates Promise.withResolvers
const deferred = <T>() => { let resolve!: (v: T) => void; const promise = new Promise<T>((r) => { resolve = r }); return { promise, resolve } }

let events: AgentEvent[]
let clock: number
beforeEach(() => { vi.useFakeTimers(); events = []; clock = 0 })
afterEach(() => { vi.useRealTimers() })

const setup = (open?: () => Promise<AgentSession>) => {
  const f = fake()
  const opened = { n: 0 }
  const saved: Card[][] = []
  let ids = 0
  const agent = createAgent({
    open: async () => { opened.n++; return open ? open() : f.s },
    emit: (e) => events.push(e),
    save: (_, cards) => saved.push(cards),
    now: () => clock,
    windowMs: 5000,
    newId: () => `c${++ids}`,
  })
  agent.start(M, project, 0)
  return { agent, f, opened, saved }
}
const statuses = () => events.flatMap((e) => (e.t === 'status' ? [e.status] : []))
const cards = () => events.flatMap((e) => (e.t === 'card' ? [e.card] : []))
const batch = async (agent: ReturnType<typeof createAgent>, ...texts: string[]) => {
  for (const t of texts) agent.final(line(t))
  await vi.advanceTimersByTimeAsync(5000)
}

it('batches lines into one prompt with the project context', async () => {
  const { agent, f } = setup()
  agent.final(line('one'))
  await vi.advanceTimersByTimeAsync(300)
  agent.final(line('two'))
  await vi.advanceTimersByTimeAsync(300)
  agent.final(line('three'))
  await vi.advanceTimersByTimeAsync(4400)
  expect(f.prompts).toHaveLength(1)
  expect(f.prompts[0]).toContain('## Project context')
  expect(f.prompts[0].split('## New lines')[1]).toMatch(/one[\s\S]*two[\s\S]*three/)
})

it('opens once and sends the context once', async () => {
  const { agent, f, opened } = setup()
  await batch(agent, 'a')
  await batch(agent, 'b')
  expect(opened.n).toBe(1)
  expect(f.prompts[1]).not.toContain('## Project context')
})

it('creates a card with a resolved source', async () => {
  const { agent, f } = setup()
  f.answers.push(reply(decision()))
  await batch(agent, 'does the slicer filter by region?')
  expect(cards()).toHaveLength(1)
  expect(cards()[0]).toMatchObject({ id: 'c1', grounded: true, sources: [{ path: 'repo-revenue/reports/Slicer.ts', line: 6 }] })
})

it('keeps the heard lines and a verbatim quote', async () => {
  const { agent, f } = setup()
  f.answers.push(reply(decision({ quote: 'filter by region' })))
  await batch(agent, 'a', 'b', 'c', 'd', 'can we filter by region?')
  expect(cards()[0].heard!.map((l) => l.text)).toEqual(['b', 'c', 'd', 'can we filter by region?'])
  expect(cards()[0].quote).toBe('filter by region')
})

it('drops a quote nobody said', async () => {
  const { agent, f } = setup()
  f.answers.push(reply(decision({ quote: 'invented words' })))
  await batch(agent, 'can we filter by region?')
  expect(cards()[0].quote).toBeNull()
})

it('updates a card by id', async () => {
  const { agent, f } = setup()
  f.answers.push(reply(decision()), reply(decision({ update: 'c1', say: 'Region is filtered in the API.' })))
  await batch(agent, 'a')
  await batch(agent, 'b')
  expect(agent.cards(M)).toHaveLength(1)
  expect(agent.cards(M)[0].say).toBe('Region is filtered in the API.')
})

it('stays silent on none', async () => {
  const { agent } = setup()
  await batch(agent, 'hello')
  expect(cards()).toEqual([])
  expect(statuses()).toEqual(['idle', 'thinking', 'idle'])
})

it('keeps a tool-call-only message from erasing the decision', async () => {
  const { agent, f } = setup()
  f.answers.push([...reply(decision()).slice(0, 1), { type: 'message_end', message: { role: 'assistant', content: [{ type: 'toolCall' }] } }, reply('')[1]])
  await batch(agent, 'a')
  expect(cards()).toHaveLength(1)
})

it('runs one turn at a time', async () => {
  const { agent, f } = setup()
  const d = deferred<Frame[]>()
  f.answers.push(d.promise)
  await batch(agent, 'first')
  agent.final(line('second'))
  await vi.advanceTimersByTimeAsync(10_000)
  expect(f.prompts).toHaveLength(1)
  d.resolve(reply('```json\n{"action":"none"}\n```'))
  await vi.advanceTimersByTimeAsync(5000)
  expect(f.prompts).toHaveLength(2)
  expect(f.prompts[1]).toContain('second')
  expect(f.prompts[1]).not.toContain('first')
})

it('drops a late result after stop', async () => {
  const { agent, f, saved } = setup()
  const d = deferred<Frame[]>()
  f.answers.push(d.promise)
  await batch(agent, 'a')
  await agent.stop(M)
  d.resolve(reply(decision()))
  await vi.advanceTimersByTimeAsync(5000)
  expect(cards()).toEqual([])
  expect(statuses().at(-1)).toBe('stopped')
  expect(f.s.abort).toHaveBeenCalled()
  expect(f.s.close).toHaveBeenCalled()
  expect(saved).toEqual([[]])
})

it('ignores lines after stop', async () => {
  const { agent, f } = setup()
  await agent.stop(M)
  await batch(agent, 'late')
  expect(f.prompts).toEqual([])
})

it('reports a failed turn without going idle', async () => {
  const { agent, f } = setup()
  f.answers.push(reply('', 'error', { message: 'quota' }))
  await batch(agent, 'a')
  const last = events.at(-1)
  expect(last).toMatchObject({ t: 'status', status: 'error' })
  expect(last?.t === 'status' && last.message).toContain('quota')
})

it('reports the running turn and clears it after', async () => {
  const { agent } = setup()
  await batch(agent, 'a')
  const turns = events.flatMap((e) => (e.t === 'activity' && e.meetingId === M ? [e.turn] : []))
  expect(turns[0]).not.toBeNull()
  expect(turns.at(-1)).toBeNull()
})

it('keeps a rating through stop', async () => {
  const { agent, f, saved } = setup()
  f.answers.push(reply(decision()))
  await batch(agent, 'a')
  agent.rate(M, 'c1', 'wrong', 'old code')
  await agent.stop(M)
  expect(saved.at(-1)![0]).toMatchObject({ rating: 'wrong', reason: 'old code' })
})

it('rates nothing for an unknown card', () => {
  const { agent } = setup()
  expect(agent.rate(M, 'nope', 'useful', null)).toBeNull()
})

it('drops the rating when a later turn rewrites the card', async () => {
  const { agent, f } = setup()
  f.answers.push(reply(decision()), reply(decision({ update: 'c1', say: 'Region is filtered in the API.' })))
  await batch(agent, 'a')
  agent.rate(M, 'c1', 'wrong', 'old code')
  await batch(agent, 'b')
  expect(agent.cards(M)[0]).not.toHaveProperty('rating')
  expect(agent.cards(M)[0]).not.toHaveProperty('reason')
})

it('retries opening after a failure', async () => {
  const f = fake()
  let fail = true
  const { agent, opened } = setup(async () => { if (fail) { fail = false; throw new Error('no omp') } return f.s })
  await batch(agent, 'a')
  expect(statuses()).toContain('error')
  await batch(agent, 'b')
  expect(opened.n).toBe(2)
  expect(f.prompts).toHaveLength(1)
})

it('reopens with the project context after the session crashes', async () => {
  const { agent, f, opened } = setup()
  f.answers.push(new Error('omp exited'))
  await batch(agent, 'a')
  expect(statuses().at(-1)).toBe('error')
  expect(f.s.close).toHaveBeenCalled()
  await batch(agent, 'b')
  expect(opened.n).toBe(2)
  expect(f.prompts[1]).toContain('## Project context')
})

it('measures latency from the end of the newest line', async () => {
  const f = fake()
  const agent = createAgent({ open: async () => f.s, emit: (e) => events.push(e), save: () => {}, now: () => clock, newId: () => 'c' })
  agent.start(M, project, 1000)
  f.answers.push(reply(decision()))
  agent.final(line('a', 4000))
  clock = 9000
  const log = vi.spyOn(console, 'info').mockImplementation(() => {})
  await vi.advanceTimersByTimeAsync(5000)
  expect(cards()[0].latencyMs).toBe(4000)
  expect(log).toHaveBeenCalledWith('AGENT', 'card c latency 4000 ms at 4000')
  log.mockRestore()
})

it('stops an unknown meeting quietly', async () => {
  const agent = createAgent({ open: async () => fake().s, emit: (e) => events.push(e), save: () => {} })
  await agent.stop('unknown')
  expect(events).toEqual([])
})

it('treats a prompt the agent did not run as no card', async () => {
  const { agent, f } = setup()
  f.answers.push([])
  await batch(agent, 'a')
  expect(statuses()).toEqual(['idle', 'thinking', 'idle'])
})

it('closes a session that finishes opening after stop', async () => {
  const f = fake()
  const d = deferred<AgentSession>()
  const { agent } = setup(() => d.promise)
  await batch(agent, 'a')
  await agent.stop(M)
  d.resolve(f.s)
  await vi.advanceTimersByTimeAsync(0)
  expect(f.s.close).toHaveBeenCalled()
  expect(f.prompts).toEqual([])
  expect(statuses().at(-1)).toBe('stopped')
})

it('restarting a meeting mid-turn drops the old turn and starts fresh', async () => {
  const { agent, f, opened } = setup()
  const d = deferred<Frame[]>()
  f.answers.push(d.promise)
  await batch(agent, 'old')
  agent.start(M, project, 0)
  d.resolve(reply(decision()))
  await vi.advanceTimersByTimeAsync(0)
  expect(cards()).toEqual([])
  expect(f.s.close).toHaveBeenCalled()
  f.answers.push(reply(decision()))
  await batch(agent, 'new')
  expect(opened.n).toBe(2)
  expect(cards()).toHaveLength(1)
  expect(f.prompts.at(-1)).toContain('## Project context')
})

it('starts a turn right after a question', async () => {
  const { agent, f } = setup()
  agent.final(line('can it filter by region?'))
  await vi.advanceTimersByTimeAsync(10)
  expect(f.prompts).toHaveLength(1)
})

it('waits for a pause before a turn', async () => {
  const { agent, f } = setup()
  agent.final(line('a'))
  await vi.advanceTimersByTimeAsync(1500)
  agent.final(line('b'))
  await vi.advanceTimersByTimeAsync(1500)
  expect(f.prompts).toHaveLength(0)
  await vi.advanceTimersByTimeAsync(600)
  expect(f.prompts).toHaveLength(1)
  expect(f.prompts[0]).toMatch(/Ann: a[\s\S]*Ann: b/)
})

it('starts a turn within the window while lines keep coming', async () => {
  const { agent, f } = setup()
  for (let i = 0; i < 5; i++) { agent.final(line('x' + i)); await vi.advanceTimersByTimeAsync(1000) }
  expect(f.prompts).toHaveLength(1)
})

it('shows a checking card from the INTENT line, then answers it', async () => {
  const { agent, f } = setup()
  f.answers.push([intent(), ...reply(decision({ quote: 'filter by region' }))])
  await batch(agent, 'can we filter by region?')
  expect(cards()).toHaveLength(2)
  expect(cards()[0]).toMatchObject({ id: 'c1', stage: 'checking', say: 'Let me check.', quote: 'filter by region' })
  expect(cards()[1]).toMatchObject({ id: 'c1', say: 'It has no region filter.' })
  expect(cards()[1]).not.toHaveProperty('stage')
  expect(agent.cards(M)).toHaveLength(1)
})

it('marks a checking card unanswered when the turn gives no answer', async () => {
  const { agent, f } = setup()
  f.answers.push([intent(), ...reply('```json\n{"action":"none"}\n```')])
  await batch(agent, 'a')
  expect(cards().at(-1)).toMatchObject({ id: 'c1', stage: 'unanswered' })
})

it('logs how long the checking card took', async () => {
  const f = fake()
  const agent = createAgent({ open: async () => f.s, emit: (e) => events.push(e), save: () => {}, now: () => clock, newId: () => 'c' })
  agent.start(M, project, 1000)
  f.answers.push([intent(), ...reply(decision())])
  agent.final(line('a', 4000))
  clock = 7000
  const log = vi.spyOn(console, 'info').mockImplementation(() => {})
  await vi.advanceTimersByTimeAsync(5000)
  expect(log).toHaveBeenCalledWith('AGENT', 'intent c latency 2000 ms at 4000')
  log.mockRestore()
})

it('keeps the earlier answer when a follow-up check finds nothing', async () => {
  const { agent, f } = setup()
  f.answers.push(reply(decision()), [intent({ update: 'c1' }), ...reply('```json\n{"action":"none"}\n```')])
  await batch(agent, 'a')
  await batch(agent, 'b')
  expect(agent.cards(M)).toHaveLength(1)
  expect(agent.cards(M)[0]).toMatchObject({ id: 'c1', say: 'It has no region filter.' })
  expect(agent.cards(M)[0]).not.toHaveProperty('stage')
})

it('answers the card the decision names when the INTENT line named another', async () => {
  const { agent, f } = setup()
  f.answers.push(reply(decision()), [intent(), ...reply(decision({ update: 'c1', say: 'Still no region filter.' }))])
  await batch(agent, 'a')
  await batch(agent, 'b')
  expect(agent.cards(M)).toMatchObject([{ id: 'c1', say: 'Still no region filter.' }, { id: 'c2', stage: 'unanswered' }])
})

it('saves the turn and its sessions on the card', async () => {
  const { agent, f } = setup()
  f.answers.push(reply(decision()))
  await batch(agent, 'a')
  const card = agent.cards(M)[0]
  const id = card.run!.id
  expect(id).toMatch(/^[\w-]{36}$/)
  expect(card.sessions).toEqual([{ id: 'main', messages: [{ role: 'assistant', blocks: [{ type: 'text', text: decision() }] }] }])
  expect(events.some((e) => e.t === 'session' && e.turnId === id && e.session.id === 'main')).toBe(true)
})

it('logs the context size after a turn', async () => {
  const f = fake()
  const s = { ...f.s, request: vi.fn(async () => ({ type: 'response', data: { contextUsage: { tokens: 31000, contextWindow: 200000 } } })) }
  const agent = createAgent({ open: async () => s, emit: (e) => events.push(e), save: () => {}, now: () => clock })
  agent.start(M, project, 0)
  const log = vi.spyOn(console, 'info').mockImplementation(() => {})
  agent.final(line('a'))
  await vi.advanceTimersByTimeAsync(5000)
  expect(s.request).toHaveBeenCalledWith({ type: 'get_state' }, 5000)
  expect(log).toHaveBeenCalledWith('AGENT', 'context 31000 of 200000')
  log.mockRestore()
})

const answerLine = (o: Record<string, unknown> = {}): Frame => ({ type: 'message_end', message: { role: 'assistant', content: [{ type: 'text', text: 'ANSWER ' + JSON.stringify({ update: null, topic: 'Slicer', quote: null, say: 'Date only so far; let me check region.', ...o }) }, { type: 'toolCall' }] } })

it('shows a partial answer in the checking card, then completes it', async () => {
  const { agent, f } = setup()
  f.answers.push([intent(), answerLine(), ...reply(decision())])
  await batch(agent, 'can we filter by region?')
  expect(cards().map((c) => [c.id, c.stage ?? 'answered', c.say])).toEqual([
    ['c1', 'checking', 'Let me check.'],
    ['c1', 'partial', 'Date only so far; let me check region.'],
    ['c1', 'answered', 'It has no region filter.'],
  ])
})

it('keeps a partial answer as the answer when the turn ends without a final one', async () => {
  const { agent, f } = setup()
  f.answers.push([answerLine(), ...reply('```json\n{"action":"none"}\n```')])
  await batch(agent, 'a')
  expect(agent.cards(M)).toMatchObject([{ id: 'c1', say: 'Date only so far; let me check region.', grounded: false, sources: [] }])
  expect(agent.cards(M)[0].stage).toBeUndefined()
})

it('sends the brief with the first prompt and a changed brief once with the next', async () => {
  const { agent, f } = setup()
  agent.setBrief(M, 'FIRST BRIEF')
  await batch(agent, 'one')
  expect(f.prompts[0]).toContain('## Meeting brief')
  expect(f.prompts[0]).toContain('FIRST BRIEF')
  await batch(agent, 'two')
  expect(f.prompts[1]).not.toContain('## Meeting brief')
  agent.setBrief(M, 'NEW BRIEF')
  await batch(agent, 'three')
  expect(f.prompts[2]).toContain('NEW BRIEF')
  await batch(agent, 'four')
  expect(f.prompts[3]).not.toContain('## Meeting brief')
})

it('moves to a fresh session past the context limit, carrying card answers and recent lines', async () => {
  const fs = [fake(), fake()]
  const usage = (i: number, tokens: number) => ({ ...fs[i].s, request: vi.fn(async () => ({ type: 'response', data: { contextUsage: { tokens, contextWindow: 1_000_000 } } })) })
  const sessions = [usage(0, 90_000), usage(1, 5_000)]
  let opened = 0
  const agent = createAgent({ open: async () => sessions[opened++], emit: (e) => events.push(e), save: () => {}, now: () => clock, newId: () => 'c1', rotateAtTokens: 80_000 })
  agent.start(M, project, 0)
  fs[0].answers.push(reply(decision()))
  await batch(agent, 'can we filter by region?')
  expect(opened).toBe(2)
  await batch(agent, 'and the cache?')
  expect(fs[0].prompts).toHaveLength(1)
  expect(fs[0].s.close).toHaveBeenCalled()
  const next = fs[1].prompts[0]
  expect(next).toContain('## Project context')
  expect(next).toContain('answered: It has no region filter.')
  expect(next).toMatch(/## Earlier lines[\s\S]*can we filter by region\?[\s\S]*## New lines[\s\S]*and the cache\?/)
})

it('keeps the session below the context limit', async () => {
  const f = fake()
  let opened = 0
  const s = { ...f.s, request: vi.fn(async () => ({ type: 'response', data: { contextUsage: { tokens: 79_000, contextWindow: 1_000_000 } } })) }
  const agent = createAgent({ open: async () => { opened++; return s }, emit: (e) => events.push(e), save: () => {}, rotateAtTokens: 80_000 })
  agent.start(M, project, 0)
  await batch(agent, 'a')
  await batch(agent, 'b')
  expect(opened).toBe(1)
  expect(f.prompts[1]).not.toContain('## Project context')
})
