import { realpathSync, statSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import type { Project } from '../../shared/agent'

export const PROJECT_TEMPLATE = `# Project name

## Purpose
What this project is and what meetings about it decide.

## Glossary
- Term: what it means here

## Repos
- /absolute/path/to/repository
`

/** a project is one Markdown file; its repositories are the list items under "## Repos" */
export function parseProject(name: string, markdown: string, home: string): { project: Project } | { error: string } {
  const lines = markdown.split('\n')
  const at = lines.findIndex((l) => /^##\s+Repos\s*$/i.test(l))
  const repos: string[] = []
  if (at >= 0) {
    for (const l of lines.slice(at + 1)) {
      if (l.startsWith('#')) break
      const m = /^\s*[-*]\s+(.+?)\s*$/.exec(l)
      if (!m) continue
      const p = m[1].startsWith('~/') ? home + '/' + m[1].slice(2) : m[1]
      let dir = false
      try { dir = isAbsolute(p) && statSync(p).isDirectory() } catch { /* missing: reported below */ }
      if (!dir) return { error: `${p} is not a folder` }
      const real = realpathSync.native(p)
      if (!repos.includes(real)) repos.push(real)
    }
  }
  if (!repos.length) return { error: 'Add a "## Repos" section listing at least one repository folder' }
  return { project: { name, markdown, repos } }
}
