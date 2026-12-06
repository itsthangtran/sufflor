# Maintaining the Sufflor fork

Sufflor is a hard fork of [FrigadeHQ/yogurt](https://github.com/FrigadeHQ/yogurt) (remote `upstream`), for macOS only ([ADR-002](docs/decisions/ADR-002-hard-fork.md)). Upstream files are edited directly; there are no regular upstream merges.

## Identity

| What | Sufflor | Yogurt |
|---|---|---|
| Bundle id | `io.github.itsthangtran.sufflor` | `so.yogurt.app` |
| Helper ids | `io.github.itsthangtran.sufflor.{audio-helper,mac-helper,mcp}` | `so.yogurt.*` |
| Data dir | `~/Library/Application Support/Sufflor` | `…/Yogurt` |
| Bonjour type | `_sufflor._tcp` | `_yogurt._tcp` |
| Release feed | `itsthangtran/sufflor` (packaged name `sufflor`, so its own updater cache) | `FrigadeHQ/yogurt` |

Internal names stay Yogurt: `YOGURT_*` env vars, `window.yogurt` IPC, `@yogurt/*` packages, `app/native/yogurt-*` folders and binaries, crate names, and identifiers such as `YogurtKit` or `AboutYogurt`. Users never see them, and keeping them makes cherry-picks apply cleanly.

## Taking changes from upstream

The fork branched from upstream at `c2c379bf` (Yogurt 0.3.107). Take a later upstream change only when it is worth it:

```sh
git fetch upstream
git cherry-pick <sha>          # resolve conflicts by hand; Sufflor's side usually wins
node scripts/rebrand.mjs       # upstream code brings "Yogurt" text with it
node scripts/rebrand.mjs --check && pnpm -r test
```

## Rebrand script

- `node scripts/rebrand.mjs` rewrites the tracked text files in place; `--check` exits 1 and lists files still to rewrite; `--list` prints the file set.
- `RULES` apply to every line, except lines containing `rebrand:keep` (the README credit line). `FILE_RULES` add per-file rules, each with a case in `scripts/rebrand.test.mjs`.
- Excluded: `ios/`, `integrations/` except `integrations/mcp/tools.json` (generated from the app's MCP server, which a test compares), `patches/`, the lockfile, licenses, `THIRD_PARTY_NOTICES.md`, `Credits.html`, `catalog/licenses.json`, this file, the script itself, `AGENTS.md`, `CLAUDE.md`, `docs/fork/` and `docs/decisions/`.

## Art

The mark is a prompter's hood with three whisper dots. The tile is `#1F1B3A` with a white mark; colour tray icons and favicons use the app accent `#6F00FF` (`#B49AF5` on dark). The wordmark is "Sufflor" in Inter Bold (SIL OFL) outlines. `app/test/logo.test.ts` pins the art.

## Local builds

There is no Apple Developer ID, so there are no public releases; the release and announce workflows are disabled. Local builds use a self-signed `Sufflor Local` identity, which keeps macOS microphone and screen permissions across rebuilds ([ADR-004](docs/decisions/ADR-004-local-signing.md)):

1. Keychain Access → Certificate Assistant → Create a Certificate: name `Sufflor Local`, Self-Signed Root, Code Signing. Then open it → Trust → Code Signing: Always Trust.
2. Follow [Build an installer](docs/building.md#build-an-installer) for the signed app and DMG without a release feed.

## Known gaps

- Some unsupported desktop runtime and iOS code remains in the tree; only macOS has a supported desktop build, package and test path.
- `ios/` and `integrations/` keep the Yogurt name; the Yogurt iPhone companion does not pair, because the Bonjour type changed.
- Links derived from the website (the export credit host `github.com`, the menu's `/updates` and `/discord`) are dead until Sufflor has a site.
