import { _electron as electron, expect, test, type Page } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Exercise the whole recording flow with the fake recorder, transcriber and notes model.
const main = join(import.meta.dirname, '../out/main/index.js')
const launch = async (env: Record<string, string> = {}) => {
  const app = await electron.launch({ args: [main], env: { ...process.env, YOGURT_FAKE: '1', YOGURT_USER_DATA: mkdtempSync(join(tmpdir(), 'yogurt-e2e-')), ...env } })
  const page = await app.firstWindow()
  await expect(page.getByTestId('home')).toBeVisible({ timeout: 15_000 })
  return { app, page }
}
const record = async (page: Page) => {
  await page.getByTestId('new-note').click()
  await expect(page.getByTestId('note-state')).toHaveAttribute('data-state', 'recording')
  return (await page.evaluate(() => window.yogurt.nav.current())).slice('/note/'.length)
}

test('record, see the transcript, stop, and get notes and the recording', async () => {
  const { app, page } = await launch()
  try {
    const id = await record(page)
    await page.getByTestId('note-transcript-toggle').click()
    await expect(page.getByTestId('transcript-line').first()).toBeVisible({ timeout: 20_000 })
    await expect.poll(async () => (await page.evaluate((id) => window.yogurt.transcript.get(id), id)).length, { timeout: 30_000 }).toBeGreaterThanOrEqual(2)
    await page.getByTestId('note-stop').click()
    await expect(page.getByTestId('note-summary-tab')).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByTestId('note-enhanced')).toHaveAttribute('data-status', 'done', { timeout: 30_000 })
    await expect(page.getByTestId('note-enhanced-editor')).not.toBeEmpty()
    await expect.poll(() => page.evaluate((id) => window.yogurt.audio.tracks(id), id), { timeout: 30_000 }).toEqual(['me', 'them'])
  } finally { await app.close() }
})

test('transcribe after Stop and then open the summary', async () => {
  const { app, page } = await launch()
  try {
    await page.evaluate(() => window.yogurt.settings.setTranscriptionTiming('after-call'))
    const id = await record(page)
    await expect(page.getByTestId('transcript-empty')).toContainText('after you stop recording')
    await page.getByTestId('chat-open').click()
    await expect(page.getByTestId('chat-input')).toHaveAccessibleDescription('Available when the transcript is ready.')
    await expect(page.getByTestId('chat-send')).toBeDisabled()
    await expect(page.getByTestId('chat-suggestion')).toHaveCount(0)
    await page.getByTestId('chat-close').click()
    await page.evaluate(() => window.yogurt.settings.setTranscriptionTiming('live'))
    await expect.poll(() => page.evaluate(async () => (await window.yogurt.widget.state())?.elapsedMs ?? 0), { timeout: 15_000 }).toBeGreaterThan(5000)
    expect(await page.evaluate(id => window.yogurt.transcript.get(id), id)).toHaveLength(0)
    await page.getByTestId('note-stop').click()
    await expect.poll(() => page.evaluate(id => window.yogurt.transcript.get(id), id), { timeout: 30_000 }).not.toHaveLength(0)
    await expect(page.getByTestId('note-summary-tab')).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByTestId('note-enhanced')).toHaveAttribute('data-status', 'done', { timeout: 30_000 })
    await page.getByTestId('chat-open').click()
    await expect(page.getByTestId('chat-input')).toBeEditable()
  } finally { await app.close() }
})

test('a Mac waiting for the notes model says it is still downloading, and how far', async () => {
  const { app, page } = await launch({ YOGURT_FAKE_NOTES_MODEL_MS: '16000' })
  try {
    await record(page)
    await page.getByTestId('note-stop').click()
    const wait = page.getByTestId('note-enhanced-model-download')
    await expect(wait).toHaveText(/^Your summary is waiting for Sufflor's AI to download\. \d+%$/)
    await expect(page.getByText('Generating notes')).toHaveCount(0)
  } finally { await app.close() }
})

for (const theme of ['light', 'dark'] as const) {
  for (const timing of [
    { transcriptionTiming: 'manual', summaryTiming: 'after-call' },
    { transcriptionTiming: 'manual', summaryTiming: 'manual' },
    { transcriptionTiming: 'live', summaryTiming: 'manual' },
  ] as const) test(`${timing.transcriptionTiming} transcription and ${timing.summaryTiming} summary in ${theme}`, async () => {
    const { app, page } = await launch()
    try {
      await page.evaluate(async ({ theme, timing }) => {
        await window.yogurt.settings.setTheme(theme)
        await window.yogurt.settings.setTranscriptionTiming(timing.transcriptionTiming)
        await window.yogurt.settings.setSummaryTiming(timing.summaryTiming)
      }, { theme, timing })
      await page.emulateMedia({ colorScheme: null })
      const id = await record(page)
      if (timing.transcriptionTiming === 'manual') {
        await expect(page.getByTestId('transcript-empty')).toContainText('You can transcribe this call when you are ready.')
        await expect(page.getByTestId('transcription-continue')).toHaveCount(0)
        await page.screenshot({ path: test.info().outputPath(`timing-transcribe-during-call-${theme}.png`), animations: 'disabled' })
        await page.getByTestId('chat-open').click()
        await expect(page.getByTestId('chat-input')).toHaveAccessibleDescription('Available when the transcript is ready.')
        await page.getByTestId('chat-close').click()
      } else {
        await page.getByTestId('note-transcript-toggle').click()
        await expect(page.getByTestId('transcript-line').first()).toBeVisible({ timeout: 20_000 })
      }
      await expect.poll(() => page.evaluate(async () => (await window.yogurt.widget.state())?.elapsedMs ?? 0), { timeout: 15_000 }).toBeGreaterThan(5000)
      await page.getByTestId('note-stop').click()
      if (timing.transcriptionTiming === 'manual') {
        const transcribe = page.getByRole('button', { name: 'Transcribe', exact: true })
        await expect(transcribe).toBeEnabled()
        expect(await page.evaluate(id => window.yogurt.transcript.get(id), id)).toHaveLength(0)
        expect((await page.evaluate(id => window.yogurt.notes.get(id), id)).status).toBe('idle')
        await page.screenshot({ path: test.info().outputPath(`timing-transcribe-after-stop-${theme}.png`), animations: 'disabled' })
        await transcribe.click()
      }
      await expect.poll(() => page.evaluate(id => window.yogurt.transcript.get(id), id), { timeout: 30_000 }).not.toHaveLength(0)
      if (timing.summaryTiming === 'manual') {
        await page.getByTestId('note-summary-tab').click()
        const generate = page.getByTestId('summary-manual').getByRole('button', { name: 'Generate summary', exact: true })
        await expect(generate).toBeEnabled()
        expect((await page.evaluate(id => window.yogurt.notes.get(id), id)).enhanced).toBeNull()
        await page.screenshot({ path: test.info().outputPath(`timing-summary-ready-${theme}.png`), animations: 'disabled' })
        await generate.click()
      }
      await expect(page.getByTestId('note-summary-tab')).toHaveAttribute('aria-selected', 'true')
      await expect(page.getByTestId('note-enhanced')).toHaveAttribute('data-status', 'done', { timeout: 30_000 })
      await expect(page.getByTestId('note-enhanced-editor')).not.toBeEmpty()
      if (timing.summaryTiming === 'manual') await page.screenshot({ path: test.info().outputPath(`timing-summary-written-${theme}.png`), animations: 'disabled' })
    } finally { await app.close() }
  })
}
