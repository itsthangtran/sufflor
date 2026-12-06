# ADR-005: Skip CI for trees a merged pull request already passed, and protect main

- Status: Accepted
- Date: 2026-12-06
- Decider: project owner

## Context

CI (`.github/workflows/ci.yml`) runs on every pull request and on every push to `main`. A pull request run tests the PR merged with `main`. When the branch already contains `main`, the merge commit has exactly the tree that run tested, so the push run on `main` tested it again: four macOS shards and a Linux job, about 25 minutes, on runners that are often queued. Commits were also pushed straight to `main`, and only the push run tested those.

## Decision

- A `gate` job (`.github/scripts/ci-gate.sh`) runs first. The heavy jobs skip when only `docs/**`, `**/*.md`, `LICENSE` or `ios/**` changed, or when a push to `main` carries the tree of a merged pull request head whose CI passed. An API error runs everything.
- A `ci` job sums up the run and is the only required check: a matrix job skipped by its `if` reports under its unexpanded name.
- A ruleset on `main` requires a pull request, an up-to-date branch and the `ci` check, and blocks force-pushes and deletion. Admins can bypass it; a bypassing push matches no passed pull request head, so it runs everything.

## Alternatives

- **Drop the push trigger.** Rejected: pushes that bypass the ruleset would go untested.
- **A merge queue.** Not used: it is more machinery than one maintainer needs.
- **Path filters on the trigger.** Replaced: with a required check, a docs-only pull request would wait for checks that never start.

## Consequences

- Merging a pull request whose CI passed costs about a minute of CI on `main`.
- When `main` moves, an open pull request must be updated, and its CI runs again.
- Renaming a matrix job does not affect the ruleset; renaming the `ci` job does.
