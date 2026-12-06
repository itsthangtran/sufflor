import { expect, it } from 'vitest'
import { windowChrome } from '../src/main/windowChrome'

it('a Mac keeps its inset traffic lights and native glass, exactly as before', () => {
  expect(windowChrome(false)).toEqual({ titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 20 }, backgroundColor: '#FFFFFF', vibrancy: 'under-window', visualEffectState: 'active' })
  expect(windowChrome(true)).toMatchObject({ backgroundColor: '#1B1B1D' })
})
