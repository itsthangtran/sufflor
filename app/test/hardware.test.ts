import { describe, expect, it } from 'vitest'
import { toHardware } from '../src/main/hardware'

const sys = { arch: 'arm64', cpuModel: 'Apple M2', totalRamBytes: 8_589_934_592, freeDiskGB: 123.456 }

describe('toHardware', () => {
  it('an Apple Silicon Mac shares memory with its graphics', () => {
    const hw = toHardware(sys)
    expect(hw).toMatchObject({ os: 'darwin', arch: 'arm64', cpuModel: 'Apple M2', gpu: { kind: 'unified', name: 'Apple M2' } })
  })
  it('an 8 GB Mac reports 8.6 GB (bytes / 1e9), a 6 GB one stays under 8', () => {
    expect(toHardware(sys).totalRamGB).toBe(8.6)
    expect(toHardware({ ...sys, totalRamBytes: 6e9 }).totalRamGB).toBe(6)
  })
  it('rounds free disk to one decimal', () => {
    expect(toHardware(sys).freeDiskGB).toBe(123.5)
  })
})
