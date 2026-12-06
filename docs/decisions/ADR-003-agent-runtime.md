# ADR-003: Meeting agent runs on Oh My Pi over RPC, read-only by approval

- Status: Accepted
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
- **Providers, models, credentials:** owned by OMP (`~/.omp/agent/models.yml` and its credential store). Sufflor stores no token. The panel picks the main agent's model from OMP's `get_available_models`. Until the owner picks one, Sufflor passes `--model anthropic/claude-sonnet-5-5`, not OMP's default, which is slower here (see Spike result). Scouts use the bundled `scout` agent and OMP's subagent defaults.
- **The owner's setup applies:** rules, hooks, user-level MCP servers and context files load as in normal OMP use. Project-level `.mcp.json` files inside the meeting's repositories do not (`mcp.enableProjectConfig: false`).
- **Read-only by name, written by Sufflor:** OMP runs with `--approval-mode always-ask` and an overlay `--config <Sufflor data>/agent/omp-readonly.yml` that Sufflor rewrites at every start. It:
  - allows `task` and the MCP tools the owner lists in `<Sufflor data>/agent/mcp-allow.txt` (empty by default; Settings → Agent writes it);
  - denies by name every other tool the session offers that is not read-only: a fixed list (`edit`, `write`, `bash`, `eval`, `ast_edit`, `lsp`, `github`, …) plus any name found in `get_state`'s tool list at start, after which OMP is restarted once with the longer list;
  - sets `async.enabled: false`, so a scout finishes inside its turn;
  - blocks every MCP tool that is not allowed with a `toolInterceptor` rule, which omp checks on every call, in yolo subagents too, so a tool from a server that joins after the start-up check stays blocked. An MCP tool that first shows up at the restart therefore does not fail the start; it is denied by name from the next start on. When the owner allows MCP tools the overlay also sets `tools.commands: false`; without it omp 19 offers MCP tools only as `bash` commands, which stay denied. Allowed MCP tools need omp 19.4.1 or newer (found 2026-12-06).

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

## Spike result (2026-12-05)

omp 19.4.4, macOS 27.2.1. Tools outside the read-only list were refused in the main agent and in a task subagent; at start, no tools had to be denied beyond the fixed list. MCP: no `mcp__context7_query_docs` call ran in the main agent or in a subagent. Even 20 s after start, `get_state` lists no MCP tools in the RPC session. Subagent tool events streamed over RPC and ended before `prompt_result`. Later finding (omp 19.4.5): the MCP tools were loaded, but only as `bash` commands. With `tools.commands: false`, a server that connects late adds tools that no name-based deny covers, and a yolo subagent ran one. The interceptor rule blocked those tools in the main agent and in a subagent, while an allowed MCP tool ran in both.

Start-up took about 0.35 s. One scout turn took:

|Main model|Run 1|Run 2|Run 3|
|---|---|---|---|
|`claude-opus-5-5`|22.5 s|19.4 s|16.9 s|
|`claude-sonnet-5-5`|14.2 s|14.0 s|14.5 s|
|`claude-haiku-5-5`|13.5 s|14.0 s|14.9 s|

The scout subagent (three `claude-haiku-5-5` calls) takes about 9 s of every turn, whatever the main model is. The spike gate was 12 s; the owner raised it to 15 s and chose Sonnet as the default main model, which gives better answers than Haiku at the same speed. With the 5 s batch window, speech to card is expected to be about 19 s, above the 15 s p50 target; phase 6 of the PoC measures it in a real meeting.

Recorded frames are in `app/test/fixtures/agent/omp-frames.json`. The secret scan matches `sk-` only at a word start, because OMP temp names such as `omp-task-<hex>` contain `sk-`; local temp paths are replaced with `<TMP>`.
