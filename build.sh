#!/usr/bin/env bash
set -euo pipefail
if [[ $# != 1 ]]; then
  echo 'usage: ./build.sh <out-dir>' >&2
  exit 2
fi
root="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$1"
destination="$(cd "$1" && pwd)"
node "$root/scripts/sync.mjs" --check
cache="$(mktemp -d "${TMPDIR:-/tmp}/precinct-pstack-pack.XXXXXX")"
trap 'rm -rf "$cache"' EXIT
(cd "$root/plugin" && npm pack --ignore-scripts --cache "$cache" --pack-destination "$destination" --json) > "$cache/pack.json"
tarball="$destination/$(node -p 'require(process.argv[1])[0].filename' "$cache/pack.json")"
node "$root/scripts/check-package.mjs" "$tarball"
echo "Packed $tarball (skills, agent briefs and supporting resources; no runtime bundle)."
