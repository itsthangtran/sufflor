import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openFromCorner } from './cornerNavigation'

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
  return { app, page, userData }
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
  await expect(page.getByTestId('note-state')).toHaveAttribute('data-state', 'recording')
}

const demoContext = `# Demo\n\n## Repos\n- ${realpathSync.native(join(fixtures, 'repo-revenue'))}\n`
const seedFolder = (page: Page) => page.evaluate(async (md) => {
  const f = await window.yogurt.folders.create('Demo')
  await window.yogurt.agent.saveFolderContext(f!.id, md)
  return f!.id
}, demoContext)
const pickFolder = async (page: Page) => {
  await page.getByTestId('agent-folder-choose').selectOption({ label: 'Demo' })
  await expect(page.getByTestId('agent-folder')).toContainText('Folder: Demo')
}
/** a folder has a context, so the tab opens by itself; the meeting is in no folder, so the user picks one */
const startWithFolder = async (app: ElectronApplication, page: Page) => {
  await seedFolder(page)
  await start(app, page)
  await expect(page.getByTestId('note-agent-tab')).toHaveAttribute('aria-selected', 'true')
  await pickFolder(page)
}
const agentEnv = {
  YOGURT_AGENT_REPLAY: join(fixtures, 'replay-revenue.json'),
  YOGURT_AGENT_REPLAY_SPEED: '20',
  YOGURT_AGENT_FAKE_FRAMES: join(fixtures, 'omp-frames.json'),
}

test.afterEach(async () => { await app?.close(); app = undefined })

/** the first turn's card in this stage, pinned by its id: every fake turn adds a card, and newer cards move to the top */
const pinCard = async (page: Page, stage: 'checking' | 'answered') => {
  const first = page.locator(`[data-testid="agent-card"][data-stage="${stage}"]`, { hasText: 'filter by region' }).first()
  await expect(first).toBeVisible({ timeout: 30_000 })
  return page.locator(`[data-testid="agent-card"][data-card-id="${await first.getAttribute('data-card-id')}"]`)
}

test('opens the Agent tab, shows what was asked, then the answer', async () => {
  const { app, page } = await launch(agentEnv)
  await startWithFolder(app, page)
  const card = await pinCard(page, 'checking')
  await expect(card.getByTestId('agent-card-say')).toContainText('let me check')
  await expect(card).toHaveAttribute('data-stage', 'answered', { timeout: 30_000 })
  await expect(card.getByTestId('agent-card-say')).toContainText('region')
  await expect(card.getByTestId('agent-heard-quote')).toHaveText('Can it filter by region?')
  expect(await card.getByTestId('agent-run-row').count()).toBeGreaterThanOrEqual(2)
  await page.screenshot({ path: test.info().outputPath('agent-tab.png') })
})

test('opens a scout session from a card', async () => {
  const { app, page } = await launch(agentEnv)
  await startWithFolder(app, page)
  const card = await pinCard(page, 'answered')
  await card.locator('[data-testid="agent-run-row"][data-session="RevenueSlicerScout"]').click()
  const pane = page.getByTestId('agent-session')
  await expect(pane).toBeVisible()
  await expect(pane).toContainText('Task')
  await expect(pane.getByTestId('agent-session-call')).not.toHaveCount(0)
  await expect(pane.getByTestId('agent-session-result')).not.toHaveCount(0)
  await page.screenshot({ path: test.info().outputPath('agent-session.png') })
  await page.getByTestId('agent-session-close').click()
  await expect(pane).toHaveCount(0)
})

test('opens a running scout from the live rows', async () => {
  const { app, page } = await launch(agentEnv)
  await startWithFolder(app, page)
  const row = page.getByTestId('agent-live').locator('[data-testid="agent-run-row"][data-session="RevenueSlicerScout"]')
  await expect(row).toBeVisible({ timeout: 20_000 })
  await row.click()
  // the pane stays open after the turn ends and then reads the saved card
  await expect(page.getByTestId('agent-live')).toHaveCount(0, { timeout: 20_000 })
  await expect(page.getByTestId('agent-session')).toContainText('Task')
})

