import { beforeEach, expect, it, vi } from 'vitest'

const run = vi.fn(() => 'Daniel Brooks\n')
vi.mock('node:child_process', () => ({ execFileSync: run }))
const fresh = async () => { vi.resetModules(); return (await import('../src/main/user')).macFullName }
beforeEach(() => run.mockClear())

it('asks the Mac for the full name', async () => {
  expect((await fresh())()).toBe('Daniel Brooks')
  expect(run).toHaveBeenCalledWith('id', ['-F'], expect.anything())
})
