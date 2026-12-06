import { expect, it } from 'vitest'
import { updatesOn } from '../src/main/updates'

const installed = { packaged: true, fake: false, profile: false, feed: true }

it('an installed Sufflor looks for new versions', () => {
  expect(updatesOn(installed)).toBe(true)
})

it('never while developing, testing, or on a separate profile', () => {
  expect(updatesOn({ ...installed, packaged: false })).toBe(false)
  expect(updatesOn({ ...installed, fake: true })).toBe(false)
  expect(updatesOn({ ...installed, profile: true })).toBe(false)
})

it('a local signed install without app-update.yml never starts the updater', () => {
  expect(updatesOn({ ...installed, feed: false })).toBe(false)
})
