# Sufflor: agent context

Sufflor is a public fork of [Yogurt](https://github.com/FrigadeHQ/yogurt) (FrigadeHQ/yogurt, MIT). It is a local meeting recorder and note-taker built on Electron and TypeScript, with native helpers in Swift, Rust and C++. The fork keeps merging upstream and adds a meeting agent on top. Read [FORK.md](FORK.md) before changing anything that upstream owns.

## Layout

| Path | What it holds |
|---|---|
| `app/src/main/` | Electron main process: capture, ASR pipeline (`asr/`), store, chat and Ask, MCP, tray, updates |
| `app/src/renderer/`, `app/src/preload/` | React UI and its bridge (`window.yogurt`) |
| `app/src/engine/` | The local LLM worker |
| `app/src/shared/` | Code shared by main and renderer |
| `app/native/` | Native helpers: `yogurt-audio*` (capture), `yogurt-system`, `yogurt-mcp*`, `parakeet-server`. `sufflor-broker/` (fork-only, in development) |
| `app/test/` (Vitest), `app/e2e/` (Playwright) | Unit and end-to-end tests |
| `scripts/rebrand.mjs` | The fork's rebrand script and its rules |
| `docs/` | User help (`README.md`) and build guide (`building.md`) from upstream; fork docs in `docs/fork/`, decisions in `docs/decisions/` |

## Commands

Run from the repo root unless a `cd` is shown.

```sh
pnpm install --frozen-lockfile
pnpm -C app native                       # native helpers; first time and after they change
pnpm dev                                 # run from source; YOGURT_USER_DATA=/tmp/sufflor-dev keeps real data out
pnpm -r test                             # unit tests, all packages
pnpm --filter @yogurt/app typecheck
CI=1 pnpm -C app e2e                     # builds natives and app, then Playwright (several minutes)
node scripts/rebrand.mjs --check         # exit 0 = rebrand complete
node --test scripts/rebrand.test.mjs     # rebrand rule tests
cd app && YOGURT_SIGN_ID='Sufflor Local' YOGURT_NOTARIZE=0 sh scripts/release-mac.sh   # signed local Mac build
```

## Fork rules

- **Never hand-edit rebranded text in an upstream file.** Add a rule to `scripts/rebrand.mjs` (`RULES` for every file, `FILE_RULES` for one file), add a test to `scripts/rebrand.test.mjs`, then run the script. The next upstream merge would otherwise undo or conflict with the edit.
- **Internal names stay Yogurt:** `YOGURT_*` env vars, `window.yogurt`, `@yogurt/*`, `app/native/yogurt-*`, identifiers such as `YogurtKit`. Only user-visible text and identity are rebranded. See [ADR-002](docs/decisions/ADR-002-script-rebrand.md).
- **Every hand edit to an upstream file gets a row** in `FORK.md` § Seams. New Sufflor features go in their own modules (`app/native/sufflor-broker/`, `sufflor` folders) with a few named seams.
- **After every upstream merge, run `node scripts/rebrand.mjs`**, even after a clean merge: auto-merged files bring new "Yogurt" strings. The procedure is in `FORK.md`.
- **Fork docs that name Yogurt on purpose** live where the script does not look: `AGENTS.md`, `CLAUDE.md`, `docs/fork/`, `docs/decisions/`. Elsewhere, add `rebrand:keep` to the line.
- **Context files are ignored upstream.** Add a new `AGENTS.md` or `CLAUDE.md` with `git add -f` and list its path in the `noPlanDocs.test.ts` rule in `scripts/rebrand.mjs`.
- **Plans, specs and work notes are not tracked.** `app/test/noPlanDocs.test.ts` fails on `plans/*.md`, `specs/*.md` and `*-plan.md` files.
- **Keep README § Models and credits.** The CC BY 4.0 model credits are a licence obligation, and `app/test/voicesPass.test.ts` checks them.

## Testing

- Run `pnpm -r test` after **any** change, docs included: tests pin README and docs text.
- Run timing-sensitive tests at normal priority. Under a background-QoS or throttling wrapper, unit tests time out at 5 s and e2e motion specs fail.
- Locally, e2e on macOS 27 has 7 specs that also fail on `upstream/main`, caused by the environment: `agendaCard:6`, `approvedStudies:82`, `permissions:164`, `permissions:192`, `scrubMotion:6`, `widget:132`, `widget:663`. Treat any other failure as real.
- CI: only `.github/workflows/ci.yml` is enabled on the fork. Hosted macOS arm64 runners are often unavailable. CI skips pushes that change only docs or Markdown.

## Pitfalls

- Never extract files from `app.asar` into the working tree (`asar extract-file` writes to the cwd; it once overwrote `app/package.json`). Read to stdout: `node -e "process.stdout.write(require('@electron/asar').extractFile(ASAR, 'package.json'))"`.
- Local Mac builds must be signed with the self-signed `Sufflor Local` identity, not ad hoc. An ad-hoc signature changes on every build, so macOS drops the microphone and screen permissions. See [ADR-004](docs/decisions/ADR-004-local-signing.md).
- Sufflor and an installed Yogurt run side by side with separate data. Never touch `~/Library/Application Support/Yogurt`.
- The logo mark's ink is 90.17 of its 100 units wide; e2e specs check the insets. Change `MARK_FIT` in `app/src/shared/logo.ts` only together with `app/test/logo.test.ts`.

## Conventions

- Conventional commits, one change per commit, no AI attribution. See [CONTRIBUTING.md](CONTRIBUTING.md).
- Never force-push `main` or rewrite pushed history.
- Architecture: [docs/fork/architecture.md](docs/fork/architecture.md). Product requirements: [docs/fork/prd.md](docs/fork/prd.md). Decisions: [docs/decisions/](docs/decisions/).
