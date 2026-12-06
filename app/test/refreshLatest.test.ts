import { expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
// @ts-expect-error plain script, no types
import { refreshLatest, verifyLatestMac } from '../scripts/refresh-latest.mjs'

const require = createRequire(import.meta.url)
const { buildBlockMap } = createRequire(require.resolve('electron-builder'))('app-builder-lib/out/targets/blockmap/blockmap')
const sha = (text: string) => createHash('sha512').update(text).digest('base64')

it('refreshes checksums and sizes after stapling, then verifies the files a release would publish', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'yogurt-latest-'))
  try {
    const zip = join(dir, 'Sufflor-mac-arm64.zip'), dmg = join(dir, 'Sufflor-mac-arm64.dmg')
    writeFileSync(zip, 'zip')
    writeFileSync(dmg, 'dmg, original')
    await buildBlockMap(zip, 'gzip', `${zip}.blockmap`)
    await buildBlockMap(dmg, 'gzip', `${dmg}.blockmap`)
    const staleMap = readFileSync(`${dmg}.blockmap`)
    const yml = join(dir, 'latest-mac.yml')
    writeFileSync(yml, `version: 0.1.0
files:
  - url: Sufflor-mac-arm64.zip
    sha512: ${sha('zip')}
    size: 3
  - url: Sufflor-mac-arm64.dmg
    sha512: ${sha('dmg, original')}
    size: 13
path: Sufflor-mac-arm64.zip
sha512: ${sha('zip')}
releaseDate: '2026-10-30T14:52:46.993Z'
`)
    writeFileSync(dmg, 'dmg, stapled')
    await refreshLatest(yml)
    await verifyLatestMac(yml, '0.1.0')
    const freshMap = readFileSync(`${dmg}.blockmap`)
    writeFileSync(`${dmg}.blockmap`, staleMap)
    await expect(verifyLatestMac(yml, '0.1.0')).rejects.toThrow(/blockmap does not match/)
    writeFileSync(`${dmg}.blockmap`, freshMap)
    const feed = readFileSync(yml, 'utf8')
    writeFileSync(yml, `${feed}files: []\n`)
    await expect(verifyLatestMac(yml, '0.1.0')).rejects.toThrow(/duplicated mapping key/)
    writeFileSync(yml, feed)
    await expect(verifyLatestMac(yml, '0.2.0')).rejects.toThrow(/does not match version/)
    writeFileSync(join(dir, 'Sufflor-mac-arm64.dmg'), 'dmg, changed')
    await expect(verifyLatestMac(yml, '0.1.0')).rejects.toThrow(/wrong checksum for Sufflor-mac-arm64\.dmg/)
    writeFileSync(join(dir, 'Sufflor-mac-arm64.dmg'), 'dmg, stapled')
    rmSync(join(dir, 'Sufflor-mac-arm64.zip.blockmap'))
    await expect(verifyLatestMac(yml, '0.1.0')).rejects.toThrow(/Sufflor-mac-arm64\.zip\.blockmap/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
