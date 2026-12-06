import { expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
// @ts-expect-error plain script, no types
import { refreshLatest, verifyLatestMac } from '../scripts/refresh-latest.mjs'

const sha = (b: Buffer) => createHash('sha512').update(b).digest('base64')

it('refreshes checksums and sizes after stapling, then verifies the files a release would publish', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'yogurt-latest-'))
  try {
    writeFileSync(join(dir, 'Sufflor-mac-arm64.zip'), 'zip')
    writeFileSync(join(dir, 'Sufflor-mac-arm64.dmg'), 'dmg, stapled')
    writeFileSync(join(dir, 'Sufflor-mac-arm64.dmg.blockmap'), 'dmg blockmap')
    writeFileSync(join(dir, 'Sufflor-mac-arm64.zip.blockmap'), 'zip blockmap')
    const yml = join(dir, 'latest-mac.yml')
    writeFileSync(yml, `version: 0.1.0
files:
  - url: Sufflor-mac-arm64.zip
    sha512: OLDZIP==
    size: 1
  - url: Sufflor-mac-arm64.dmg
    sha512: OLDDMG==
    size: 2
path: Sufflor-mac-arm64.zip
sha512: OLDZIP==
releaseDate: '2026-10-30T14:52:46.993Z'
`)
    refreshLatest(yml)
    expect(readFileSync(yml, 'utf8')).toBe(`version: 0.1.0
files:
  - url: Sufflor-mac-arm64.zip
    sha512: ${sha(Buffer.from('zip'))}
    size: 3
  - url: Sufflor-mac-arm64.dmg
    sha512: ${sha(Buffer.from('dmg, stapled'))}
    size: 12
path: Sufflor-mac-arm64.zip
sha512: ${sha(Buffer.from('zip'))}
releaseDate: '2026-10-30T14:52:46.993Z'
`)
    await verifyLatestMac(yml, '0.1.0')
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
