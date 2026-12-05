import { mkdirSync, mkdtempSync, realpathSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { parseProject } from '../src/main/agent/project'

const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'agent-project-')))
const a = join(base, 'a')
const b = join(base, 'b')
mkdirSync(a)
mkdirSync(b)
const md = (repos: string[], after = '') => `# P\n\n## Repos\n${repos.map((r) => `- ${r}`).join('\n')}\n${after}`

it('parses repositories in order', () => {
  expect(parseProject('P', md([b, a]), base)).toEqual({ project: { name: 'P', markdown: md([b, a]), repos: [b, a] } })
})

it('expands ~/ against home', () => {
  expect(parseProject('P', md(['~/a']), base)).toMatchObject({ project: { repos: [a] } })
})

it('names a missing folder', () => {
  expect(parseProject('P', md([join(base, 'nope')]), base)).toEqual({ error: `${join(base, 'nope')} is not a folder` })
})

it('rejects a relative path', () => {
  expect(parseProject('P', md(['a']), base)).toEqual({ error: 'a is not a folder' })
})

it('asks for a Repos section when there is none', () => {
  expect(parseProject('P', '# P\n\n## Purpose\n- x\n', base)).toEqual({ error: 'Add a "## Repos" section listing at least one repository folder' })
})

it('stops reading repositories at the next heading', () => {
  expect(parseProject('P', md([a], '\n## Glossary\n- Term: meaning\n'), base)).toMatchObject({ project: { repos: [a] } })
})

it('keeps a folder listed twice, once through a symlink, only once', () => {
  const link = join(base, 'link-a')
  symlinkSync(a, link)
  expect(parseProject('P', md([a, link]), base)).toMatchObject({ project: { repos: [a] } })
})
