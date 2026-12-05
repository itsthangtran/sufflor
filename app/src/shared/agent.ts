/** the main agent's model until the user picks one: Opus took 17–22 s per scout turn in the spike, Sonnet about 14 s (ADR-003) */
export const DEFAULT_MODEL = 'anthropic/claude-sonnet-5-5'

/** one final transcript line, as the ASR pipeline saves it (times are ms from the meeting's start) */
export type Line = { meetingId: string; startMs: number; endMs: number; speaker: string | null; track: 'me' | 'them'; text: string }

/** one thing the agent did, from OMP's own events; parentId links a step to the call that caused it */
export type TraceStep = { id: string; at: number; kind: 'run' | 'subagent' | 'tool' | 'result' | 'error'; label: string; parentId?: string }

export type Source = {
  path: string
  line: number
  /** the lines around `line` as the agent saw them when the card was made (start is 1-based) */
  snippet?: { start: number; lines: string[] }
  /** label of the trace step that found this file, e.g. "Read repo-revenue/reports/Slicer.ts" */
  via?: string
}

export type Card = {
  id: string
  meetingId: string
  topic: string
  question: string | null
  say: string
  sources: Source[]
  /** false: no source in the code backs the answer; the card shows a warning */
  grounded: boolean
  createdAt: number
  updatedAt: number
  /** ms from the end of the newest line in the batch to the card, for the latency measurement */
  latencyMs: number
  trace: TraceStep[]
  /** the final lines this card answers, newest last (at most 4) */
  heard?: Line[]
  /** words copied verbatim from `heard`, highlighted in the view; null when the model's quote was not found */
  quote?: string | null
  rating?: 'useful' | 'wrong'
  /** why the card was wrong, as the person typed it (at most 300 characters) */
  reason?: string
  /** absent: answered. "checking": the agent said what was asked and is looking it up. "unanswered": the turn ended without an answer */
  stage?: 'checking' | 'unanswered'
}

export type Project = { name: string; markdown: string; repos: string[] }

export type AgentStatus = 'idle' | 'thinking' | 'stopped' | 'error'

/** one scout in the running turn, from omp's subagent_progress and its tool events */
export type ScoutActivity = { id: string; agent: string; model: string | null; status: string; tool: string | null; toolCount: number; costUsd: number; durationMs: number }
/** the running turn: the main agent's model, its own tool calls and cost, and its scouts; id is the turn's unique id, which live sessions and the card's rows refer to */
export type TurnActivity = { id: string; startedAt: number; model: string | null; toolCount: number; costUsd: number; scouts: ScoutActivity[] }

export type AgentEvent =
  | { t: 'card'; card: Card }
  | { t: 'status'; meetingId: string; status: AgentStatus; message?: string }
  /** null: no turn is running */
  | { t: 'activity'; meetingId: string; turn: TurnActivity | null }
