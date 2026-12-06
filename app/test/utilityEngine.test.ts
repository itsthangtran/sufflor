import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EngineRequest } from '../src/shared/engine-protocol'
import { UtilityEngine, InsufficientMemoryError } from '../src/main/engine'

/** A stand-in utility process that answers only when told. */
class Proc extends EventEmitter {
  sent: EngineRequest[] = []
  killed = false
  postMessage(m: EngineRequest) { this.sent.push(m) }
  kill() { if (this.killed) return true; this.killed = true; queueMicrotask(() => this.emit('exit', 1)); return true }
  private id(type: EngineRequest['type']) {
    const request = this.sent.find((x) => x.type === type)
    if (!request) throw new Error(`No ${type} request`)
    return request.id
  }
  answer(type: EngineRequest['type'], data: unknown = null) { this.emit('message', { id: this.id(type), type: 'result', data }) }
  token(type: EngineRequest['type'], text: string) { this.emit('message', { id: this.id(type), type: 'token', text }) }
  fail(type: EngineRequest['type'], message: string, code?: 'OOM') { this.emit('message', { id: this.id(type), type: 'error', message, code }) }
}
const procs: Proc[] = []
vi.mock('electron', () => ({ utilityProcess: { fork: () => { const p = new Proc(); procs.push(p); return p } } }))

beforeEach(() => { procs.length = 0; vi.useFakeTimers(); vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.spyOn(console, 'error').mockImplementation(() => {}); vi.spyOn(console, 'info').mockImplementation(() => {}) })
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('the notes engine on a Mac', () => {
  it('tells the log which graphics the model loaded on', async () => {
    const e = new UtilityEngine('engine.js')
    const l = e.load('/models/llm/gemma.gguf', 32768, 8192)
    expect(console.info).toHaveBeenCalledWith('NOTES', expect.stringContaining('loading the notes model gemma.gguf'))
    procs[0].answer('load', { contextSize: 16384, gpu: 'metal' })
    await l
    expect(console.info).toHaveBeenCalledWith('NOTES', expect.stringContaining('metal'))
  })
  it('reports insufficient memory from the worker without killing it', async () => {
    const e = new UtilityEngine('engine.js')
    const load = e.load('m.gguf', 32768, 8192)
    procs[0].fail('load', 'Not enough memory for this context', 'OOM')
    await expect(load).rejects.toBeInstanceOf(InsufficientMemoryError)
    expect(procs[0].killed).toBe(false)
  })
  it('has no time limits: a slow load still finishes, nothing is restarted', async () => {
    const e = new UtilityEngine('engine.js')
    const load = e.load('m.gguf', 32768, 8192)
    await vi.advanceTimersByTimeAsync(60 * 60_000)
    procs[0].answer('load', { contextSize: 32768 })
    await expect(load).resolves.toEqual({ contextSize: 32768 })
    expect(procs).toHaveLength(1)
    expect(procs[0].killed).toBe(false)
  })
})

describe('the engine\'s own lines reach main.log (#190)', () => {
  it('a warning or info line from the worker is logged in main, tagged NOTES', () => {
    const e = new UtilityEngine('engine.js')
    void e.count(['a']).catch(() => {})
    procs[0].emit('message', { type: 'log', level: 'warn', text: 'the embedding model did not fit on the graphics' })
    procs[0].emit('message', { type: 'log', level: 'info', text: 'notes worker diagnostic' })
    expect(console.warn).toHaveBeenCalledWith('NOTES', 'the embedding model did not fit on the graphics')
    expect(console.info).toHaveBeenCalledWith('NOTES', 'notes worker diagnostic')
  })
})

it('passes native agent history, function results, tokens and cancellation through the worker', async () => {
  const e = new UtilityEngine('engine.js'), ac = new AbortController(), tokens: string[] = []
  const request = { history: [{ type: 'user' as const, text: 'Fixture question' }, { type: 'model' as const, response: [] }], maxTokens: 1024 }
  const pending = e.agent(request, text => tokens.push(text), ac.signal)
  expect(procs[0].sent[0]).toMatchObject({ type: 'agent', request })
  procs[0].token('agent', 'A fact. [1]')
  ac.abort()
  expect(procs[0].sent[1]).toMatchObject({ type: 'abort', targetId: procs[0].sent[0].id })
  const response = { text: 'A fact. [1]', history: request.history, calls: [], read: 12, written: 6 }
  procs[0].answer('abort'); procs[0].answer('agent', response)
  expect(await pending).toEqual(response)
  expect(tokens).toEqual(['A fact. [1]'])
  e.dispose()
})
