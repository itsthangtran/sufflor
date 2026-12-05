import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const main = join(import.meta.dirname, '../out/main/index.js')
const fixtures = join(import.meta.dirname, '../test/fixtures/agent')
const zoom = { bundleId: 'us.zoom.xos', name: 'zoom.us' }
let app: ElectronApplication | undefined

async function launch(env: Record<string, string> = {}, seed?: (userData: string) => void) {
  const userData = mkdtempSync(join(tmpdir(), 'yogurt-e2e-'))
  seed?.(userData)
  app = await electron.launch({ args: [main], env: { ...process.env, YOGURT_FAKE: '1', YOGURT_USER_DATA: userData, ...env } })
  const page = await app.firstWindow()
  await expect(page.getByTestId('home')).toBeVisible()
  return { app, page }
}
const fake = (app: ElectronApplication, fn: string, arg?: unknown) =>
  app.evaluate((_e, [fn, arg]) => (globalThis as unknown as Record<string, Record<string, (a?: unknown) => unknown>>).__fake__[fn as string](arg), [fn, arg] as const)
const windowOf = async (app: ElectronApplication, hash: string): Promise<Page> => {
  for (let i = 0; i < 100; i++) {
    const w = app.windows().find((p) => p.url().includes(hash))
    if (w) return w
    await new Promise((r) => setTimeout(r, 50))
  }
  throw new Error(`no ${hash} window`)
}
const start = async (app: ElectronApplication, page: Page) => {
  await fake(app, 'signals', { micApps: [zoom], events: [] })
  await (await windowOf(app, '#prompt')).getByTestId('prompt-take-notes').click()
  await page.getByTestId('note-transcript-toggle').click()
  await expect(page.getByTestId('note-state')).toHaveAttribute('data-state', 'recording')
}

const seedProject = (userData: string) => {
  mkdirSync(join(userData, 'projects'), { recursive: true })
  writeFileSync(join(userData, 'projects/Demo.md'), `# Demo\n\n## Repos\n- ${realpathSync.native(join(fixtures, 'repo-revenue'))}\n`)
  writeFileSync(join(userData, 'agent.json'), '{"project":"Demo","model":null,"ompPath":null}')
}
const agentEnv = {
  YOGURT_AGENT_REPLAY: join(fixtures, 'replay-revenue.json'),
  YOGURT_AGENT_REPLAY_SPEED: '20',
  YOGURT_AGENT_FAKE_FRAMES: join(fixtures, 'omp-frames.json'),
}

test.afterEach(async () => { await app?.close(); app = undefined })

test('shows a suggestion card while recording', async () => {
  const { app, page } = await launch(agentEnv, seedProject)
  await start(app, page)
  await expect(page.getByTestId('agent-panel')).toBeVisible()
  const card = page.getByTestId('agent-card').first()
  await expect(card).toBeVisible({ timeout: 30_000 })
  await expect(card.getByTestId('agent-card-topic')).toHaveText('Revenue slicer')
  await expect(card.getByTestId('agent-card-say')).toContainText('region')
  await expect(card.getByTestId('agent-card-source').filter({ hasText: 'repo-revenue/reports/Slicer.ts:6' })).toHaveCount(1)
  await page.screenshot({ path: test.info().outputPath('agent-panel.png') })
})

test('stays hidden in fake mode without a project', async () => {
  const { app, page } = await launch()
  await start(app, page)
  await expect(page.getByTestId('agent-panel')).toHaveCount(0)
})

test('opens the card\'s trace branch', async () => {
  const { app, page } = await launch(agentEnv, seedProject)
  await start(app, page)
  const card = page.getByTestId('agent-card').first()
  await expect(card).toBeVisible({ timeout: 30_000 })
  await card.getByTestId('agent-card-trace').click()
  const trace = page.getByTestId('agent-trace')
  await expect(trace).toBeVisible()
  const steps = trace.getByTestId('agent-trace-step')
  expect(await steps.count()).toBeGreaterThanOrEqual(2)
  await expect(trace.getByTestId('agent-trace-link')).toHaveCount(await steps.count())
  expect(await trace.locator('[data-testid="agent-trace-step"][data-kind="tool"], [data-testid="agent-trace-step"][data-kind="subagent"]').count()).toBeGreaterThan(0)
  await page.screenshot({ path: test.info().outputPath('agent-trace.png') })
})
