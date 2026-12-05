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
