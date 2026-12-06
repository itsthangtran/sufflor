import { expect, it } from 'vitest'
import { relaunchOptions } from '../src/main/relaunch'

it('reopens the exact installed Mac bundle through Launch Services without inherited Electron arguments', () => {
  expect(relaunchOptions(true, '/Users/sam/My Apps/Sufflor.app/Contents/MacOS/Sufflor')).toEqual({ execPath: '/usr/bin/open', args: ['-n', '-a', '/Users/sam/My Apps/Sufflor.app'] })
})
it('leaves development relaunches to Electron', () => {
  expect(relaunchOptions(false, '/dev/Electron.app/Contents/MacOS/Electron')).toBeUndefined()
})
