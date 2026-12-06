# ADR-002: Hard fork of Yogurt, macOS only

- Status: Accepted
- Date: 2026-12-03, revised 2026-12-05
- Decider: project owner

## Context

Sufflor started as a soft fork: rebrand with a script, keep hand edits to a few listed seams, and merge upstream after every release. Upstream moves fast (715 commits in the 30 days before the fork). Sufflor is a proof of concept for one user on macOS, and it needs to change Yogurt's UI and add features freely, which a merge-driven fork forbids.

## Decision

- **Sufflor owns its code.** Upstream files are edited directly. There are no regular upstream merges; a fix or feature from upstream is cherry-picked when it is worth it.
- **macOS only.** CI, local builds and packaging support only macOS. Retire unsupported runtime and companion code separately so packaging changes do not obscure Mac runtime or data regressions.
- **The rebrand is done.** `scripts/rebrand.mjs` stays as a helper: run it after a cherry-pick, because upstream code brings "Yogurt" text with it.
- **Internal names stay Yogurt:** `YOGURT_*` environment variables, `window.yogurt`, `@yogurt/*` packages, `app/native/yogurt-*` helpers and code identifiers. Renaming them gives users nothing and makes every cherry-pick conflict.
- **New features live in their own folders** (for the agent: `app/src/main/agent/` and a renderer folder). That keeps them readable and testable, not mergeable.

## Alternatives

- **Soft fork with merges** (the previous decision). Rejected: it blocks UI changes, and the merge and rebrand rules cost more than they return for a single-user proof of concept.
- **Strip every unsupported platform in one change.** Rejected: separating packaging, desktop runtime and phone removal makes Mac regressions easier to isolate and revert.
- **A separate agent app that reads Yogurt over its MCP server.** Rejected: the user wants to change Yogurt's UI, and the suggestion panel belongs next to the transcript.

## Consequences

- Upstream fixes arrive only by hand. The longer Sufflor diverges, the harder cherry-picks get.
- Sufflor and an installed Yogurt still run side by side: bundle ids, data folders and MCP sockets differ.
- The iPhone companion is retired. Removing its sync features must not delete local meeting data or invalidate existing backups and incremental exports.
