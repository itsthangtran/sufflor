import { readFileSync } from 'node:fs'
import { PREPARE_MARKER } from './brief'
import type { Frame } from './omp'
import type { AgentSession } from './runner'

const DECISION = '```json\n{"action":"card","update":null,"topic":"Revenue slicer","question":"Can the slicer filter by region?","quote":"Can it filter by region?","say":"The slicer can\'t filter by region today; that filter lives in the revenue API.","sources":[{"path":"reports/Slicer.ts","line":6},{"path":"api/revenue.ts","line":7}],"grounded":true}\n```'
const BRIEF = '## Revenue slicer\n\n- The slicer has no region filter. reports/Slicer.ts:6\n\nQ: Can the slicer filter by region?\nA: Not today; I would add it in the revenue API.\n\nUnknown: who owns the revenue API.'
const INTENT = 'INTENT {"update":null,"topic":"Revenue slicer","quote":"Can it filter by region?","say":"Good question, let me check the slicer code."}'

/** fake mode only: a turn replays recorded OMP frames, then answers with a fixed card */
export function fakeSession(framesFile: string, repos: string[]): AgentSession {
  const text = readFileSync(framesFile, 'utf8').split('<REPO_REVENUE>').join(repos[0]).split('<REPO_INVENTORY>').join(repos[1] ?? repos[0])
  const frames: Frame[] = JSON.parse(text)
  let aborted = false
  return {
    async *prompt(message: string) {
      aborted = false
      if (message.includes(PREPARE_MARKER)) {
        await new Promise((r) => setTimeout(r, 300))
        yield { type: 'message_end', message: { role: 'assistant', content: [{ type: 'text', text: BRIEF }] } }
        yield { type: 'prompt_result', id: 'fake', agentInvoked: true, status: 'completed', sessionSettled: true }
        return
      }
      await new Promise((r) => setTimeout(r, 300))
      yield { type: 'message_end', message: { role: 'assistant', content: [{ type: 'text', text: INTENT }] } }
      for (const f of frames) {
        if (aborted) return
        if (f.type === 'prompt_result') continue
        if (f.type === 'message_end' && (f.message as { role?: string } | undefined)?.role === 'assistant') continue
        await new Promise((r) => setTimeout(r, 40)) // paced like a real turn, so the live view is seen
        yield f
      }
      yield { type: 'message_end', message: { role: 'assistant', content: [{ type: 'text', text: DECISION }] } }
      yield { type: 'prompt_result', id: 'fake', agentInvoked: true, status: 'completed', sessionSettled: true }
    },
    abort() { aborted = true },
    close: async () => {},
  }
}
