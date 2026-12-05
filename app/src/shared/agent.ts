/** the main agent's model until the user picks one: Opus took 17–22 s per scout turn in the spike, Sonnet about 14 s (ADR-003) */
export const DEFAULT_MODEL = 'anthropic/claude-sonnet-5-5'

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
