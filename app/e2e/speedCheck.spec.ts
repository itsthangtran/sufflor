import { _electron as electron, expect, test } from '@playwright/test'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const main = join(import.meta.dirname, '../out/main/index.js')
const launch = (env: Record<string, string>) => {
  const profile = mkdtempSync(join(tmpdir(), 'yogurt-e2e-'))
  return { profile, app: electron.launch({ args: [main], env: { ...process.env, YOGURT_FAKE: '1', YOGURT_USER_DATA: profile, ...env } }) }
}
const PARAKEET = 'ggml-parakeet-tdt-0.6b-v3-q8_0.bin'
test('@everywhere setup accepts Parakeet with Whisper Base without profiling Whisper', async () => {
  const { app: launching, profile } = launch({})
  const app = await launching
  try {
    const page = await app.firstWindow()
    await expect(page.getByTestId('home')).toBeVisible({ timeout: 15_000 })
    expect(existsSync(join(profile, 'speech-speed.json'))).toBe(false)
    expect(readFileSync(join(profile, 'models', 'asr', PARAKEET) + '.tested', 'utf8')).toBe('FAKE')
    expect(existsSync(join(profile, 'models', 'asr', 'ggml-base-q5_1.bin'))).toBe(true)
    // the bigger whisper comes only once a language Parakeet doesn't cover is wanted
    expect(existsSync(join(profile, 'models', 'asr', 'ggml-large-v3-turbo-q5_0.bin'))).toBe(false)
  } finally { await app.close() }
})

test('@everywhere the kill switch (YOGURT_ASR=whisper): a Mac gets turbo as before, and nothing of Parakeet', async () => {
  const { app: launching, profile } = launch({ YOGURT_ASR: 'whisper' })
  const app = await launching
  try {
    const page = await app.firstWindow()
    await expect(page.getByTestId('home')).toBeVisible({ timeout: 15_000 })
    expect(existsSync(join(profile, 'models', 'asr', 'ggml-large-v3-turbo-q5_0.bin'))).toBe(true)
    expect(existsSync(join(profile, 'models', 'asr', PARAKEET))).toBe(false)
  } finally { await app.close() }
})
