# Sufflor: agent context

Sufflor is a hard fork of [Yogurt](https://github.com/FrigadeHQ/yogurt) (FrigadeHQ/yogurt, MIT) for macOS. It is a local meeting recorder and note-taker built on Electron and TypeScript, with native helpers in Swift, Rust and C++, and it is adding a meeting agent on top. Sufflor owns its code: edit upstream files directly; there are no regular upstream merges. See [FORK.md](FORK.md) and [ADR-002](docs/decisions/ADR-002-hard-fork.md).

## Layout

| Path | What it holds |
|---|---|
| `app/src/main/` | Electron main process: capture, ASR pipeline (`asr/`), store, chat and Ask, MCP, tray, updates. The meeting agent goes in `agent/`; it drives the user's installed `omp` over RPC ([ADR-003](docs/decisions/ADR-003-agent-runtime.md)) |
| `app/src/renderer/`, `app/src/preload/` | React UI and its bridge (`window.yogurt`) |
| `app/src/engine/` | The local LLM worker |
| `app/src/shared/` | Code shared by main and renderer |
| `app/native/` | Native helpers: `yogurt-audio*` (capture), `yogurt-system`, `yogurt-mcp*`, `parakeet-server` |
| `app/test/` (Vitest), `app/e2e/` (Playwright) | Unit and end-to-end tests |
| `scripts/rebrand.mjs` | Rebrand script, rerun after cherry-picking from upstream |
| `docs/` | User help (`README.md`) and build guide (`building.md`); fork docs in `docs/fork/`, decisions in `docs/decisions/` |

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
SUFFLOR_LIVE_OMP=1 pnpm -C app exec vitest run test/agentOmp.live.test.ts test/agentReplay.live.test.ts   # real-model agent tests; need omp installed and logged in
cd app && YOGURT_SIGN_ID='Sufflor Local' YOGURT_NOTARIZE=0 sh scripts/release-mac.sh   # signed local Mac build
```

## Fork rules

- **macOS only.** Do not add or fix Windows, Linux or iOS behaviour. That code stays untouched until it is deleted; delete it when a change would otherwise have to keep it working.
- **Internal names stay Yogurt:** `YOGURT_*` env vars, `window.yogurt`, `@yogurt/*`, `app/native/yogurt-*`, identifiers such as `YogurtKit`. User-visible text says Sufflor.
- **New features live in their own folders** (the agent: `app/src/main/agent/` and a renderer folder), touching existing Yogurt code only where they plug in.
- **After cherry-picking from upstream, run `node scripts/rebrand.mjs`**: upstream code brings "Yogurt" text with it. The procedure is in `FORK.md`.
- **Fork docs that name Yogurt on purpose** live where the script does not look: `AGENTS.md`, `CLAUDE.md`, `docs/fork/`, `docs/decisions/`. Elsewhere, add `rebrand:keep` to the line.
- **Context files are ignored by `.gitignore`.** Add a new `AGENTS.md` or `CLAUDE.md` with `git add -f`; `app/test/noPlanDocs.test.ts` only allows the root ones.
- **Plans, specs and work notes are not tracked.** `app/test/noPlanDocs.test.ts` fails on `plans/*.md`, `specs/*.md` and `*-plan.md` files.
- **Keep README § Models and credits.** The CC BY 4.0 model credits are a licence obligation, and `app/test/voicesPass.test.ts` checks them.

## Testing

- Run `pnpm -r test` after **any** change, docs included: tests pin README and docs text.
- Run timing-sensitive tests at normal priority. Under a background-QoS or throttling wrapper, unit tests time out at 5 s and e2e motion specs fail.
- Locally, e2e on macOS 27 has 6 specs that also fail on upstream, caused by the environment: `agendaCard:6`, `approvedStudies:82`, `permissions:164`, `permissions:192`, `scrubMotion:6`, `widget:663`. Treat any other failure as real.
- CI: only `.github/workflows/ci.yml` is enabled on the fork. Hosted macOS arm64 runners are often unavailable. Its `gate` job (`.github/scripts/ci-gate.sh`) skips the heavy jobs when only docs, Markdown, `LICENSE` or `ios/` changed, and on a push to `main` whose tree a merged PR already passed; skipped jobs count as passed checks ([ADR-005](docs/decisions/ADR-005-ci-gate.md)).
- `main` is protected: changes go through a pull request whose branch is up to date and whose `ci` check (the CI summary job) passed; only admins can bypass. Run every `gh` command with `-R itsthangtran/sufflor` (gh otherwise picks `upstream`).

## Pitfalls

- The meeting agent needs Oh My Pi (`omp`) installed and logged in to a provider. It runs with the user's own `~/.omp` setup; never write to `~/.omp` from Sufflor or its tests (`omp` writing its own caches there is expected). Its read-only guarantee is the overlay Sufflor writes to `<Sufflor data>/agent/omp-readonly.yml`, which denies by name every tool that is not read-only: OMP runs subagents in `yolo` mode, so `--no-ui` alone does not stop them.
- Never extract files from `app.asar` into the working tree (`asar extract-file` writes to the cwd; it once overwrote `app/package.json`). Read to stdout: `node -e "process.stdout.write(require('@electron/asar').extractFile(ASAR, 'package.json'))"`.
- Local Mac builds must be signed with the self-signed `Sufflor Local` identity, not ad hoc. An ad-hoc signature changes on every build, so macOS drops the microphone and screen permissions. See [ADR-004](docs/decisions/ADR-004-local-signing.md).
- Sufflor and an installed Yogurt run side by side with separate data. Never touch `~/Library/Application Support/Yogurt`.
- The logo mark's ink is 90.17 of its 100 units wide; e2e specs check the insets. Change `MARK_FIT` in `app/src/shared/logo.ts` only together with `app/test/logo.test.ts`.

## Conventions

- Conventional commits, one change per commit, no AI attribution. See [CONTRIBUTING.md](CONTRIBUTING.md).
- Never force-push `main` or rewrite pushed history.
- Architecture: [docs/fork/architecture.md](docs/fork/architecture.md). Product requirements: [docs/fork/prd.md](docs/fork/prd.md). Decisions: [docs/decisions/](docs/decisions/).
