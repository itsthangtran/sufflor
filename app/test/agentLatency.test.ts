import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const script = join(__dirname, '../scripts/agent-latency.mjs')
const run = (log: string): string[] => {
  const f = join(mkdtempSync(join(tmpdir(), 'agent-latency-')), 'main.log')
  writeFileSync(f, log)
  return execFileSync('node', [script, f], { encoding: 'utf8' }).trimEnd().split('\n')
}

describe('agent-latency script', () => {
  it('prints one line for logs without long-run data', () => {
    const log = [
      'AGENT intent a latency 1000 ms', 'AGENT intent b latency 2000 ms', 'AGENT intent c latency 1500 ms',
      'AGENT card a latency 3000 ms', 'AGENT card b latency 1000 ms', 'AGENT card c latency 10000 ms', 'AGENT card d latency 2000 ms', 'AGENT card e latency 10000 ms',
      'AGENT rate a useful', 'AGENT rate b wrong',
    ].join('\n')
    expect(run(log)).toEqual(['cards=5 p50=3000 p90=10000 max=10000 useful=1/2 intents=3 intent_p50=1500'])
  })

  it('adds windows, agenda split, context and compactions', () => {
    const log = [
      'AGENT card a latency 4000 ms at 60000', 'AGENT card a latency 9000 ms at 61000', // only the first line per id counts there
      'AGENT card b latency 6000 ms at 120000', 'AGENT card c latency 8000 ms at 1300000', 'AGENT card d latency 5000 ms',
      'AGENT context 12000 of 200000', 'AGENT context 90000 of 200000', 'AGENT compaction threshold',
      'AGENT agenda a on', 'AGENT agenda b on', 'AGENT agenda c off', 'AGENT agenda d off',
    ].join('\n')
    expect(run(log)[1]).toBe('windows=4000,-,8000 on_p50=4000 off_p50=5000 max_context=90000 compactions=1')
  })
})
