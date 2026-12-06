import { _electron as electron, expect, test } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const main = join(import.meta.dirname, '../out/main/index.js')

test('Mac shortcuts match the keyboard labels and open their destinations', async () => {
  const app = await electron.launch({ args: [main], env: { ...process.env, YOGURT_FAKE: '1', YOGURT_USER_DATA: mkdtempSync(join(tmpdir(), 'yogurt-e2e-')) } })
  try {
    const page = await app.firstWindow()
    await expect(page.getByTestId('home')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByTestId('search-open')).toHaveAttribute('title', 'Search (⌘K)')
    await expect(page.getByTestId('sidebar-collapse')).toHaveAttribute('aria-keyshortcuts', 'Control+Meta+S')
    await page.keyboard.press('Meta+Slash')
    const help = page.getByTestId('shortcuts-dialog')
    await expect(help).toBeVisible()
    await expect(help).toContainText('⌘K')
    await expect(help).toContainText('⇧⌘C')
    await expect(help).toContainText('Hide Others')
    await page.keyboard.press('Escape')
    await expect(help).toHaveCount(0)
    await page.keyboard.press('Meta+k')
    await expect(page.getByTestId('search')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('search')).toHaveCount(0)
    await page.keyboard.press('Meta+2')
    await expect(page.getByTestId('nav-chat')).toHaveAttribute('aria-current', 'page')
    await page.keyboard.press('Control+Meta+s')
    await expect(page.getByTestId('sidebar-expand')).toBeVisible()
  } finally { await app.close() }
})
