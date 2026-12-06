import { expect, it } from 'vitest'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setup } from './mcpRig'

/**
 * The yogurt-mcp npm package (integrations/mcp) answers a computer without Sufflor with the same words and tool
 * list as the app. Its copy is written from here, and this fails when the app's tools change without it:
 * npm run tools, in integrations/mcp
 */
it("the npm launcher's copy of the tool list is the app's", async () => {
  const { mcp } = setup()
  const ask = async (method: string, params: object = {}) => (await mcp.handle({ jsonrpc: '2.0', id: 1, method, params }) as { result: Record<string, unknown> }).result
  const { instructions, protocolVersion } = await ask('initialize')
  const older = []
  for (const v of ['2025-03-26', '2024-11-05']) if ((await ask('initialize', { protocolVersion: v })).protocolVersion === v) older.push(v)
  const copy = { protocolVersions: [protocolVersion, ...older], instructions, tools: (await ask('tools/list')).tools }
  const file = join(__dirname, '../../integrations/mcp/tools.json')
  if (process.env.WRITE_MCP_TOOLS === '1') writeFileSync(file, JSON.stringify(copy, null, 2) + '\n')
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(copy)
})
