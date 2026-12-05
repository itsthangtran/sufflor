// Speech-to-card latency from main.log: node app/scripts/agent-latency.mjs <main.log>
// Reads the runner's "AGENT card <id> latency <n> ms" lines and prints nearest-rank p50 and p90,
// and "AGENT rate <id> useful|wrong" lines as the useful share of rated cards (the last rating per card counts).
import { readFileSync } from 'node:fs'

const file = process.argv[2]
if (!file) { console.error('usage: node app/scripts/agent-latency.mjs <main.log>'); process.exit(2) }
const text = readFileSync(file, 'utf8')
const ms = [...text.matchAll(/AGENT card \S+ latency (-?\d+) ms/g)].map((m) => Number(m[1])).sort((a, b) => a - b)
if (!ms.length) { console.log('cards=0'); process.exit(1) }
const rank = (p) => ms[Math.max(0, Math.ceil(p * ms.length) - 1)]
const rated = new Map([...text.matchAll(/AGENT rate (\S+) (useful|wrong)/g)].map((m) => [m[1], m[2]]))
console.log(`cards=${ms.length} p50=${rank(0.5)} p90=${rank(0.9)} max=${ms.at(-1)} useful=${[...rated.values()].filter((r) => r === 'useful').length}/${rated.size}`)
