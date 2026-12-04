# Sufflor architecture

Sufflor is Yogurt plus a fork layer, plus a meeting agent that is still being built. This page describes the boundaries between them, not individual functions. [FORK.md](../../FORK.md) owns the merge procedure and the list of seams.

## Yogurt core (upstream)

Yogurt records the microphone and the call audio on the user's computer, transcribes the meeting live, and writes notes with a local LLM. No bot joins the call, and audio stays on the device.

```mermaid
flowchart LR
  subgraph Native["Native helpers (app/native)"]
    Audio[yogurt-audio / -win / -linux<br/>mic and call audio]
    Sys[yogurt-system, yogurt-mac]
    Parakeet[parakeet-server, patched whisper]
    MCPH[yogurt-mcp, yogurt-mcp-relay]
  end
  subgraph Main["Electron main (app/src/main)"]
    Capture[capture.ts]
    ASR[asr/ pipeline<br/>Apple Speech, Parakeet, whisper]
    Store[store.ts<br/>SQLite]
    Chat[chat.ts, askAbout.ts]
    MCP[mcp server]
  end
  Engine[engine worker<br/>app/src/engine, local LLM]
  UI[Renderer<br/>React via window.yogurt]
  Audio --> Capture --> ASR --> Store
  Parakeet <--> ASR
  Store --> Chat <--> Engine
  Main <--> UI
  MCPH <--> MCP
```

- **Capture.** Platform helpers stream PCM to `capture.ts`. A missing or broken helper is a crash, not an exception in main.
- **ASR.** `asr/` runs the echo canceller and voice detection, then transcribes with Apple Speech, Parakeet or whisper depending on the platform and its measured speed. Live words go to the UI; final lines go to the store.
- **Notes and Ask.** `chat.ts` builds prompts from the transcript; the engine worker runs the local model. Ask answers cite transcript lines.
- **MCP.** A local MCP server, reached over a Unix socket (a named pipe on Windows), lets other AI apps on the computer read meetings.

## Fork layer

| Part | Where | Purpose |
|---|---|---|
| Identity | `scripts/rebrand.mjs` | Rewrites user-visible text, bundle ids, Bonjour type, URLs and the release feed on every run ([ADR-002](../decisions/ADR-002-script-rebrand.md)) |
| Art | `app/src/shared/logo.ts`, `app/build/`, `app/resources/tray*` | Sufflor mark and wordmark |
| Seams | `FORK.md` § Seams | Every hand edit to an upstream file |
| Local signing | `app/scripts/release-mac.sh` with `YOGURT_SIGN_ID='Sufflor Local'` | Stable code signature for local builds ([ADR-004](../decisions/ADR-004-local-signing.md)) |
| Agent context and docs | `AGENTS.md`, `docs/fork/`, `docs/decisions/` | Excluded from the rebrand |

Sufflor and Yogurt have different bundle ids, data folders (`~/Library/Application Support/Sufflor`), MCP sockets and Bonjour types, so both can run on the same Mac.

## Meeting agent (in development)

The [product requirements](prd.md) add a private meeting agent. It follows the discussion, searches approved repositories, suggests what to say with `file:line` evidence, and keeps a trace. [ADR-003](../decisions/ADR-003-rust-broker.md) records the split: authority sits in a Rust broker; orchestration sits in TypeScript.

```mermaid
flowchart LR
  UI[Foreground grant] --> Main[Electron main]
  ASR[Final transcript lines] --> Main
  Main <-->|MessagePort, requests only| Agent[TS agent<br/>utilityProcess]
  Main <-->|XPC, both peers' code signatures checked| Broker[Rust broker<br/>app/native/sufflor-broker]
  Broker --> Keys[macOS Keychain]
  Broker --> Repo[Approved repo roots]
  Broker --> Provider[Approved provider URL]
  Broker --> Trace[Redacted trace]
```

- **Trust boundary.** The broker holds the provider keys and is the only process that sends data out or reads repositories. It enforces the user's grant for each meeting epoch, so the agent and model output cannot widen access. Stop revokes the epoch, and the broker drops later results from it.
- **Agent.** The agent loop and the provider request and response formats stay in TypeScript, in a fixed `utilityProcess` that talks only to main.
- **Platform.** The broker is macOS-only for now. Windows and Linux keep Yogurt's behaviour.

## Measurements behind the design

These were measured in the proof of concept before the fork, on macOS 27 and Apple Silicon.

| Measurement | Value |
|---|---|
| Idle Yogurt memory, 5 processes | 197 MB RSS |
| `Yogurt.app` size | 438 MB |
| Speech to suggestion, p50, thin slice with a cloud LLM | 9.7 s, dominated by the LLM provider |

Rewriting the shell or the UI would not change the latency, which is why Sufflor keeps upstream's Electron app and puts new work in separate modules.
