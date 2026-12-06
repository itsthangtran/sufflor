import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

const config = readFileSync(join(__dirname, '../electron-builder.yml'), 'utf8')

it('declares the companion Bonjour service alongside its Local Network explanation', () => {
  expect(config).toContain('NSLocalNetworkUsageDescription:')
  expect(config).toMatch(/NSBonjourServices:\n      - _sufflor\._tcp\n/)
})

it('packages only the named macOS helpers, even if resources/bin contains stale files', () => {
  expect(config).toMatch(/- from: resources\/bin\n    to: bin\n    filter: \[yogurt-mac, yogurt-audio, yogurt-mcp, whisper-server, parakeet-server\]\n/)
  expect(config).not.toMatch(/^(win|nsis|linux):/m)
})

it('keeps the fixed arm64 Mac installer and update ZIP names', () => {
  expect(config).toContain('artifactName: Sufflor-mac-${arch}.${ext}')
  for (const target of ['dmg', 'zip']) expect(config).toContain(`- target: ${target}\n      arch: [arm64]`)
})

it('ships the compact and titled Mac tray templates at both display scales', () => {
  for (const scale of [1, 2]) {
    for (const [name, width] of [['tray', 22], ['tray-titled', 23]] as const) {
      const file = name + (scale === 2 ? '@2x' : '') + '.png'
      expect(config).toContain('"' + file + '"')
      const png = readFileSync(join(__dirname, '../resources', file))
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([width * scale, 22 * scale])
    }
  }
})

it('keeps the speed check clip used to try Parakeet', () => {
  expect(config.split(/^electronFuses:$/m)[0]).toContain('{ from: resources/speed, to: speed }')
})

it('rewrites the Mac executable UUID before signing', () => {
  expect(config).toMatch(/^afterPack: scripts\/after-pack\.cjs$/m)
})

it('unpacks the sherpa-onnx addon and keeps its Apple Silicon libraries', () => {
  const unpack = config.match(/^asarUnpack:\n((?:  .*\n)*)/m)?.[1] ?? ''
  expect(unpack).toContain('"**/node_modules/sherpa-onnx-node/**"')
  expect(unpack).toContain('"**/node_modules/sherpa-onnx-*/**"')
  const mac = config.match(/^mac:\n((?:  .*\n|\n)*)/m)?.[1] ?? ''
  const dropped = mac.match(/"!\*\*\/node_modules\/sherpa-onnx-\{([^}]+)\}\*\/\*\*"/)?.[1].split(',') ?? []
  expect(dropped).toEqual(expect.arrayContaining(['linux', 'win', 'darwin-x64']))
  for (const prefix of dropped) {
    expect('darwin-arm64'.startsWith(prefix)).toBe(false)
    expect('node'.startsWith(prefix)).toBe(false)
  }
})
