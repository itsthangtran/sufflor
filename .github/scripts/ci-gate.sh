#!/usr/bin/env bash
# Prints tested=true when CI can skip its heavy jobs: only docs changed, or (push to main) this exact tree
# already passed CI as a merged PR's head. Any API error prints tested=false, so everything runs.
# Env: R (owner/repo), EVENT, BASE and HEAD (commit SHAs), GH_TOKEN.
set -u

docs_only() {
  local files f
  # the compare API lists at most 300 files: more than that counts as code; a rename counts both of its paths
  files=$(gh api "repos/$R/compare/$BASE...$HEAD" --jq 'if (.files | length) >= 300 then error("too many files") else .files[] | .filename, (.previous_filename // empty) end') || return 1
  [ -n "$files" ] || return 1
  while IFS= read -r f; do
    case $f in docs/*|*.md|LICENSE|ios/*) ;; *) return 1 ;; esac
  done <<< "$files"
}

tree() { gh api "repos/$R/commits/$1" --jq .commit.tree.sha; }

# the same tree as a merged PR's head means that PR's CI already tested exactly this content
tested_on_pr() {
  local pr a b n
  pr=$(gh api "repos/$R/commits/$HEAD/pulls" --jq '[.[] | select(.merged_at)][0].head.sha // empty') && [ -n "$pr" ] || return 1
  a=$(tree "$pr") && b=$(tree "$HEAD") && [ "$a" = "$b" ] || return 1
  n=$(gh api "repos/$R/actions/workflows/ci.yml/runs?head_sha=$pr&event=pull_request&status=success" --jq .total_count) && [ "$n" -gt 0 ]
}

tested=false
case $EVENT in
  pull_request) docs_only && tested=true ;;
  push) { docs_only || tested_on_pr; } && tested=true ;;
esac
echo "tested=$tested"
