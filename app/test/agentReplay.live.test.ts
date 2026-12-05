// End to end through the user's real omp: run with SUFFLOR_LIVE_OMP=1. The replay runs in real time.
import { cpSync, existsSync, mkdtempSync, realpathSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { AgentEvent } from '../src/shared/agent'
import { writePromptFile } from '../src/main/agent/files'
import { findOmp, openReadonly } from '../src/main/agent/omp'
import { parseProject, PROJECT_TEMPLATE } from '../src/main/agent/project'
import { readReplay, scheduleReplay } from '../src/main/agent/replay'
import { createAgent } from '../src/main/agent/runner'

const fixtures = join(__dirname, 'fixtures/agent')

describe.skipIf(process.env.SUFFLOR_LIVE_OMP !== '1')('agent replay, live', () => {
  it('turns the revenue replay into a slicer card and a separate inventory card', async () => {
    const userData = realpathSync.native(mkdtempSync(join(tmpdir(), 'sufflor-replay-')))
    // omp must never touch the fixtures in the repo
    const repos = ['repo-revenue', 'repo-inventory'].map((r) => { cpSync(join(fixtures, r), join(userData, r), { recursive: true }); return join(userData, r) })
    const parsed = parseProject('Demo', PROJECT_TEMPLATE.replace('- /absolute/path/to/repository', repos.map((r) => '- ' + r).join('\n')), homedir())
    if ('error' in parsed) throw new Error(parsed.error)
    const bin = findOmp(null, homedir())
    if (!bin) throw new Error('omp not found')
    const events: AgentEvent[] = []
    let lastEventAt = Date.now()
    const agent = createAgent({
      open: (p) => openReadonly({ bin, repos: p.repos, overlayFile: join(userData, 'overlay.yml'), promptFile: writePromptFile(userData), allow: [], deny: [] }),
      save: () => {},
      emit: (e) => {
        events.push(e)
        if (e.t === 'status') { lastEventAt = Date.now(); console.log('status', e.status, e.message ?? '') }
      },
    })
    agent.start('m1', parsed.project, Date.now())
    let lastFedAt = Date.now()
    const lines = readReplay(join(fixtures, 'replay-revenue.json'))
    let fed = 0
    scheduleReplay(lines, 1, (l) => { fed++; lastFedAt = Date.now(); agent.final({ ...l, meetingId: 'm1' }) })

    for (;;) {
      await new Promise((r) => setTimeout(r, 500))
      const statuses = events.flatMap((e) => (e.t === 'status' ? [e] : []))
      const last = statuses.at(-1)
      if (last?.status === 'error') throw new Error('agent error: ' + last.message)
      if (fed === lines.length && Date.now() - lastFedAt >= 15_000 && last?.status === 'idle' && Date.now() - lastEventAt >= 3000) break
    }
    await agent.stop('m1')

    const cards = agent.cards('m1')
    for (const c of cards) console.log('card', c.topic, JSON.stringify(c.sources), c.latencyMs + 'ms', JSON.stringify(c.quote))
    const text = (c: (typeof cards)[number]) => c.topic + ' ' + c.say
    const slicer = cards.find((c) => /slicer|region/i.test(text(c)) && c.sources.some((s) => s.path.startsWith('repo-revenue/reports/Slicer.ts') || s.path.startsWith('repo-revenue/api/revenue.ts')))
    expect(slicer, 'slicer card').toBeDefined()
    expect(cards.find((c) => c !== slicer && /inventory|stock|sync/i.test(text(c))), 'inventory card').toBeDefined()
    for (const c of cards) for (const s of c.sources) expect(existsSync(join(userData, s.path)), s.path).toBe(true)
    const quoted = cards.filter((c) => c.quote).length
    console.log(`QUOTES ${quoted}/${cards.length}`)
    expect(quoted, 'at least one card quotes the meeting verbatim').toBeGreaterThanOrEqual(1)
    const intents = new Set(events.flatMap((e) => (e.t === 'card' && e.card.stage === 'checking' ? [e.card.id] : [])))
    console.log(`INTENTS ${intents.size}/${cards.length}`)
    expect(intents.size, 'at least one card showed what was asked before the scouts answered').toBeGreaterThanOrEqual(1)
  }, 300_000)
})
