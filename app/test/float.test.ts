import { describe, expect, it } from 'vitest'
import { floatOverFullScreen } from '../src/main/float'

describe('floating windows (widget, card)', () => {
  it('show over full-screen apps and keep Sufflor in the Dock', () => {
    const calls: unknown[][] = []
    floatOverFullScreen({ setAlwaysOnTop: (...a: unknown[]) => calls.push(['top', ...a]), setVisibleOnAllWorkspaces: (...a: unknown[]) => calls.push(['all', ...a]) })
    expect(calls).toEqual([
      ['top', true, 'floating'],
      // without skipTransformProcessType Electron turns the whole app into a menu-bar-only one and the Dock icon goes
      ['all', true, { visibleOnFullScreen: true, skipTransformProcessType: true }],
    ])
  })
})
