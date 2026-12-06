// A stand-in for `omp --mode rpc`: answers commands and streams a canned prompt turn.
import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'

const out = (o) => process.stdout.write(JSON.stringify(o) + '\n')
const cfg = process.argv.indexOf('--config')
const overlay = cfg >= 0 ? readFileSync(process.argv[cfg + 1], 'utf8') : ''
let hanging = null
if (process.argv.includes('--version')) { process.stdout.write(`omp/${process.env.FAKE_OMP_VERSION ?? '19.4.5'}\n`); process.exit(0) }

out({ type: 'ready', protocolVersion: 1, supportedProtocolVersions: [1, 2] })

for await (const line of createInterface({ input: process.stdin })) {
  if (!line.trim()) continue
  const cmd = JSON.parse(line)
  if (cmd.type === 'abort') {
    if (hanging) out({ type: 'prompt_result', id: hanging, agentInvoked: true, status: 'aborted', sessionSettled: true })
    hanging = null
    continue
  }
  if (cmd.id === undefined) continue
  const res = { id: cmd.id, type: 'response', command: cmd.type, success: true }
  // FAKE_OMP_LATE=<name>: a server that joins between Sufflor's two starts offers that tool at the second
  const late = process.env.FAKE_OMP_LATE && overlay.includes('"mcp__x_y": deny') ? [{ name: process.env.FAKE_OMP_LATE }] : []
  if (cmd.type === 'get_state') res.data = { dumpTools: [{ name: 'read' }, { name: 'bash' }, ...(overlay.includes('mcp__x_y') ? [] : [{ name: 'mcp__x_y' }]), ...late] }
  out(res)
  if (cmd.type !== 'prompt') continue
  if (cmd.message.includes('HANG')) { out({ type: 'agent_start' }); hanging = cmd.id; continue }
  const buf = Buffer.from([
    { type: 'agent_start' },
    { type: 'tool_execution_start', toolCallId: 't1', toolName: 'read', args: { path: 'a.ts' } },
    { type: 'message_end', message: { role: 'assistant', content: [{ type: 'text', text: `echo: ${cmd.message}` }] } },
    { type: 'prompt_result', id: cmd.id, agentInvoked: true, status: 'completed', sessionSettled: true },
  ].map((o) => JSON.stringify(o) + '\n').join(''))
  const multi = buf.findIndex((b) => b >= 0xc0) // lead byte of the first multibyte character
  const at = multi >= 0 ? multi + 1 : buf.length >> 1
  process.stdout.write(buf.subarray(0, at))
  process.stdout.write(buf.subarray(at))
}
