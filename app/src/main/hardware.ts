import os from 'node:os'
import type { Hardware } from '@yogurt/picker'
import { realDeps } from './downloader'

export type SysInfo = { arch: string; cpuModel: string; totalRamBytes: number; freeDiskGB: number }

export function toHardware(sys: SysInfo): Hardware {
  return {
    os: 'darwin',
    arch: sys.arch,
    cpuModel: sys.cpuModel,
    totalRamGB: Math.round((sys.totalRamBytes / 1e9) * 10) / 10,
    freeDiskGB: Math.round(sys.freeDiskGB * 10) / 10,
    gpu: { kind: 'unified', name: sys.cpuModel, vramGB: 0 },
  }
}

export async function readSysInfo(diskDir: string): Promise<SysInfo> {
  return {
    arch: process.arch,
    cpuModel: os.cpus()[0]?.model ?? 'unknown',
    totalRamBytes: os.totalmem(),
    freeDiskGB: await realDeps.freeDiskGB(diskDir),
  }
}
