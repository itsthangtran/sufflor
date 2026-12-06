import { openFromCorner } from './cornerNavigation'
import { _electron as electron, expect, test } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const main = join(import.meta.dirname, '../out/main/index.js')
const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')

function serve(): Promise<{ server: Server; base: string }> {
  const start = Date.now() + 30 * 60_000
  const feed = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nX-WR-CALNAME:Team calendar\r\nBEGIN:VEVENT\r\nUID:plan@example.com\r\nSUMMARY:Launch planning\r\nDTSTART:${stamp(start)}\r\nDTEND:${stamp(start + 30 * 60_000)}\r\nATTENDEE;CN=Dana Smith:mailto:dana@example.com\r\nDESCRIPTION:https://meet.google.com/abc-defg-hij\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`
  const server = createServer((req, res) => {
    if (req.url === '/cal.ics') { res.writeHead(200, { 'content-type': 'text/calendar' }); res.end(feed) } else { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<html>Sign in</html>') }
  })
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r({ server, base: `http://127.0.0.1:${(server.address() as { port: number }).port}` })))
}

test('@everywhere a Mac keeps its own calendar and can add a calendar link next to it (only "other": no Google or Outlook tabs)', async () => {
  const { server, base } = await serve()
  const app = await electron.launch({ args: [main], env: { ...process.env, YOGURT_FAKE: '1', YOGURT_USER_DATA: mkdtempSync(join(tmpdir(), 'yogurt-callink-mac-')) } })
  try {
    const page = await app.firstWindow()
    await expect(page.getByTestId('home')).toBeVisible({ timeout: 15_000 })
    await openFromCorner(page, 'settings-open', 'connections')
    const settings = page.getByTestId('calendar-settings')
    if (await settings.getByTestId('calendar-settings-toggle').getAttribute('aria-expanded') !== 'true') await settings.getByTestId('calendar-settings-toggle').click()
    await expect(settings.getByTestId('calendar-link-add')).toContainText('Add a calendar by link')
    await expect(settings.getByTestId('calendar-link-add')).toContainText("Calendars from the Mac's Calendar app appear above automatically.")
    await expect(settings.getByTestId('calendar-disconnect')).toHaveCount(0)
    await expect(settings.getByTestId('calendar-disconnect-all')).toHaveCount(0)
    const before = await settings.getByTestId('calendar-choice').count()
    await settings.getByTestId('calendar-link-add').click()
    const form = settings.getByTestId('calendar-link-form')
    await expect(form.getByRole('tab')).toHaveCount(0)
    await expect(form.getByTestId('calendar-link-input')).toBeFocused()
    await form.getByTestId('calendar-link-input').fill('not an address')
    await expect(form.getByTestId('calendar-link-connect')).toBeDisabled()
    await settings.getByRole('heading', { name: 'Calendars' }).click()
    await expect(form.getByTestId('calendar-link-error')).toBeVisible()
    await form.getByTestId('calendar-link-cancel').click()
    await expect(form).toBeHidden()
    await expect(settings.getByTestId('calendar-link-add')).toBeFocused()
    await settings.getByTestId('calendar-link-add').click()
    await expect(form.getByTestId('calendar-link-input')).toHaveValue('not an address')
    await form.getByTestId('calendar-link-input').press('Escape')
    await expect(form).toBeHidden()
    await expect(settings.getByTestId('calendar-link-add')).toBeFocused()
    await settings.getByTestId('calendar-link-add').click()
    await form.getByTestId('calendar-link-input').fill(`${base}/cal.ics`)
    await form.getByTestId('calendar-link-connect').click()
    await expect(settings.getByTestId('calendar-choice')).toHaveCount(before + 1)
    await expect(settings.getByTestId('calendar-choice').filter({ hasText: 'Team calendar' }).getByTestId('calendar-link-remove')).toBeVisible()
    // the Mac's own calendars have no Remove: they live in the Mac's Calendar app
    await expect(settings.getByTestId('calendar-link-remove')).toHaveCount(1)
  } finally { await app.close(); server.close() }
})

test('an unavailable source offers Retry without claiming the day is empty', async () => {
  const app = await electron.launch({ args: [join(import.meta.dirname, '../out/main/index.js')], env: {
    ...process.env, YOGURT_FAKE: '1', YOGURT_USER_DATA: mkdtempSync(join(tmpdir(), 'yogurt-feed-retry-')),
  } })
  try {
    const page = await app.firstWindow()
    const setUnavailable = (names: string[]) => app.evaluate(({ ipcMain }, unavailable) => {
      ipcMain.removeHandler('calendar:day')
      ipcMain.handle('calendar:day', () => ({ status: 'granted', events: [], unavailable }))
    }, names)
    await setUnavailable(['Team calendar'])
    await page.reload()
    const agenda = page.getByRole('complementary', { name: 'Agenda' })
    await expect(agenda.getByRole('alert')).toContainText('Team calendar')
    await expect(agenda.getByText('No meetings')).toHaveCount(0)
    await setUnavailable([])
    await agenda.getByRole('button', { name: 'Try again' }).click()
    await expect(agenda.getByText('No meetings')).toBeVisible()
    await expect(agenda.getByRole('alert')).toHaveCount(0)
  } finally { await app.close() }
})
