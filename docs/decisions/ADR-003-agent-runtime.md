# ADR-003: Meeting agent runs on Oh My Pi over RPC, read-only by approval

- Status: Accepted; a spike must confirm the items under "Revisit when" before the agent is built on it
- Date: 2026-12-03, revised 2026-12-05
- Decider: project owner

## Context

The meeting agent ([requirements](../fork/prd.md)) watches the final transcript, sends scouts into the project's repositories and pushes suggestion cards with `file:line` sources. It needs several model providers chosen by role, and the owner wants it to use the same setup they already use with [Oh My Pi](https://github.com/can1357/oh-my-pi) (OMP): `models.yml` providers and roles, logins, rules, hooks and MCP servers. The agent must never edit files or run commands.

Two earlier designs were dropped:
- **A Rust broker over XPC.** It stalled on signing and certificates before producing a single suggestion.
- **The Claude Agent SDK.** It needs a Claude credential the owner cannot get, and it speaks only Anthropic's protocol.

OMP's own libraries (`@oh-my-pi/pi-ai`, `pi-agent-core`) cannot be embedded: they require Bun, ship TypeScript sources, and load a native addon, while Sufflor's main process runs Node inside Electron. OMP does have an RPC mode: newline-delimited JSON over stdio, with session events, subagent events and cancellation.

The proof of concept measured speech to suggestion at 9.7 s p50, almost all of it waiting for the provider, so a separate process costs little.

## Decision

- **Runtime:** for each recorded meeting, Electron main starts one `omp --mode rpc --no-ui --no-session` process. Its working directory is the project's first repository; the others are added with `--add-dir`. Each batch of final transcript lines is one `prompt` in that session. The code lives in `app/src/main/agent/`.
- **Providers, models, credentials:** owned by OMP (`~/.omp/agent/models.yml` and its credential store). Sufflor stores no token. The panel picks the main agent's model from OMP's `get_available_models`; scouts use the bundled `scout` agent and OMP's subagent defaults.
- **The owner's setup applies:** rules, hooks, user-level MCP servers and context files load as in normal OMP use. Project-level `.mcp.json` files inside the meeting's repositories do not (`mcp.enableProjectConfig: false`).
- **Read-only by name, written by Sufflor:** OMP runs with `--approval-mode always-ask` and an overlay `--config <Sufflor data>/agent/omp-readonly.yml` that Sufflor rewrites at every start. It:
  - allows `task` and the MCP tools the owner lists in `<Sufflor data>/agent/mcp-allow.txt` (empty by default);
  - denies by name every other tool the session offers that is not read-only: a fixed list (`edit`, `write`, `bash`, `eval`, `ast_edit`, `lsp`, `github`, …) plus any name found in `get_state`'s tool list at start, after which OMP is restarted once with the longer list;
  - sets `async.enabled: false`, so a scout finishes inside its turn.

  Names matter because OMP runs `task` subagents in `yolo` approval mode, where only an explicit `deny` holds; `--no-ui` refusal protects only the main agent.
- **Trace:** built from OMP's own events: `tool_execution_start` and `tool_execution_end`, plus `subagent_event` frames.
- **Stop:** ending a recording sends `abort`, closes stdin and ends the process; later results are dropped.

## Alternatives

- **Port to Node (Vercel AI SDK, a `models.yml`-style config).** Deferred: it rewrites the provider work OMP already does well. It is the path to take when Sufflor is shared with people who do not run OMP.
- **OMP with `--no-tools` and Sufflor's own read tools as host tools.** Rejected: it drops MCP, hooks and rules, which the owner wants.
- **A macOS sandbox around `omp`.** Rejected: fragile, and it does not limit MCP tools.
- **Claude Agent SDK, Rust broker.** See Context.

## Consequences

- Sufflor needs `omp` installed: it looks in `~/.bun/bin/omp`, then the login shell's `PATH`, and the panel can override the path. It checks the RPC protocol version in the `ready` frame.
- Reads are not confined to the project's repositories. A prompt injection can make the agent read any file the user can read. With shell and write tools refused, the content can reach the model provider, the allowlisted MCP tools, and any URL the `read` tool fetches (OMP treats public web reads as read tier, and no setting turns that off). This deliberately relaxes PRD §6.
- A tool added to OMP or an extension after a session starts is not denied until the next start.
- The read-only list lives in Sufflor's code. A new read-only OMP tool stays denied until it is added there; an unknown tool is never allowed by default.
- An OMP update can change the RPC protocol or its defaults. The spike's checks are kept as live tests, to rerun after updating OMP.

## Revisit when

A spike shows any of these:

1. Under the overlay, an `edit`, `write`, `bash` or `eval` call, or a non-allowlisted MCP tool, runs, in the main agent or in a `task` subagent.
2. `task` subagents cannot run, or their tool events do not stream over RPC.
3. Start-up plus one scout turn makes the speech-to-card target (15 s p50) unreachable, even with one long-lived process per meeting.
