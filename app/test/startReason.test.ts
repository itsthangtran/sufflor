import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { AI_APP_ARG, startArgs, startReason } from '../src/main/startReason'

const env = {}

describe('why Sufflor started (#147)', () => {
  it('is an AI app when its yogurt-mcp says so', () => {
    expect(startReason({ argv: ['Sufflor', '--hidden', AI_APP_ARG], env })).toBe('ai-app')
    expect(startReason({ argv: ['Sufflor'], env: { YOGURT_STARTED_BY: 'ai-app' } })).toBe('ai-app')
  })
  it('keeps native login and a legacy hidden launch in the background', () => {
    expect(startReason({ argv: ['Sufflor'], env, openedAtLogin: true })).toBe('login')
    expect(startReason({ argv: ['Sufflor', '--hidden'], env })).toBe('login')
  })
  it('is the person for an ordinary launch', () => {
    expect(startReason({ argv: ['Sufflor'], env })).toBe('user')
    expect(startReason({ argv: ['Sufflor', '--allow-file-access-from-files'], env })).toBe('user')
  })
  it('logs the switches it was given, never a path', () => {
    expect(startArgs(['/Applications/Sufflor.app/Contents/MacOS/Sufflor', '--hidden', AI_APP_ARG, '/Users/sam/file.txt', '--x=/Users/sam/a'])).toBe(`--hidden ${AI_APP_ARG} --x`)
    expect(startArgs(['Sufflor'])).toBe('none')
  })
  it('is what the Swift yogurt-mcp helper passes when it starts Sufflor', () => {
    expect(readFileSync(join(__dirname, '../native/yogurt-mcp/main.swift'), 'utf8')).toContain(`"--hidden", "${AI_APP_ARG}"`)
  })
})
