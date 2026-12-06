# ADR-005: Keep a required macOS CI check with a docs-only fast path

- Status: Accepted
- Date: 2026-12-06
- Decider: project owner

## Context

The [CI workflow](../../.github/workflows/ci.yml) runs on pull requests and on pushes to `main`. Pull request CI tests a merge ref, not the PR head alone. A green PR run does not prove that the exact tree later pushed to `main` was tested.

## Decision

- The [gate](../../.github/scripts/ci-gate.sh) can skip macOS tests for documentation, license and `ios/` changes. The root README is excluded because the unit tests verify its model credits. If the comparison is unavailable or may be incomplete, run macOS CI.
- The `ci` summary is the only required check. It accepts successful macOS tests or a skip explicitly authorized by a successful gate. Individual matrix check names cannot be required because a skipped matrix is reported under its unexpanded name.
- The ruleset on `main` requires a pull request, an up-to-date branch and the `ci` check, and blocks force-pushes and deletion. Admins can bypass it, but a code push still runs macOS CI.

## Alternatives

- **Reuse passing PR runs for pushes to `main`.** Rejected: a green PR run tied to a PR head is not evidence of testing the tree actually pushed.
- **Drop the push trigger.** Rejected: code pushed by bypassing the ruleset would go untested.
- **A merge queue.** Not used: it is more machinery than one maintainer needs.
- **Path filters on the trigger.** Replaced: with a required check, a docs-only pull request would wait for checks that never start.

## Consequences

- Code merges run the macOS shards again on `main`; docs-only changes keep the fast path.
- When `main` moves, an open pull request must be updated, and its CI runs again.
- Renaming a matrix job does not affect the ruleset; renaming the `ci` job does.
