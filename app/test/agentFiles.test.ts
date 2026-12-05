import { mkdirSync, mkdtempSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import type { Card } from '../src/shared/agent'
import { allowPath, listProjects, projectName, readAllow, readCards, readProject, readState, writeCards, writeProject, writeState } from '../src/main/agent/files'

const dir = () => mkdtempSync(join(tmpdir(), 'agent-files-'))

it('round-trips and lists a project', () => {
  const u = dir()
  writeProject(u, 'Revenue app', '# R')
  expect(readProject(u, 'Revenue app')).toBe('# R')
  expect(listProjects(u)).toEqual(['Revenue app'])
})

it('accepts only plain project names', () => {
  expect(projectName('../x')).toBe(false)
  expect(projectName('')).toBe(false)
  expect(projectName('Revenue app')).toBe(true)
})

it('round-trips state readable only by the user', () => {
  const u = dir()
  writeState(u, { project: 'P', model: 'anthropic/x', ompPath: null })
  expect(readState(u)).toEqual({ project: 'P', model: 'anthropic/x', ompPath: null })
  expect(statSync(join(u, 'agent.json')).mode & 0o777).toBe(0o600)
})

it('reads a corrupt state file as empty', () => {
  const u = dir()
  writeFileSync(join(u, 'agent.json'), '{nope')
  expect(readState(u)).toEqual({ project: null, model: null, ompPath: null })
})

it('reads only MCP tool names from the allowlist', () => {
  const u = dir()
  writeFileSync(allowPath(u), '# comment\n\n  mcp__github_get_file  \nbash\nmcp__bad name\nmcp__x.y\n')
  expect(readAllow(u)).toEqual(['mcp__github_get_file', 'mcp__x.y'])
})

it('round-trips cards', () => {
  const u = dir()
  mkdirSync(join(u, 'meetings'))
  const cards = [{ id: 'c1', topic: 'T' }] as Card[]
  writeCards(u, 'm1', cards)
  expect(readCards(u, 'm1')).toEqual(cards)
  expect(readCards(u, 'm2')).toEqual([])
})
