import { readFileSync } from 'node:fs'
import type { Line } from '../../shared/agent'

export type ReplayLine = Omit<Line, 'meetingId'>

export function readReplay(file: string): ReplayLine[] {
  const raw: unknown = JSON.parse(readFileSync(file, 'utf8'))
  if (!Array.isArray(raw)) return []
  return raw.filter((l) => typeof l?.startMs === 'number' && typeof l.endMs === 'number' && (l.track === 'me' || l.track === 'them') && typeof l.text === 'string')
    .map((l) => ({ startMs: l.startMs, endMs: l.endMs, speaker: typeof l.speaker === 'string' ? l.speaker : null, track: l.track, text: l.text }))
}

/** feeds each line at endMs / speed; returns a function that cancels the rest */
export function scheduleReplay(lines: ReplayLine[], speed: number, feed: (l: ReplayLine) => void): () => void {
  const timers = lines.map((l) => setTimeout(() => feed(l), l.endMs / speed))
  return () => { for (const t of timers) clearTimeout(t) }
}
