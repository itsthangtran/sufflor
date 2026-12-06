// Stapling the notarization ticket onto the disk image changes the file after electron-builder wrote latest-mac.yml:
// this writes each file's sha512 and size again, so installed copies can check what they download.
// node scripts/refresh-latest.mjs dist/latest-mac.yml
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createReadStream, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export function refreshLatest(yml) {
  const dir = dirname(yml)
  const sha = (name) => createHash('sha512').update(readFileSync(join(dir, name))).digest('base64')
  const lines = readFileSync(yml, 'utf8').split('\n')
  let file = null
  const out = lines.map((line) => {
    const url = /^\s*- url: (.+)$/.exec(line) ?? /^path: (.+)$/.exec(line)
    if (url) { file = url[1].trim(); return line }
    const hash = /^(\s*)sha512: /.exec(line)
    if (hash && file) return `${hash[1]}sha512: ${sha(file)}`
    const size = /^(\s*)size: /.exec(line)
    if (size && file) return `${size[1]}size: ${statSync(join(dir, file)).size}`
    return line
  })
  writeFileSync(yml, out.join('\n'))
}

// The disabled release route validates electron-builder's generated Mac manifest after notarization.
export async function verifyLatestMac(yml, version) {
  const dir = dirname(yml)
  const dmg = 'Sufflor-mac-arm64.dmg', zip = 'Sufflor-mac-arm64.zip'
  const text = readFileSync(yml, 'utf8')
  const field = (source, pattern, label) => {
    const matches = Array.from(source.matchAll(pattern))
    assert(matches.length === 1, `latest-mac.yml must contain one ${label}`)
    return matches[0][1]
  }
  assert(version && field(text, /^version: (.+)$/gm, 'version') === version, `latest-mac.yml does not match version ${version}`)
  assert(field(text, /^path: (.+)$/gm, 'path') === zip, `latest-mac.yml must point to ${zip}`)
  const files = field(text, /^files:\n((?: +[^\n]+\n)+)/gm, 'files list')
  const entries = Array.from(files.matchAll(/^  - url: (.+)\n((?:    [^\n]+\n)+)/gm))
  assert(entries.map(([entry]) => entry).join('') === files, 'latest-mac.yml has an invalid files list')
  assert.deepEqual(entries.map(([, name]) => name).sort(), [dmg, zip], 'latest-mac.yml must list only the Mac DMG and ZIP')
  for (const [, name, info] of entries) {
    const file = join(dir, name)
    const stat = statSync(file)
    assert(stat.isFile() && stat.size > 0, `${name} is missing or empty`)
    const blockmap = statSync(`${file}.blockmap`)
    assert(blockmap.isFile() && blockmap.size > 0, `${name}.blockmap is missing or empty`)
    assert(field(info, /^    size: (\d+)$/gm, `${name} size`) === String(stat.size), `latest-mac.yml has the wrong size for ${name}`)
    const hash = createHash('sha512')
    for await (const chunk of createReadStream(file)) hash.update(chunk)
    const sha512 = hash.digest('base64')
    assert(field(info, /^    sha512: (.+)$/gm, `${name} checksum`) === sha512, `latest-mac.yml has the wrong checksum for ${name}`)
    if (name === zip) assert(field(text, /^sha512: (.+)$/gm, 'ZIP checksum') === sha512, 'latest-mac.yml has the wrong ZIP checksum')
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , yml, option, version] = process.argv
  if (option === '--verify-mac') await verifyLatestMac(yml, version)
  else refreshLatest(yml)
}
