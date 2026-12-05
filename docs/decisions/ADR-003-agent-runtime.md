# ADR-003: Meeting agent on the Claude Agent SDK, read-only by tool

- Status: Accepted; a spike must confirm the items under "Revisit when" before the agent is built on it
- Date: 2026-12-03, revised 2026-12-05
- Decider: project owner

## Context

The meeting agent ([requirements](../fork/prd.md)) watches the final transcript, sends scouts into the project's repositories and pushes suggestion cards with `file:line` sources. Its inputs (other people's speech, repository content, model output) are untrusted, so a prompt injection must not be able to read outside the approved repositories or send data anywhere but the model provider.

The first attempt put authority in a Rust broker reached over XPC, with code-signature checks on both sides. It stalled on signing, certificates and signed-build verification before the agent produced a single suggestion. The proof of concept also measured speech to suggestion at 9.7 s p50, almost all of it the model provider, so process architecture does not move latency.

## Decision

- **Runtime:** the Claude Agent SDK (`@anthropic-ai/claude-agent-sdk`) in Electron main, in its own module `app/src/main/agent/`. The SDK provides the agent loop, subagents (`agents` option), file tools, cancellation (`abortController`) and execution events, which the trace view uses.
- **Provider:** Claude only for the proof of concept. Authentication is the user's API key or, for personal use, a subscription token from `claude setup-token`, stored with Electron `safeStorage`.
- **Read-only by tool:** the agent gets only `Read`, `Grep` and `Glob`, auto-approved with `permissionMode: 'dontAsk'`; `Bash`, `Write`, `Edit`, `WebFetch` and `WebSearch` are disallowed. A permission hook also rejects any path whose realpath is outside the project's repositories. The SDK must not load the user's own Claude settings, skills, hooks or MCP servers.
- **Stop:** ending a recording aborts the meeting's agent work; results that arrive later are dropped.

## Alternatives

- **Rust broker over XPC** (the previous decision). Rejected: the infrastructure blocked any user value, and for a single-user app it guards against code running inside the app itself, which is not the threat. Tool-level limits block what prompt injection can actually reach.
- **Own agent loop over a provider API.** Rejected: it rewrites what the SDK already provides. It is the path to take if several providers become a requirement.
- **Headless CLI agents (`claude -p`, Codex) as scouts.** Rejected: one cold process per scout, output to parse, no parent-child events for the trace.
- **Several providers now.** Deferred: the requirements ask for a user-selected provider; the proof of concept accepts Claude only.

## Consequences

- Little agent code to write; quality work goes into prompts, batching and the UI.
- Sufflor is tied to Claude. Adding another provider means replacing the runtime inside `app/src/main/agent/`, including the event shape the trace is built from.
- Read limits depend on SDK configuration being right. A misconfiguration is a real hole, so tests attempt out-of-scope reads.
- If Sufflor is shared with other people or the agent gets write, shell or network tools, process or OS isolation has to be reconsidered.

## Revisit when

A spike in `pnpm dev` shows any of these:

1. `dontAsk` with the allowed tools and the path hook does not reject a read outside the repositories.
2. The SDK cannot be kept from loading the user's own Claude settings.
3. Start-up plus one scout turn makes the speech-to-card target (15 s p50) unreachable, even with one long-lived session per meeting.
