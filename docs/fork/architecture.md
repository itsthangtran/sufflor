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

## Meeting agent

The [product requirements](prd.md) add a private meeting agent. It follows the discussion, sends read-only scouts into the project's repositories, and pushes suggestion cards with `file:line` sources and a trace of what it did. [ADR-003](../decisions/ADR-003-agent-runtime.md) records the runtime: the user's installed Oh My Pi (`omp`) over RPC, read-only by approval.

```mermaid
flowchart LR
  ASR[ASR final lines] --> Runner
  Replay[Replay of a fixture transcript<br/>development and tests] -.-> Runner
  Ctx[Project context.md<br/>purpose, glossary, repos] --> Runner
  subgraph Main["app/src/main/agent"]
    Runner[Batch lines, cards, Stop]
  end
  Runner -->|JSONL prompt over stdin| OMP[omp --mode rpc --no-ui<br/>+ read-only overlay]
  OMP -->|session and subagent events| Runner
  OMP --> Providers[Providers and roles<br/>from ~/.omp/agent/models.yml]
  OMP --> Repos[(Project repositories)]
  OMP --> MCP[Allowlisted MCP tools]
  OMP -. refused .-> Denied[edit, write, bash, eval]
  Runner -->|cards + sessions| UI[Agent tab: prompts,<br/>live rows, session pane]
  Stop[Recording stops] -->|abort, end process| OMP
```

- **Input.** The agent reads only final lines of the meeting being recorded, in batches, plus the Markdown context of the meeting's folder. Live words are not sent. A turn starts right after a line ending in a question mark, otherwise after 2 s without a new line, and at most 5 s after the first waiting line.
- **Runtime.** One `omp --mode rpc` process per recorded meeting, using the user's own OMP setup: providers, model roles, logins, rules, hooks and MCP servers. Sufflor stores no credentials. The main agent runs on `anthropic/claude-sonnet-5-5` unless Settings → Agent picks another model ([ADR-003](../decisions/ADR-003-agent-runtime.md) has the spike timings).
- **Folders.** A folder is the agent's project: its page has an Agent context (Purpose, Glossary, Repos) stored in the database. A meeting pins one folder the first time the agent needs it: the folder it was recorded in, the only folder of the meeting that has a context, or the one picked in the Agent tab. A pinned meeting keeps its folder when it is moved. Settings → Agent holds the omp path, the model and the MCP tools the agent may call, shared by every meeting. Project files from before folders held the context (`<Sufflor data>/projects/*.md`) are no longer read; Settings → Agent, and the Agent tab while no folder has a context, list them until they are moved out.
- **Limits.**
  - Sufflor writes the overlay `<Sufflor data>/agent/omp-readonly.yml` at every start. It denies by name every tool that is not read-only, allows `task` and the MCP tools listed in `<Sufflor data>/agent/mcp-allow.txt` (Settings → Agent writes it), and turns off background jobs. Names matter: OMP runs subagents in `yolo` mode, where only explicit denies hold.
  - A `toolInterceptor` rule in the overlay blocks every MCP tool that is not allowed, on every call and in subagents too, so a tool from a server that joins after the start-up check cannot run. When the owner allows MCP tools, the overlay also sets `tools.commands: false`: otherwise omp offers MCP tools only as `bash` commands, which stay denied. Allowed MCP tools need omp 19.4.1 or newer, which added the interceptor; on an older omp Sufflor allows none.
  - Reads are not confined to the project's repositories, and `read` can fetch public URLs.
