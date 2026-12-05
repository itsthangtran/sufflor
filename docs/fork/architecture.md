# Sufflor architecture

Sufflor is Yogurt's app, hard-forked for macOS ([ADR-002](../decisions/ADR-002-hard-fork.md)), plus a meeting agent that is being built. This page describes the boundaries, not individual functions.

## Yogurt core

Yogurt records the microphone and the call audio on the user's computer, transcribes the meeting live, and writes notes with a local LLM. No bot joins the call, and audio stays on the device.

```mermaid
flowchart LR
  subgraph Native["Native helpers (app/native)"]
    Audio[yogurt-audio<br/>mic and call audio]
    Sys[yogurt-system, yogurt-mac]
    Parakeet[parakeet-server, patched whisper]
    MCPH[yogurt-mcp, yogurt-mcp-relay]
  end
  subgraph Main["Electron main (app/src/main)"]
    Capture[capture.ts]
    ASR[asr/ pipeline<br/>Apple Speech live, Parakeet or whisper final]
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
- **ASR.** `asr/` runs the echo canceller and voice detection. Apple Speech supplies live words to the UI; Parakeet or whisper produces the final lines saved to the store ([ADR-001](../decisions/ADR-001-asr.md)).
- **Notes and Ask.** `chat.ts` builds prompts from the transcript; the engine worker runs the local model. Ask answers cite transcript lines.
- **MCP.** A local MCP server, reached over a Unix socket, lets other AI apps on the computer read meetings.

## Fork layer

| Part | Where | Purpose |
|---|---|---|
| Identity | `scripts/rebrand.mjs` | User-visible name, bundle ids, Bonjour type, URLs, release feed; rerun after a cherry-pick |
| Art | `app/src/shared/logo.ts`, `app/build/`, `app/resources/tray*` | Sufflor mark and wordmark |
| Local signing | `app/scripts/release-mac.sh` with `YOGURT_SIGN_ID='Sufflor Local'` | Stable code signature for local builds ([ADR-004](../decisions/ADR-004-local-signing.md)) |
| Agent context and docs | `AGENTS.md`, `docs/fork/`, `docs/decisions/` | Excluded from the rebrand |

Sufflor and Yogurt have different bundle ids, data folders, MCP sockets and Bonjour types, so both can run on the same Mac.

## Meeting agent (in development)

The [product requirements](prd.md) add a private meeting agent. It follows the discussion, sends read-only scouts into the project's repositories, and pushes suggestion cards with `file:line` sources and a trace of what it did. [ADR-003](../decisions/ADR-003-agent-runtime.md) records the runtime: the Claude Agent SDK, read-only by tool.

```mermaid
flowchart LR
  ASR[ASR final lines] --> Agent
  Replay[Replay of a fixture transcript<br/>development and tests] -.-> Agent
  Ctx[Project context.md<br/>purpose, glossary, repos] --> Agent
  subgraph Agent["app/src/main/agent"]
    Batch[Batch new lines] --> Lead[Main agent<br/>no card, new card or update]
    Lead -->|Agent tool| Scout[Scout subagent<br/>Read, Grep, Glob only]
  end
  Scout --> Repos[(Project repositories)]
  Lead -->|cards + SDK events| UI[Suggestion panel<br/>and per-card trace]
  Stop[Recording stops] -->|abort| Agent
```

- **Input.** The agent reads only final lines of the meeting being recorded, in batches, plus the project's Markdown context. Live words are not sent.
- **Limits.** Tools are limited to `Read`, `Grep` and `Glob`; a permission hook rejects paths whose realpath is outside the project's repositories; the user's own Claude settings are not loaded. The only network destination is Claude.
- **Stop.** Ending the recording aborts the meeting's agent work; late results are dropped.
- **Trace.** The per-card trace is built from the SDK's own execution events, not from model prose.
- **Failure.** A slow or failed agent never blocks the transcript.

## Measurements behind the design

Measured in the proof of concept before the fork, on macOS 27 and Apple Silicon.

| Measurement | Value |
|---|---|
| Idle Yogurt memory, 5 processes | 197 MB RSS |
| `Yogurt.app` size | 438 MB |
| Speech to suggestion, p50, thin slice with a cloud LLM | 9.7 s, dominated by the LLM provider |

The provider dominates latency, which is why Sufflor keeps upstream's Electron app and spends no effort on process architecture.
