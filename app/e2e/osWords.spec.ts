import { openFromCorner } from './cornerNavigation'
import { _electron as electron, expect, test } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const main = join(import.meta.dirname, '../out/main/index.js')

test('first run and Settings use Mac wording', async () => {
  const app = await electron.launch({ args: [main], env: { ...process.env, YOGURT_FAKE: '1', YOGURT_FAKE_PERMISSIONS: 'granted', YOGURT_USER_DATA: mkdtempSync(join(tmpdir(), 'yogurt-e2e-')) } })
  try {
    const page = await app.firstWindow()
    await expect(page.getByText('Sufflor records calls without joining them and writes summaries on your computer afterward.')).toBeVisible({ timeout: 15_000 })
    await page.getByTestId('intro-next').click()
    await expect(page.getByTestId('home')).toBeVisible({ timeout: 15_000 })
    await openFromCorner(page, 'settings-open')
    await expect(page.getByTestId('settings-theme').locator('option[value="system"]')).toHaveText('Match my Mac')
    const visibility = page.getByTestId('settings-visibility')
    await expect(visibility).toHaveAccessibleName('Show Sufflor in')
    await expect(visibility.locator('option')).toHaveText(['Menu bar and Dock', 'Menu bar only', 'Dock only'])
    await expect(page.getByTestId('login-toggle')).toHaveAccessibleName('Open Sufflor when your Mac starts')
    await page.getByTestId('settings-nav-storage').click()
    await expect(page.getByTestId('settings').getByText('Sufflor stores your meetings, notes and audio on this computer.')).toBeVisible()
  } finally { await app.close() }
})
