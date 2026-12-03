#!/usr/bin/env node
// Rewrites Yogurt's user-visible identity to Sufflor; internal names (YOGURT_*, window.yogurt, @yogurt/*, native/yogurt-*) stay.
// Re-run after every upstream merge (see FORK.md). `--check` exits 1 if anything is left to rewrite, `--list` prints the file set.
import { execFileSync } from 'node:child_process'
import { lstatSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ID = 'io.github.itsthangtran.sufflor'

/** Applied in order to every line without `rebrand:keep`. */
export const RULES = [
  [/\bso\.yogurt\.app\b/g, ID],
  [/\bso\.yogurt\.([a-z][a-z-]*)/g, `${ID}.$1`],
  [/_yogurt(\\?)\._tcp/g, '_sufflor$1._tcp'],
  [/type: 'yogurt', protocol: 'tcp'/g, "type: 'sufflor', protocol: 'tcp'"],
  // (\\?) also rewrites the regex-escaped forms tests use, e.g. https:\/\/yogurt\.so
  [/https:(\\?)\/\1\/yogurt\1\.so\b/g, 'https:$1/$1/github$1.com$1/itsthangtran$1/sufflor'],
  [/(?<![\w/.\\])yogurt(\\?)\.so\b/g, 'github$1.com'],
  [/\bfrigadehq\/yogurt\b/gi, 'itsthangtran/sufflor'],
  // also after an escaped \n, and inflected forms in locales (Yogurtin, Yogurts); not identifiers like YogurtKit
  [/(?:\b|(?<=\\[ntr]))Yogurt(?![\p{Lu}\d_])/gu, 'Sufflor'],
]

/** Extra rules for one file, applied after RULES. */
export const FILE_RULES = {
  // the pinned UUID is hashed from the literal 'so.yogurt.app'
  'app/test/macUuid.test.ts': [[/io\.github\.itsthangtran\.sufflor(?!\.)/g, 'so.yogurt.app']],
  // the brand name changes where 'Sufflor needs a Mac…' sorts among the keys
  'app/test/osWords.test.ts': [[/\.toEqual\(MAC\)/g, '.toEqual([...MAC].sort())']],
  // the release feed, the updater cache dir (from the package name) and the copyright
  'app/electron-builder.yml': [
    [/^(\s*)owner: FrigadeHQ$/m, '$1owner: itsthangtran'],
    [/^(\s*)repo: yogurt$/m, '$1repo: sufflor'],
    [/^(\s+)name: yogurt$/m, '$1name: sufflor'],
    [/^copyright: Copyright © 2026 Frigade$/m, 'copyright: Copyright © 2026 Frigade; Sufflor contributors'],
  ],
  // the clone folder is named after the repo
  'docs/building.md': [[/^cd yogurt$/m, 'cd sufflor']],
  // NSIS appends \Sufflor to a chosen install folder whose path lacks the app name
  'app/scripts/windows-installer-check.py': [[/Yogurt(Test|Models)\b/g, 'Sufflor$1']],
}

const EXCLUDE = [
  // tools.json is generated from the app's MCP server, which is rebranded
  /^ios\//, /^integrations\/(?!mcp\/tools\.json$)/, /^patches\//, /^pnpm-lock\.yaml$/, /(^|\/)LICENSE$/, /^THIRD_PARTY_NOTICES\.md$/,
  /^app\/resources\/about\/Credits\.html$/, /^catalog\/licenses\.json$/, /^FORK\.md$/, /^scripts\/rebrand(\.test)?\.mjs$/,
]

const apply = (rules, text) => rules.reduce((s, [re, to]) => s.replace(re, to), text)

export const rebrandText = text => text.split('\n').map(line => line.includes('rebrand:keep') ? line : apply(RULES, line)).join('\n')

export const rebrandFile = (path, text) => {
  const out = rebrandText(text)
  return FILE_RULES[path] ? apply(FILE_RULES[path], out) : out
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

export function files() {
  return execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(path => {
    if (!path || EXCLUDE.some(re => re.test(path))) return false
    const full = join(root, path)
    if (!lstatSync(full, { throwIfNoEntry: false })?.isFile()) return false
    return !readFileSync(full).subarray(0, 8192).includes(0)
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2]
  const list = files()
  if (mode === '--list') { console.log(list.join('\n')); process.exit(0) }
  const changed = []
  for (const path of list) {
    const full = join(root, path)
    const text = readFileSync(full, 'utf8')
    const next = rebrandFile(path, text)
    if (next === text) continue
    changed.push(path)
    if (mode !== '--check') writeFileSync(full, next)
  }
  if (mode === '--check') {
    if (changed.length) { console.log(changed.join('\n')); process.exit(1) }
  } else console.log(`changed ${changed.length} files`)
}
