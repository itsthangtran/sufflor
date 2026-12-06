// Stapling changes the DMG after electron-builder writes the update feed and blockmap.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
// Use the pinned packager's blockmap format and the updater's YAML parser.
const { buildBlockMap } = createRequire(require.resolve('electron-builder'))('app-builder-lib/out/targets/blockmap/blockmap')
const { load, dump } = createRequire(require.resolve('electron-updater'))('js-yaml')
const dmg = 'Sufflor-mac-arm64.dmg', zip = 'Sufflor-mac-arm64.zip'

function readMacFeed(yml) {
  const feed = load(readFileSync(yml, 'utf8'))
  assert(feed?.path === zip, `latest-mac.yml must point to ${zip}`)
  assert(Array.isArray(feed.files), 'latest-mac.yml must contain a files list')
  assert.deepEqual(feed.files.map(file => file?.url).sort(), [dmg, zip], 'latest-mac.yml must list only the Mac DMG and ZIP')
  return feed
}

export async function refreshLatest(yml) {
  const feed = readMacFeed(yml)
  const file = join(dirname(yml), dmg)
  Object.assign(feed.files.find(entry => entry.url === dmg), await buildBlockMap(file, 'gzip', `${file}.blockmap`))
  writeFileSync(yml, dump(feed))
}

// The disabled release route verifies the final files before uploading them.
export async function verifyLatestMac(yml, version) {
  const feed = readMacFeed(yml)
  assert(version && feed.version === version, `latest-mac.yml does not match version ${version}`)
  const scratch = mkdtempSync(join(tmpdir(), 'sufflor-blockmap-'))
  const expected = join(scratch, 'expected.blockmap')
  try {
    for (const { url, size, sha512 } of feed.files) {
      const file = join(dirname(yml), url)
      const map = readFileSync(`${file}.blockmap`)
      const actual = await buildBlockMap(file, 'gzip', expected)
      assert(actual.size > 0 && size === actual.size, `latest-mac.yml has the wrong size for ${url}`)
      assert(sha512 === actual.sha512, `latest-mac.yml has the wrong checksum for ${url}`)
      assert(map.equals(readFileSync(expected)), `${url}.blockmap does not match the artifact`)
      if (url === zip) assert(feed.sha512 === sha512, 'latest-mac.yml has the wrong ZIP checksum')
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , yml, option, version] = process.argv
  if (option === '--verify-mac') await verifyLatestMac(yml, version)
  else await refreshLatest(yml)
}
