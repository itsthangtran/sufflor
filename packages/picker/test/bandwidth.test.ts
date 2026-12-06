import { describe, expect, it } from 'vitest'
import { bandwidthGBs } from '../src/bandwidth'
import { machines } from './fixtures'

describe('bandwidthGBs', () => {
  it('knows Apple chips, longest match wins', () => {
    expect(bandwidthGBs(machines.m1_16)).toBe(68)
    expect(bandwidthGBs(machines.m1max32)).toBe(400)
    expect(bandwidthGBs(machines.m4max128)).toBe(546)
  })
  it('estimates bandwidth for unrecognized Apple chips', () => {
    expect(bandwidthGBs({ ...machines.mac8, cpuModel: 'New Apple chip', gpu: { ...machines.mac8.gpu, name: 'New Apple chip' } })).toBe(100)
  })
})
