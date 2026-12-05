/** one final transcript line, as the ASR pipeline saves it (times are ms from the meeting's start) */
export type Line = { meetingId: string; startMs: number; endMs: number; speaker: string | null; track: 'me' | 'them'; text: string }

/** one thing the agent did, from OMP's own events; parentId links a step to the call that caused it */
export type TraceStep = { id: string; at: number; kind: 'run' | 'subagent' | 'tool' | 'result' | 'error'; label: string; parentId?: string }

export type Source = { path: string; line: number }

export type Card = {
  id: string
  meetingId: string
  topic: string
  question: string | null
  explanation: string
  say: string
  sources: Source[]
  /** false: no source backs the explanation, the panel labels it as an assumption */
  grounded: boolean
  createdAt: number
  updatedAt: number
  /** ms from the end of the newest line in the batch to the card, for the latency measurement */
  latencyMs: number
  trace: TraceStep[]
}

export type Project = { name: string; markdown: string; repos: string[] }

export type AgentStatus = 'idle' | 'thinking' | 'stopped' | 'error'

export type AgentEvent =
  | { t: 'card'; card: Card }
  | { t: 'status'; meetingId: string; status: AgentStatus; message?: string }
