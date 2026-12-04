# ADR-002: Rebrand with a script and keep internal names

- Status: Accepted
- Date: 2026-12-03
- Decider: project owner

## Context

Sufflor forks Yogurt to add a meeting agent while keeping upstream's capture, transcription and notes. Upstream moves fast: in the 30 days before the fork it landed 715 commits, and 209 of them touched lines containing "Yogurt". A fork that edits those lines by hand conflicts on most merges.

## Decision

`scripts/rebrand.mjs` rewrites only what users and the operating system see: the product name in text, bundle ids, the Bonjour service type, URLs, the release feed and the packaged name. It runs again after every upstream merge. A conflict in a file the script touches is resolved by taking upstream's side and rerunning the script.

Internal names stay as upstream wrote them: `YOGURT_*` environment variables, `window.yogurt`, `@yogurt/*` packages, `app/native/yogurt-*` helpers and code identifiers.

Lines and files that must keep "Yogurt" are excluded: licences and notices, credits, `FORK.md`, the fork's own docs, and lines marked `rebrand:keep`.

## Alternatives

- **Full rename, including internals.** Rejected: every upstream change to a helper, env var or package name would conflict, and native build paths would churn.
- **Hand edits listed in a patch file.** Rejected: hand edits do not pick up new "Yogurt" strings that upstream adds.

## Consequences

- An upstream merge takes minutes. A drill on 2026-12-03 merged 20 upstream commits: 2 conflicts, both resolved by taking upstream's side, and the result was identical to `main`.
- Logs, environment variables and the code base still say Yogurt.
- Site-derived links (upstream's website pages) have no fork equivalent; `FORK.md` lists them as known gaps.
- Text the rules cannot express gets a per-file rule (`FILE_RULES`) with a test, never a hand edit.
