#!/usr/bin/env bash
# Static package checks always run. Index E2E runs whenever configured;
# release checks require it. CI without Index still validates the tarball.
#   ./check.sh [--release]
set -euo pipefail
root="$(cd "$(dirname "$0")" && pwd)"
cd "$root"
release=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --release) release=1; shift ;;
    *) echo 'usage: ./check.sh [--release]' >&2; exit 2 ;;
  esac
done

mkdir -p out
out="$(mktemp -d "$root/out/check.XXXXXX")"
./build.sh "$out/package"
if [[ -z "${PSTACK_E2E_INDEX_BIN:-}" ]]; then
  if [[ $release == 1 ]]; then
    echo 'e2e: required for release; set PSTACK_E2E_INDEX_BIN to the absolute path of Index bin.js.' >&2
    exit 1
  fi
  echo 'e2e: SKIP (PSTACK_E2E_INDEX_BIN is unset; static package checks passed). Set it to run Index E2E; --release requires it.'
  exit 0
fi
./e2e/run.sh "$out/e2e"