- **Stop.** Ending the recording aborts the turn and ends the process; late results are dropped.
- **Sessions.** Each turn keeps the main agent's session and each scout's, rebuilt from OMP's message events (`message_end`, `subagent_event`), not from model prose. They are saved with the card, with text cut to 8000 characters.
- **Brief.** Before a meeting, the user pastes the agenda into the Agent tab and clicks Prepare. A separate read-only `omp` turn, which may use scouts because it is not time-critical, researches each topic and writes `<Sufflor data>/meetings/<id>/agent-brief.md`: facts with `path:line`, likely questions with a spoken answer, and what the code does not show. Every citation is checked against the folder's repositories; one that does not resolve becomes `(unverified)`. The brief is editable in the tab and goes into the live agent's first prompt, so questions on the agenda are answered without tools.
- **Partial answers.** When the agent knows part of the answer but must check the rest, it writes an `ANSWER` line mid-turn. The card shows it as a partial answer that says plainly what is still being checked; the turn's final answer completes the same card.
- **Context.** After each turn Sufflor reads the session's context size (`get_state`). Past 80,000 tokens it opens a fresh `omp` session in the background and moves the next turn to it; that turn's prompt carries the project, the brief, each card's answer with its sources, and the last 10 lines. OMP's own auto-compaction stays on only as a safety net, because it summarizes inside a turn and delays the next answer.
- **Agent tab.** The note has an Agent tab next to Transcript and My notes; it opens when recording starts and a folder has an agent context. The tab shows the meeting's folder, with a picker when the meeting has none. The main agent answers from the folder's context and what it found earlier when that is enough. Otherwise it first writes an INTENT line, which the tab shows at once as a checking card: what was asked and a holding sentence. It then searches the repositories itself with `grep`, `find` and `read` rather than starting a scout, and its answer fills in the same card with an English line to say. Under each card, rows like OMP's show the main agent and any scout; a click opens that session in a pane on the right, live while the turn runs. A card can be rated Useful or Wrong; `app/scripts/agent-latency.mjs` reports the useful share and the latency of both stages.
- **Failure.** A slow or failed agent, or a missing `omp`, never blocks the transcript.
- **Replay.** `YOGURT_AGENT_REPLAY=<fixture.json>` feeds a fixture transcript instead of speech; with `YOGURT_FAKE=1`, `YOGURT_AGENT_FAKE_FRAMES=<omp-frames.json>` replays recorded OMP frames instead of starting `omp`. Card latency is real only at replay speed 1; do not measure a sped-up replay's log.

## Measurements behind the design

Measured in the proof of concept before the fork, on macOS 27 and Apple Silicon.

| Measurement | Value |
|---|---|
| Idle Yogurt memory, 5 processes | 197 MB RSS |
| `Yogurt.app` size | 438 MB |
| Speech to suggestion, p50, thin slice with a cloud LLM | 9.7 s, dominated by the LLM provider |

The provider dominates latency, which is why Sufflor keeps upstream's Electron app and spends no effort on process architecture.

The agent prompter, measured with the live revenue replay at speed 1 (`agentReplay.live`, Sonnet main agent, 2026-12-05):

| Lookup | Checking card, p50 | Answer, p50 |
|---|---|---|
| A scout subagent searches | 3.8 s | 23.4 s |
| The main agent searches with `grep`, `find` and `read` (two runs) | 4.2 s, 3.6 s | 6.6 s, 7.1 s |

The scout turn took most of the answer time, so the main agent now searches itself. A follow-up answered from earlier findings takes about 4–5 s.

A 45-minute meeting with an agenda (`agentLong.live`, 151 lines, 29 questions, speed 1, 2026-12-05):

| Run | Answer p50 per 10 minutes | On agenda, p50 | Off agenda, p50 | Largest context | Compactions |
|---|---|---|---|---|---|
| No brief, one session | 6.4, 6.7, 8.4, 9.4, 8.8 s | – | – | 123k tokens | 0 |
| Brief (prepared in 82 s), fresh session past 80k tokens | 5.2, 5.3, 4.6, 4.2, 3.5 s | 4.5 s | 6.3 s | 80k tokens | 0 |

Without a brief, answers slowed down as the context grew, although it stayed far below the 1M-token window. Moving to a fresh session at 80k tokens keeps late answers as fast as early ones.
