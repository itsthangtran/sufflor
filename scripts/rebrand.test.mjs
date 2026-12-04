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

test('fork context files pass the plan docs check', () => {
  const line = "const tracked = execFileSync('git', ['ls-files'], { cwd: `${__dirname}/../..`, encoding: 'utf8' }).split('\\n').filter(Boolean)"
  const out = rebrandFile('app/test/noPlanDocs.test.ts', line)
  const filter = eval(out.match(/\.filter\((\(p\) => .*\))\)$/)[1])
  assert.deepEqual(['AGENTS.md', 'CLAUDE.md', 'app/native/sufflor-broker/AGENTS.md', 'app/CLAUDE.md', 'plans/x.md', ''].filter(filter), ['app/CLAUDE.md', 'plans/x.md'])
  assert.equal(rebrandFile('app/test/noPlanDocs.test.ts', out), out)
})

test('help page drops release and signing claims', () => {
  const md = "Download Yogurt from [GitHub Releases](https://github.com/FrigadeHQ/yogurt/releases/latest). Every computer needs at least 8 GB of memory.\n- **Windows:** Run the `.exe` installer. It's signed by Frigade Inc."
  const out = rebrandFile('docs/README.md', md)
  assert.equal(out, "There are no Sufflor releases yet: build it with [Build and run locally](building.md), and the steps below apply to the app you build. Every computer needs at least 8 GB of memory.\n- **Windows:** Run the `.exe` installer.")
  assert.equal(rebrandFile('docs/README.md', out), out)
})
