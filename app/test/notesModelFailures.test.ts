import { describe, expect, it, vi } from 'vitest'
import { createNotesModel } from '../src/main/notes/model'
import type { Engine } from '../src/main/engine'

function rig(o: { loadFails?: number; chatFails?: number }) {
  let loadFails = o.loadFails ?? 0, chatFails = o.chatFails ?? 0
  const exits: (() => void)[] = []
  const calls: string[] = []
  const engine: Engine = {
    load: vi.fn(async () => { calls.push('load'); if (loadFails-- > 0) throw new Error('Not enough memory'); return { contextSize: 8192 } }),
    unload: async () => {}, count: async (t) => t.map(() => 1), preload: async () => 0, embed: async () => [], unloadEmbed: async () => {}, dispose: () => {},
    onExit: (cb) => { exits.push(cb) },
    chat: vi.fn(async (_r, onToken) => {
      calls.push('chat')
      if (chatFails-- > 0) { exits.forEach((f) => f()); throw new Error('The notes engine stopped unexpectedly') }
      onToken('Hi'); return 'Hi'
    }),
  }
  return { calls, model: createNotesModel({ engine, modelPath: () => '/m.gguf' }) }
}

describe('notes model failures', () => {
  it('reports a failed load and allows a later request to load the model', async () => {
    const { model, calls } = rig({ loadFails: 1 })
    await expect(model.llm()).rejects.toThrow('Not enough memory')
    expect(calls).toEqual(['load'])
    await expect(model.llm()).resolves.toMatchObject({ contextSize: 8192 })
    expect(calls).toEqual(['load', 'load'])
  })

  it('does not replay a failed prompt; the next request loads a fresh model after an exit', async () => {
    const { model, calls } = rig({ chatFails: 1 })
    const llm = await model.llm()
    await expect(llm.chat('the prompt', () => {})).rejects.toThrow('The notes engine stopped unexpectedly')
    expect(calls).toEqual(['load', 'chat'])
    const next = await model.llm()
    await expect(next.chat('new prompt', () => {})).resolves.toBe('Hi')
    expect(calls).toEqual(['load', 'chat', 'load', 'chat'])
  })
})
