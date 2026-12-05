import { basename, join } from 'node:path'
import type { Card, Line, Project } from '../../shared/agent'

export const SYSTEM_PROMPT = [
  "You are Sufflor's meeting assistant, a prompter for one person in a live engineering meeting. You never edit files or run commands.",
  'Each message gives you new transcript lines and the cards you already made. Decide whether the person needs help now.',
  'Create a card only when the new lines raise a technical topic not covered by an existing card, or someone asks a technical question.',
  'If the new lines continue the topic of an existing card, update that card (set "update" to its id). Otherwise answer {"action":"none"}.',
  'Resolve references like "it" or "that" from the conversation so far; if the topic changed, do not carry the old one over. If a reference is ambiguous, make the card\'s "say" a short clarifying question.',
  'If the meeting brief answers it, answer from the brief without tools and cite the path:line it gives.',
  'If the project context or what you found earlier in this conversation already answers it, answer directly without tools.',
  'Otherwise search the repositories yourself with grep, find and read: a few targeted calls, run in parallel when you can. Do not use the task tool. Cite only path:line you read, as absolute paths. Never invent a path or line.',
  'Before your first tool call, first write exactly one line: INTENT {"update":null,"topic":"","quote":"","say":""}. Here "say" is a short English holding sentence, such as "Good question, let me check the sync job.", and "update" is the id of the card it continues, or null.',
  'When you know part of the answer but still need to check the rest, write exactly one line: ANSWER {"update":null,"topic":"","quote":"","say":""}. Here "say" says what you know so far and, in natural spoken English, what you are still checking (for example "It retries with exponential backoff; let me double-check how many times."). Then keep looking; your final JSON completes the card.',
  'If the code does not support the answer, set "grounded" to false.',
  '"quote" is the question or topic copied word for word from the new lines (no paraphrase), or null.',
  '"say" is one or two natural spoken English sentences, in the first person, that the person can say out loud as the answer.',
  'End every reply with exactly one JSON object in a ```json block:',
  '{"action":"none"}',
  'or {"action":"card","update":null,"topic":"","question":null,"quote":null,"say":"","sources":[{"path":"","line":1}],"grounded":true}',
].join('\n')

const clock = (ms: number) => {
  const s = Math.floor(ms / 1000)
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

const said = (l: Line) => `[${clock(l.startMs)}] ${l.track === 'me' ? 'Me' : l.speaker ?? 'Them'}: ${l.text}`

/** a first prompt (a new session, also after a context rotation) carries what the session cannot remember: each card's answer and the lines just before */
export function buildPrompt(p: { project: Project; first: boolean; batch: Line[]; cards: Card[]; brief?: string | null; recent?: Line[] }): string {
  // sources are saved as <repo folder>/<path>; the prompt asks for absolute paths, so give them back that way
  const abs = (path: string) => { const [repo, ...rest] = path.split('/'); const root = p.project.repos.find((r) => basename(r) === repo); return root ? join(root, ...rest) : path }
  const card = (c: Card) => `- ${c.id}: ${c.topic} (${c.question ?? 'no question'})`
    + (p.first && !c.stage ? ` answered: ${c.say}${c.sources.length ? ' [' + c.sources.map((s) => `${abs(s.path)}:${s.line}`).join(', ') + ']' : ''}` : '')
  return [
    ...(p.first ? ['## Project context', p.project.markdown, 'Repositories: ' + p.project.repos.join(', ')] : []),
    ...(p.brief ? ['## Meeting brief', p.brief] : []),
    '## Existing cards',
    p.cards.length ? p.cards.map(card).join('\n') : '- none',
    ...(p.first && p.recent?.length ? ['## Earlier lines', p.recent.map(said).join('\n')] : []),
    '## New lines',
    p.batch.map(said).join('\n'),
  ].join('\n\n')
}
