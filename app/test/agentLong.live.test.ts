// A 45-minute meeting replayed in real time through the user's real omp: run with SUFFLOR_LIVE_OMP=1 (about 50 minutes).
import { cpSync, existsSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { AgentEvent } from '../src/shared/agent'
import { writePromptFile } from '../src/main/agent/files'
import { BRIEF_SYSTEM_PROMPT, prepareBrief } from '../src/main/agent/brief'
import { findOmp, openReadonly } from '../src/main/agent/omp'
import { parseProject, PROJECT_TEMPLATE } from '../src/main/agent/project'
import { readReplay, scheduleReplay } from '../src/main/agent/replay'
import { createAgent } from '../src/main/agent/runner'

const fixtures = join(__dirname, 'fixtures/agent')

describe.skipIf(process.env.SUFFLOR_LIVE_OMP !== '1')('agent long replay, live', () => {
  it('answers most agenda questions of a 45-minute meeting', async () => {
    const userData = realpathSync.native(mkdtempSync(join(tmpdir(), 'sufflor-long-')))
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
    let brief: string | null = null
    if (process.env.SUFFLOR_LIVE_BRIEF === '1') {
      const session = await openReadonly({ bin, repos, overlayFile: join(userData, 'overlay-brief.yml'), promptFile: writePromptFile(userData, 'brief-prompt.md', BRIEF_SYSTEM_PROMPT), allow: [], deny: [] })
      const t0 = Date.now()
      try { brief = await prepareBrief({ session, agenda: readFileSync(join(fixtures, 'agenda-long.md'), 'utf8'), project: parsed.project }) } finally { await session.close() }
      console.log(`BRIEF ${Date.now() - t0} ms ${brief.length} chars`)
      writeFileSync(join(userData, 'agent-brief.md'), brief)
    }
    agent.start('m1', parsed.project, Date.now(), undefined, brief)
    let lastFedAt = Date.now()
    const file = join(fixtures, 'replay-long.json')
    const lines = readReplay(file)
    // readReplay drops the agenda flag; read it from the file, by text
    const agendaByText = new Map<string, boolean>((JSON.parse(readFileSync(file, 'utf8')) as { text: string; agenda?: boolean }[]).flatMap((l) => (typeof l.agenda === 'boolean' ? [[l.text, l.agenda] as [string, boolean]] : [])))
    let fed = 0
    scheduleReplay(lines, 1, (l) => { fed++; lastFedAt = Date.now(); agent.final({ ...l, meetingId: 'm1' }) })

    for (;;) {
      await new Promise((r) => setTimeout(r, 1000))
      const last = events.flatMap((e) => (e.t === 'status' ? [e] : [])).at(-1)
      if (last?.status === 'error') throw new Error('agent error: ' + last.message)
      if (fed === lines.length && Date.now() - lastFedAt >= 20_000 && last?.status === 'idle' && Date.now() - lastEventAt >= 20_000) break
    }
    await agent.stop('m1')

    // every answer the meeting saw, in order: a card updated by a later question keeps only its newest heard lines
    const answers = events.flatMap((e) => (e.t === 'card' && !e.card.stage && e.card.run ? [e.card] : []))
    for (const c of answers) {
      const flagged = (c.heard ?? []).filter((l) => agendaByText.has(l.text)).sort((a, b) => b.endMs - a.endMs)[0]
      console.log(`AGENT agenda ${c.id} ${c.latencyMs} ${flagged && agendaByText.get(flagged.text) ? 'on' : 'off'}`)
      console.log('answer', c.topic, JSON.stringify(c.sources), c.latencyMs + 'ms')
    }
    console.log(`CARDS ${agent.cards('m1').length} ANSWERS ${answers.length}`)
    const asked = [...agendaByText].filter(([, on]) => on).map(([t]) => t)
    const answered = asked.filter((t) => answers.some((c) => (c.heard ?? []).some((l) => l.text === t)))
    console.log(`AGENDA ${answered.length}/${asked.length}`)
    expect(answered.length, 'agenda questions with an answer').toBeGreaterThanOrEqual(Math.ceil(asked.length * 0.6))
  }, 3_300_000)
})
