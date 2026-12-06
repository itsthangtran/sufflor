# Build and run Sufflor locally

## You need

Build and test the desktop app on an Apple Silicon Mac.

- Node.js 24 and pnpm 10.7.0
- CMake
- Xcode with its command-line tools selected

## Run it

```sh
git clone https://github.com/itsthangtran/sufflor.git
cd sufflor
pnpm install --frozen-lockfile
pnpm -C app native   # builds the audio, system and transcription helpers (first time, and after they change)
pnpm dev             # opens Sufflor from source
```

The first run downloads the AI models, like the installed app.

- **Separate profile:** `YOGURT_USER_DATA=/tmp/yogurt-dev pnpm dev` keeps your real meetings out of it.
- **Without models:** `YOGURT_FAKE=1 pnpm dev` swaps in a fake transcriber, notes model and call audio, so the whole app runs in seconds.

## Test

```sh
pnpm -C app typecheck
pnpm -C app test   # unit tests
pnpm -C app e2e    # builds, then drives the app with Playwright in fake mode
```

## Build an installer

Create the `Sufflor Local` code-signing identity once using the [local signing instructions](../FORK.md#local-builds), then run from the repository root:

```sh
YOGURT_SIGN_ID='Sufflor Local' YOGURT_NOTARIZE=0 sh app/scripts/release-mac.sh
```

The signed app, DMG and ZIP land in `app/dist/`. This build has no update feed and does not publish anything.
