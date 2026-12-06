#!/usr/bin/env bash
# Prints tested=true only for docs-only changes. An inconclusive comparison runs macOS CI.
# Env: R (owner/repo), EVENT, BASE and HEAD (commit SHAs), GH_TOKEN.
set -u

docs_only() {
  local docs
  # At the 300-file cap, the comparison could omit changes. Renames count both paths.
  docs=$(gh api "repos/$R/compare/$BASE...$HEAD" --jq '
    def doc_path: type == "string" and . != "README.md" and
      (startswith("docs/") or endswith(".md") or . == "LICENSE" or startswith("ios/"));
    .files | type == "array" and length > 0 and length < 300 and
      all(.[]; (.filename | doc_path) and
        (if .status == "renamed" or .previous_filename != null then .previous_filename | doc_path else true end))
  ') || return 1
  [ "$docs" = true ]
}

tested=false
case $EVENT in
  pull_request|push) docs_only && tested=true ;;
esac
echo "tested=$tested"
