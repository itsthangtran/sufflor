// Speech-to-card latency from main.log: node app/scripts/agent-latency.mjs <main.log>
// Reads the runner's "AGENT card <id> latency <n> ms" lines (the answer) and "AGENT intent <id> latency <n> ms" lines
// (the checking card shown before scouts run) and prints nearest-rank p50 and p90,
// and "AGENT rate <id> useful|wrong" lines as the useful share of rated cards (the last rating per card counts).
import { readFileSync } from 'node:fs'

const file = process.argv[2]
if (!file) { console.error('usage: node app/scripts/agent-latency.mjs <main.log>'); process.exit(2) }
const text = readFileSync(file, 'utf8')
const latencies = (kind) => [...text.matchAll(new RegExp(`AGENT ${kind} \\S+ latency (-?\\d+) ms`, 'g'))].map((m) => Number(m[1])).sort((a, b) => a - b)
const ms = latencies('card')
if (!ms.length) { console.log('cards=0'); process.exit(1) }
const rank = (xs, p) => xs[Math.max(0, Math.ceil(p * xs.length) - 1)]
const intents = latencies('intent')
const rated = new Map([...text.matchAll(/AGENT rate (\S+) (useful|wrong)/g)].map((m) => [m[1], m[2]]))
console.log(`cards=${ms.length} p50=${rank(ms, 0.5)} p90=${rank(ms, 0.9)} max=${ms.at(-1)} useful=${[...rated.values()].filter((r) => r === 'useful').length}/${rated.size} intents=${intents.length} intent_p50=${intents.length ? rank(intents, 0.5) : '-'}`)

// Second line, only when the log has the long-run data: card latency per 10-minute meeting window (by the " at <meetingMs>" suffix),
// the first card per id split by the agenda tag, the largest context and the compaction count.
const dash = (v) => (v === undefined ? '-' : v)
const first = new Map()
for (const m of text.matchAll(/AGENT card (\S+) latency (-?\d+) ms(?: at (\d+))?/g)) if (!first.has(m[1])) first.set(m[1], { ms: Number(m[2]), at: m[3] === undefined ? undefined : Number(m[3]) })
const tags = new Map([...text.matchAll(/AGENT agenda (\S+) (on|off)/g)].map((m) => [m[1], m[2]]))
const p50 = (xs) => (xs.length ? rank(xs.sort((a, b) => a - b), 0.5) : undefined)
const byTag = (tag) => p50([...first].filter(([id]) => tags.get(id) === tag).map(([, v]) => v.ms))
const timed = [...first.values()].filter((v) => v.at !== undefined)
const windows = Array.from({ length: timed.length ? Math.floor(Math.max(...timed.map((v) => v.at)) / 600_000) + 1 : 0 }, (_, w) => p50(timed.filter((v) => Math.floor(v.at / 600_000) === w).map((v) => v.ms)))
const contexts = [...text.matchAll(/AGENT context (\d+) of \d+/g)].map((m) => Number(m[1]))
const compactions = [...text.matchAll(/AGENT compaction /g)].length
if (windows.length || tags.size || contexts.length || compactions) {
  console.log(`windows=${windows.length ? windows.map(dash).join(',') : '-'} on_p50=${dash(byTag('on'))} off_p50=${dash(byTag('off'))} max_context=${contexts.length ? Math.max(...contexts) : '-'} compactions=${compactions}`)
}
