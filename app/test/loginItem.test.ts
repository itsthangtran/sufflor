import { beforeEach, expect, it, vi } from 'vitest'

const native = vi.hoisted(() => ({ isPackaged: true, setLoginItemSettings: vi.fn(), getLoginItemSettings: vi.fn() }))
vi.mock('electron', () => ({ app: native }))
import { loginItemOn, openedAtLogin, setLoginItem, syncLoginItem } from '../src/main/loginItem'

beforeEach(() => {
  vi.resetAllMocks()
  native.isPackaged = true
})

it('does not register Electron during development, but reads the saved choice', () => {
  native.isPackaged = false
  setLoginItem(true)
  syncLoginItem(true)
  expect(loginItemOn(true)).toBe(true)
  expect(openedAtLogin()).toBe(false)
  expect(native.getLoginItemSettings).not.toHaveBeenCalled()
  expect(native.setLoginItemSettings).not.toHaveBeenCalled()
})

it('leaves approval to System Settings, but restores a missing login item the user enabled', () => {
  native.getLoginItemSettings.mockReturnValue({ status: 'requires-approval', openAtLogin: false })
  syncLoginItem(true)
  expect(loginItemOn(true)).toBe(false)
  expect(native.setLoginItemSettings).not.toHaveBeenCalled()

  native.getLoginItemSettings.mockReturnValue({ status: 'not-found', openAtLogin: false })
  syncLoginItem(true)
  expect(native.setLoginItemSettings).toHaveBeenCalledExactlyOnceWith({ openAtLogin: true })
})

it('reports when macOS opened the installed app at login', () => {
  native.getLoginItemSettings.mockReturnValue({ wasOpenedAtLogin: false })
  expect(openedAtLogin()).toBe(false)
  native.getLoginItemSettings.mockReturnValue({ wasOpenedAtLogin: true })
  expect(openedAtLogin()).toBe(true)
})
