import type { CatalogModel, Hardware } from '../src/types'

const m = (id: string, agentScore: number, chatScore: number, sizeGB: number, paramsB: number, activeParamsB: number, starter = false): CatalogModel => ({
  id, name: id, family: id.startsWith('gpt-oss') ? 'gpt-oss' : id.split('-')[0], license: 'Apache-2.0', agentScore, chatScore,
  contextMax: 32768, minAppVersion: '0.1.0', addedAt: '2026-10-01', starter,
  builds: [{ quant: 'Q4_K_M', url: `https://example.com/${id}.gguf`, sha256: 'a'.repeat(64), sizeGB, paramsB, activeParamsB }],
})

export const models: CatalogModel[] = [
  { ...m('qwen3-1.7b', 2, 3, 1.83, 1.7, 1.7), lastResort: true },
  m('gemma-4-e2b', 5, 5, 3.35, 5.1, 2.3),
  m('gemma-4-e4b', 7, 7, 5.15, 8, 4, true),
  { ...m('gemma-4-e4b-compact', 6, 6, 3.86, 8, 4), squeezedOf: 'gemma-4-e4b' },
  m('gpt-oss-20b', 6, 7, 12.11, 21, 3.6),
  { ...m('gemma-4-26b-a4b', 8, 8, 14.44, 26, 4), gpuOnly: true },
  { ...m('gemma-4-26b-a4b-compact', 5, 6, 9.66, 26, 4), squeezedOf: 'gemma-4-26b-a4b' },
  m('gpt-oss-120b', 9, 9, 63.39, 117, 5.1),
]

const hw = (cpuModel: string, totalRamGB: number): Hardware => ({
  os: 'darwin', arch: 'arm64', cpuModel, freeDiskGB: 500, totalRamGB, gpu: { kind: 'unified', name: cpuModel, vramGB: 0 },
})

export const machines = {
  // An 8, 16 or 24 GB Mac reports about 8.6, 17.2 or 25.8 GB (bytes / 1e9).
  mac8: hw('Apple M1', 8.6),
  m3air16: hw('Apple M3', 17.2),
  m1_16: hw('Apple M1', 16),
  m4pro24: hw('Apple M4 Pro', 25.8),
  m1max32: hw('Apple M1 Max', 32),
  m4max128: hw('Apple M4 Max', 128),
}
