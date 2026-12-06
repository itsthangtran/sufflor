import { utilityProcess, type UtilityProcess } from 'electron'
import { basename } from 'node:path'
import { CANCEL_MODEL, type EngineEvent, type EngineMessage, type EngineRequest } from '../shared/engine-protocol'

export class InsufficientMemoryError extends Error { name = 'InsufficientMemoryError' }
export type ChatRequest = { messages: EngineMessage[]; maxTokens?: number; thoughtBudget?: number; /** instead of the family's sampling temperature */ temperature?: number }

export interface Engine {
  load(modelPath: string, contextSize: number, minContext: number, signal?: AbortSignal): Promise<{ contextSize: number }>
  unload(): Promise<void>
  count(texts: string[], signal?: AbortSignal): Promise<number[]>
  chat(req: ChatRequest, onToken: (text: string) => void, signal?: AbortSignal): Promise<string>
  agent?(req: import('./library/agent').AgentRequest, onToken: (text: string) => void, signal?: AbortSignal): Promise<import('./library/agent').AgentResponse>
  /** reads messages in without answering, the last one as the start of a prompt to come (tokens read) */
  preload(messages: EngineMessage[], signal?: AbortSignal): Promise<number>
  /** each text as the embedding model's vector (loaded on first use, kept until unloadEmbed) */
  embed(modelPath: string, texts: string[]): Promise<number[][]>
  unloadEmbed(): Promise<void>
  /** the engine process died (not on dispose): what it had loaded is gone */
  onExit(cb: () => void): void
  dispose(): void
}

type Pending = { resolve(v: unknown): void; reject(e: Error): void; onToken?: (t: string) => void }
type Req = EngineRequest extends infer R ? (R extends { id: number } ? Omit<R, 'id'> : never) : never

/** The notes model's worker (src/engine/worker.ts) in an Electron utility process, started on first use */
export class UtilityEngine implements Engine {
  private proc: UtilityProcess | undefined
  private nextId = 1
  private pending = new Map<number, Pending>()
  private exitListeners: (() => void)[] = []
  private disposed = false
  constructor(private workerPath: string) {}

  /** Stops native work for cancellation and rejects every pending request. */
  private drop() {
    const proc = this.proc
    this.proc = undefined
    const waiting = [...this.pending.values()]
    this.pending.clear()
    proc?.kill()
    for (const cb of this.exitListeners) cb()
    for (const p of waiting) p.reject(new Error('Stopped'))
  }

  private ensure(): UtilityProcess {
    if (this.proc) return this.proc
    const proc = utilityProcess.fork(this.workerPath, [], { serviceName: 'Sufflor Notes' })
    proc.on('message', (e: EngineEvent) => {
      if (e.type === 'log') { console[e.level]('NOTES', e.text); return }
      const p = this.pending.get(e.id)
      if (!p) return
      if (e.type === 'token') { if (!e.thought) p.onToken?.(e.text); return }
      if (e.type === 'timing') { console.info('TIMING', e.text); return }
      this.pending.delete(e.id)
      if (e.type === 'result') p.resolve(e.data)
      else p.reject(e.code === 'OOM' ? new InsufficientMemoryError(e.message) : new Error(e.message))
    })
    proc.on('exit', (code: number) => {
      // A cancelled process has already been detached and its requests rejected.
      if (this.proc !== proc) return
      this.proc = undefined
      if (!this.disposed) console.error(`notes engine stopped (code ${code})`)
      for (const p of this.pending.values()) p.reject(new Error('The notes engine stopped unexpectedly'))
      this.pending.clear()
      if (!this.disposed) for (const cb of this.exitListeners) cb()
    })
    return (this.proc = proc)
  }

  private call<T>(req: Req, onToken?: (t: string) => void, signal?: AbortSignal): { id: number; done: Promise<T> } {
    const id = this.nextId++
    if (signal?.aborted) return { id, done: Promise.reject(new Error('Stopped')) }
    const done = new Promise<T>((resolve, reject) => this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject, onToken }))
    this.ensure().postMessage({ ...req, id })
    // Native evaluation may not yield to an abort message; stopping its process releases the model too.
    const abort = () => {
      if (!this.pending.has(id)) return
      if (signal?.reason === CANCEL_MODEL || req.type === 'load' || req.type === 'count') this.drop()
      else this.call({ type: 'abort', targetId: id }).done.catch(() => {})
    }
    signal?.addEventListener('abort', abort, { once: true })
    return { id, done: signal ? done.finally(() => signal.removeEventListener('abort', abort)) : done }
  }

  load(modelPath: string, contextSize: number, minContext: number, signal?: AbortSignal) {
    console.info('NOTES', `loading the notes model ${basename(modelPath)}`)
    return this.call<{ contextSize: number; gpu?: string | false; gpuLayers?: number }>({ type: 'load', modelPath, contextSize, minContext }, undefined, signal).done.then((r) => {
      console.info('NOTES', `notes model loaded: context ${r.contextSize}, graphics ${r.gpu === undefined ? 'unknown' : r.gpu || 'none'}${r.gpu && r.gpuLayers !== undefined ? ` (${r.gpuLayers} layers)` : ''}`)
      return r
    })
  }
  async unload() { if (this.proc) await this.call({ type: 'unload' }).done }
  count(texts: string[], signal?: AbortSignal) { return this.call<number[]>({ type: 'count', texts }, undefined, signal).done }
  chat(req: ChatRequest, onToken: (text: string) => void, signal?: AbortSignal) {
    return this.call<string>({ type: 'chat', messages: req.messages, thoughtBudget: req.thoughtBudget ?? 0, ...(req.maxTokens ? { maxTokens: req.maxTokens } : {}), ...(req.temperature !== undefined ? { temperature: req.temperature } : {}) }, onToken, signal).done
  }
  agent(request: import('./library/agent').AgentRequest, onToken: (text: string) => void, signal?: AbortSignal) {
    if (signal?.aborted) return Promise.reject(new Error('Stopped'))
    const { id, done } = this.call<import('./library/agent').AgentResponse>({ type: 'agent', request }, onToken)
    const abort = () => { this.call({ type: 'abort', targetId: id }).done.catch(() => {}) }
    signal?.addEventListener('abort', abort, { once: true })
    return done.finally(() => signal?.removeEventListener('abort', abort))
  }
  preload(messages: EngineMessage[], signal?: AbortSignal) {
    if (signal?.aborted) return Promise.resolve(0)
    return this.call<number>({ type: 'preload', messages }, undefined, signal).done
  }
  embed(modelPath: string, texts: string[]) { return this.call<number[][]>({ type: 'embed', modelPath, texts }).done }
  async unloadEmbed() { if (this.proc) await this.call({ type: 'unload-embed' }).done }
  onExit(cb: () => void) { this.exitListeners.push(cb) }
  dispose() { this.disposed = true; this.proc?.kill() }
}
