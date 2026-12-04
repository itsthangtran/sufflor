# Maintaining the Sufflor fork

Sufflor follows [FrigadeHQ/yogurt](https://github.com/FrigadeHQ/yogurt) (remote `upstream`). Everything a user sees is rebranded by `scripts/rebrand.mjs`; hand-written changes to upstream files are kept few and listed under Seams.

## Identity

| What | Sufflor | Yogurt |
|---|---|---|
| Bundle id | `io.github.itsthangtran.sufflor` | `so.yogurt.app` |
| Helper ids | `io.github.itsthangtran.sufflor.{audio-helper,mac-helper,mcp}` | `so.yogurt.*` |
| Data dir | `~/Library/Application Support/Sufflor` | `…/Yogurt` |
| Bonjour type | `_sufflor._tcp` | `_yogurt._tcp` |
| Release feed | `itsthangtran/sufflor` (packaged name `sufflor`, so its own updater cache) | `FrigadeHQ/yogurt` |

Internal names are kept on purpose so merges stay mechanical: `YOGURT_*` env vars, `window.yogurt` IPC, `@yogurt/*` packages, `app/native/yogurt-*` folders and binaries, crate names, and identifiers such as `YogurtKit` or `AboutYogurt`. Users never see them.

## Rebrand script

- `node scripts/rebrand.mjs` rewrites the tracked text files in place; `--check` exits 1 and lists files still to rewrite; `--list` prints the file set.
- `RULES` apply to every line, except lines containing `rebrand:keep` (the README credit line).
- `FILE_RULES` add per-file rules after `RULES`:
  - `app/electron-builder.yml`: publish owner/repo, `extraMetadata.name`, copyright.
  - `app/test/macUuid.test.ts`: puts back the literal `so.yogurt.app`, which its pinned UUID is hashed from.
  - `app/test/osWords.test.ts`: compares against `[...MAC].sort()`, because the brand name changes where its key sorts.
  - `docs/building.md`: the clone folder `cd sufflor`.
  - `app/scripts/windows-installer-check.py`: test folders `C:\SufflorTest`, `C:\SufflorModels`. The NSIS installer appends `\Sufflor` to a chosen folder whose path lacks the app name.
- Excluded: `ios/`, `integrations/` except `integrations/mcp/tools.json` (generated from the app's MCP server, which a test compares), `patches/`, the lockfile, licenses, `THIRD_PARTY_NOTICES.md`, `Credits.html`, `catalog/licenses.json`, this file and the script itself.
- New rule: add it with a case in `scripts/rebrand.test.mjs`, run `node --test scripts/rebrand.test.mjs`, then the script, then `pnpm -r test`.

## Upstream merge procedure

```sh
git fetch upstream
git switch -c merge-upstream-$(date +%Y%m%d)
git merge upstream/main
# a conflict in a file only the script touches:
git checkout --theirs <file>
# a conflict in binary art (png/icns):
git checkout --ours <file>
# always, even after a clean merge: auto-merged files bring new "Yogurt" lines too
node scripts/rebrand.mjs
git add -A && git commit -m "Merge upstream/main"   # "nothing to commit" after a clean merge the script left alone is fine
node scripts/rebrand.mjs --check && pnpm -r test
```

A conflict in a Seams file needs a hand merge. When upstream changes the logo tests or art, keep ours.

Drilled on 2026-12-03: the fork was recreated on `upstream/main~20` and merged with `upstream/main` using these steps. That produced 2 conflicts (`advertise.ts`, `ogg_opus.rs`), both resolved with `--theirs`, and the script rewrote 6 auto-merged files. The result was identical to `main`.

## Seams

| File | Why it differs from upstream |
|---|---|
| `AGENTS.md`, `CLAUDE.md`, `docs/fork/`, `docs/decisions/` | Fork-only agent context and docs. Upstream ignores `AGENTS.md` and `CLAUDE.md`, so they are added with `git add -f`. The script skips these paths, and a `FILE_RULES` entry exempts them in `app/test/noPlanDocs.test.ts`; another entry removes `docs/README.md`'s release and signing claims |
| `app/src/shared/logo.ts`, `app/src/renderer/src/components/Logo.tsx` | Sufflor mark and Inter Bold wordmark, lockup geometry |
| `app/test/logo.test.ts` | Pins the new art (hashes, fit, lockup) |
| `app/build/{icon,logo,wordmark}.svg`, `app/build/icon.png`, `app/build/icon.icns`, `app/build/icons/*.png` | App icon |
| `app/resources/tray*.png`, `app/src/renderer/public/{favicon,favicon-dark,prompt-icon-dark}.png` | Tray and window icons |
| `README.md` | Sufflor README. Keep **Models and credits**: the CC BY 4.0 model credits are a licence obligation, and `app/test/voicesPass.test.ts` checks the TitaNet line |
| `FORK.md`, `scripts/rebrand*.mjs` | Fork-only files |

Future Sufflor features belong in their own modules; every new hand edit to an upstream file gets a row here.

## Art

The mark is a prompter's hood with three whisper dots. The tile is `#1F1B3A` with a white mark; colour tray icons and favicons use the app accent `#6F00FF` (`#B49AF5` on dark). The wordmark is "Sufflor" in Inter Bold (SIL OFL) outlines.

## Local builds

There is no Apple Developer ID, so there are no public releases; the release, announce and preview workflows are disabled on the fork. Local builds use upstream's self-signed path with a `Sufflor Local` identity, which keeps macOS microphone and screen permissions across rebuilds:

1. Keychain Access → Certificate Assistant → Create a Certificate: name `Sufflor Local`, Self-Signed Root, Code Signing. Then open it → Trust → Code Signing: Always Trust.
2. `cd app && YOGURT_SIGN_ID='Sufflor Local' YOGURT_NOTARIZE=0 sh scripts/release-mac.sh` builds `app/dist/mac-arm64/Sufflor.app` and a DMG without a release feed.

## Not rebranded / known gaps

- `ios/` and `integrations/` keep the Yogurt name; the Yogurt iPhone companion no longer pairs, because the Bonjour type changed.
- Links derived from the website (the export credit host `github.com`, the menu's `/updates` and `/discord`) are dead until Sufflor has a site.
- `docs/building.md` § Release describes upstream's signed and notarized release pipeline, which the fork cannot run.
- Windows and Linux packaging is untested.
