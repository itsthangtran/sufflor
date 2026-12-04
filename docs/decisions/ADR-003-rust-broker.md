# ADR-003: TypeScript agent with a Rust capability broker

- Status: Accepted; implementation in progress
- Date: 2026-12-03
- Decider: project owner

## Context

The meeting agent in the [product requirements](../fork/prd.md) needs provider keys, network access to a chosen LLM provider, and read access to the repositories a user approves. Its inputs include model output and repository content, which are untrusted. The requirements put the app, not the agent, in charge of permissions, session separation and Stop.

The proof of concept measured where the time goes: speech to suggestion took 9.7 s at p50, almost all of it waiting for the LLM provider. Idle Yogurt uses 197 MB of memory. A rewrite of the shell in Rust (Tauri) or of the whole app would not change the latency, and it would end upstream merges.

## Decision

Keep the Electron and TypeScript fork. Add two new parts, each in its own module:

- **Rust broker** (`app/native/sufflor-broker`, macOS first). It holds the provider keys in the Keychain and is the only part that sends data out or reads repositories. It enforces the user's grant for the meeting epoch, repository scope (with realpath and symlink checks), Stop, and the redacted trace. Main talks to it over XPC, and each side checks the other's code signature.
- **TypeScript agent** in an Electron `utilityProcess`. It runs the agent loop and the provider request and response formats, and asks main for everything else.

## Alternatives

- **Tauri or a full Rust port.** Rejected: it does not help the measured bottleneck, and it gives up upstream merges.
- **Everything in TypeScript in main.** Rejected: any code in main could then reach the keys and the network, so grants would be a convention, not enforced.
- **Unix socket or inherited pipes for the broker.** Rejected in favour of XPC: they cannot prove which process sent a given message.
- **Oh My Pi or another agent runtime as a dependency.** Rejected: the app has to own permissions and trace links. Oh My Pi's split (a TypeScript agent with Rust native code) is the model followed here.

## Consequences

- macOS builds need Cargo and a pinned Rust toolchain. Windows and Linux keep Yogurt's behaviour until a broker exists for them.
- The agent can be changed without touching the security boundary, and the broker can be tested on its own.
- Upstream code is touched only at named seams (build scripts, signing, a main entry), each listed in `FORK.md`.
- The trust boundary does not protect against a compromised main process, signing key or OS.