test('keeps a rating in the saved cards', async () => {
  const { app, page, userData } = await launch(agentEnv)
  await startWithFolder(app, page)
  const card = await pinCard(page, 'answered')
  await card.getByTestId('agent-rate-wrong').click()
  await card.getByTestId('agent-rate-reason').fill('old code')
  await card.getByTestId('agent-rate-save').click()
  await expect(card.getByTestId('agent-rate-wrong')).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => readdirSync(join(userData, 'meetings')).some((d) => {
    try { return readFileSync(join(userData, 'meetings', d, 'agent-cards.json'), 'utf8').includes('"rating":"wrong"') } catch { return false }
  }), { timeout: 10_000 }).toBe(true)
})

test('counts cards that arrive on another tab', async () => {
  const { app, page } = await launch(agentEnv)
  await startWithFolder(app, page)
  await expect(page.getByTestId('note-agent-tab')).toHaveAttribute('aria-selected', 'true')
  await page.getByTestId('note-notes-tab').click()
  await expect(page.getByTestId('note-agent-unread')).toBeVisible({ timeout: 30_000 })
  await page.getByTestId('note-agent-tab').click()
  await expect(page.getByTestId('note-agent-unread')).toHaveCount(0)
})

test('has no Agent tab in fake mode without a folder context', async () => {
  const { app, page } = await launch()
  await start(app, page)
  await expect(page.getByTestId('note-agent-tab')).toHaveCount(0)
  await expect(page.getByRole('tablist')).toHaveCount(1)
})

test('points at project files from before folders held the agent context', async () => {
  const { app, page } = await launch({}, (d) => { mkdirSync(join(d, 'projects')); writeFileSync(join(d, 'projects', 'Demo.md'), '# Demo') })
  await start(app, page)
  await openFromCorner(page, 'settings-open', 'agent')
  await expect(page.getByTestId('agent-old-projects')).toContainText(join('projects', 'Demo.md'))
})

test('prepares a brief from an agenda', async () => {
  const { app, page, userData } = await launch(agentEnv)
  await startWithFolder(app, page)
  await page.getByTestId('agent-brief').locator('summary').click()
  await page.getByTestId('agent-brief-agenda').fill('- Revenue slicer: region filter')
  await page.getByTestId('agent-brief-prepare').click()
  await expect(page.getByTestId('agent-brief-status')).toHaveText('Brief ready', { timeout: 20_000 })
  await expect(page.getByTestId('agent-brief-text')).toHaveValue(/Slicer\.ts:6/)
  const dir = join(userData, 'meetings')
  await expect.poll(() => readdirSync(dir).some((m) => { try { return readFileSync(join(dir, m, 'agent-brief.md'), 'utf8').includes('Slicer.ts:6') } catch { return false } })).toBe(true)
})

test("saves a folder's agent context and uses it for a recording started there", async () => {
  const { page } = await launch(agentEnv)
  const id = await page.evaluate(async () => (await window.yogurt.folders.create('Demo'))!.id)
  await page.evaluate((r) => window.yogurt.nav.go(r), '/folder/' + id)
  await expect(page.getByTestId('folder-page')).toBeVisible()
  await page.getByTestId('folder-agent-context-open').click()
  await page.getByLabel('Agent context').fill(demoContext)
  await page.getByTestId('folder-agent-context-save').click()
  await expect(page.getByTestId('folder-agent-context')).toHaveCount(0)
  await page.getByTestId('start-recording').click()
  await expect(page.getByTestId('note-state')).toHaveAttribute('data-state', 'recording')
  await expect(page.getByTestId('note-agent-tab')).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByTestId('agent-folder')).toContainText('Folder: Demo')
  await expect(page.getByTestId('agent-folder-choose')).toHaveCount(0)
  await pinCard(page, 'answered')
})

test('rejects a folder context without repositories', async () => {
  const { page } = await launch()
  const id = await page.evaluate(async () => (await window.yogurt.folders.create('Demo'))!.id)
  await page.evaluate((r) => window.yogurt.nav.go(r), '/folder/' + id)
  await page.getByTestId('folder-agent-context-open').click()
  await page.getByLabel('Agent context').fill('# Demo')
  await page.getByTestId('folder-agent-context-save').click()
  await expect(page.getByTestId('folder-agent-context-error')).toContainText('Repos')
})
