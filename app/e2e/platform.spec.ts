import { openFromCorner } from './cornerNavigation'
import { _electron as electron, expect, test } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { backgroundPixel } from './backgroundPixel'

const main = join(import.meta.dirname, '../out/main/index.js')
const launch = () =>
  electron.launch({ args: [main], env: { ...process.env, YOGURT_FAKE: '1', YOGURT_USER_DATA: mkdtempSync(join(tmpdir(), 'yogurt-e2e-')) } })

test('@everywhere the search palette follows appearance and transparency preferences', async () => {
  const app = await launch()
  try {
    const page = await app.firstWindow()
    await page.getByTestId('search-open').click()
    const palette = page.getByTestId('search')
    const cdp = await page.context().newCDPSession(page)
    const defaults = { 'prefers-reduced-transparency': 'no-preference', 'prefers-contrast': 'no-preference', 'forced-colors': 'none' }
    const media = (changes: Record<string, string>) => cdp.send('Emulation.setEmulatedMedia', {
      features: Object.entries({ ...defaults, ...changes }).map(([name, value]) => ({ name, value })),
    })
    for (const [theme, tint] of [['light', .915], ['dark', .95]] as const) {
      await media({ 'prefers-color-scheme': theme })
      await expect(palette).toHaveCSS('backdrop-filter', /^blur\(22px\) saturate\((?:1\.065|106\.5%)\)$/)
      const [red, , , alpha] = await palette.evaluate(backgroundPixel)
      expect(Math.abs(red - (theme === 'light' ? 255 : 41))).toBeLessThanOrEqual(1)
      expect(Math.abs(alpha - 255 * tint)).toBeLessThanOrEqual(1)
    }
    for (const [name, value] of [['prefers-reduced-transparency', 'reduce'], ['prefers-contrast', 'more'], ['forced-colors', 'active']]) {
      await media({ [name]: value })
      await expect(palette).toHaveCSS('backdrop-filter', 'none')
      expect((await palette.evaluate(backgroundPixel))[3]).toBe(255)
    }
  } finally { await app.close() }
})

test('@everywhere a Mac keeps the agenda and every permission', async () => {
  const app = await launch()
  try {
    const page = await app.firstWindow()
    await expect(page.getByTestId('home')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByRole('complementary', { name: 'Agenda' })).toBeVisible()
    await openFromCorner(page, 'settings-open', 'recording')
    await expect(page.getByTestId('permission-row')).toHaveCount(3)
    await page.getByTestId('settings-nav-notifications').click()
    await expect(page.getByTestId('permission-row')).toHaveCount(1)
    await page.getByTestId('settings-nav-connections').click()
    await expect(page.getByTestId('permission-row')).toHaveCount(1)
    await expect(page.getByTestId('calendar-settings')).toBeVisible()
  } finally { await app.close() }
})
