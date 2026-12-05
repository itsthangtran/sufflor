// Speech-to-card latency from main.log: node app/scripts/agent-latency.mjs <main.log>
// Reads the runner's "AGENT card <id> latency <n> ms" lines and prints nearest-rank p50 and p90.
import { readFileSync } from 'node:fs'

const file = process.argv[2]
if (!file) { console.error('usage: node app/scripts/agent-latency.mjs <main.log>'); process.exit(2) }
const ms = [...readFileSync(file, 'utf8').matchAll(/AGENT card \S+ latency (-?\d+) ms/g)].map((m) => Number(m[1])).sort((a, b) => a - b)
if (!ms.length) { console.log('cards=0'); process.exit(1) }
const rank = (p) => ms[Math.max(0, Math.ceil(p * ms.length) - 1)]
console.log(`cards=${ms.length} p50=${rank(0.5)} p90=${rank(0.9)} max=${ms.at(-1)}`)
