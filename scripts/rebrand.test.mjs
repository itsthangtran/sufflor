import assert from 'node:assert/strict'
import { test } from 'node:test'
import { rebrandFile, rebrandText } from './rebrand.mjs'

test('about menu', () => {
  assert.equal(rebrandText("t('About Yogurt')"), "t('About Sufflor')")
  assert.equal(rebrandText("'Plan\\n\\nYogurt で録音'"), "'Plan\\n\\nSufflor で録音'")
  assert.equal(rebrandText('Yogurtin asetukset, Yogurts'), 'Sufflorin asetukset, Sufflors')
})

test('bundle ids', () => {
  assert.equal(rebrandText('so.yogurt.app'), 'io.github.itsthangtran.sufflor')
  assert.equal(rebrandText('so.yogurt.audio-helper'), 'io.github.itsthangtran.sufflor.audio-helper')
})

test('internals untouched', () => {
  const internal = 'window.yogurt.nav.go YOGURT_FAKE aboutYogurt AboutYogurt YogurtKit yogurt-audio @yogurt/app yogurt.db'
  assert.equal(rebrandText(internal), internal)
})

test('keep marker', () => {
  const credit = 'Sufflor is a fork of Yogurt <!-- rebrand:keep -->'
  assert.equal(rebrandText(credit), credit)
})

test('idempotent', () => {
  const sample = [
    "t('About Yogurt') so.yogurt.app so.yogurt.mcp _yogurt._tcp _yogurt\\._tcp",
    "type: 'yogurt', protocol: 'tcp' https://yogurt.so/x · yogurt.so FrigadeHQ/yogurt",
  ].join('\n')
  const once = rebrandText(sample)
  assert.notEqual(once, sample)
  assert.equal(rebrandText(once), once)
})

test('bonjour and urls', () => {
  assert.equal(rebrandText('_yogurt._tcp'), '_sufflor._tcp')
  assert.equal(rebrandText('_yogurt\\._tcp'), '_sufflor\\._tcp')
  assert.equal(rebrandText("type: 'yogurt', protocol: 'tcp'"), "type: 'sufflor', protocol: 'tcp'")
  assert.equal(rebrandText('https://yogurt.so/x'), 'https://github.com/itsthangtran/sufflor/x')
  assert.equal(rebrandText('· yogurt.so'), '· github.com')
  assert.equal(rebrandText('href="https:\\/\\/yogurt\\.so" · yogurt\\.so'), 'href="https:\\/\\/github\\.com\\/itsthangtran\\/sufflor" · github\\.com')
  assert.equal(rebrandText('FrigadeHQ/yogurt'), 'itsthangtran/sufflor')
})

test('electron-builder publish', () => {
  const yml = 'copyright: Copyright © 2026 Frigade\npublish:\n  owner: FrigadeHQ\n  repo: yogurt\nextraMetadata:\n  name: yogurt'
  const out = rebrandFile('app/electron-builder.yml', yml)
  assert.equal(out, 'copyright: Copyright © 2026 Frigade; Sufflor contributors\npublish:\n  owner: itsthangtran\n  repo: sufflor\nextraMetadata:\n  name: sufflor')
  assert.equal(rebrandFile('app/electron-builder.yml', out), out)
  assert.equal(rebrandFile('other.yml', yml), yml)
})
