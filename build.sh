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
node --input-type=module - "$destination" "$cache/pack.json" <<'NODE'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
const [destination, metadata] = process.argv.slice(2)
const [{ filename }] = JSON.parse(readFileSync(metadata, 'utf8'))
const tarball = path.join(destination, filename)
const entries = execFileSync('tar', ['-tzf', tarball], { encoding: 'utf8' }).split('\n')
if (!entries.includes('package/skills/poteto-mode/playbooks/bug-fix.md')) throw new Error('Tarball is missing the bug-fix playbook')
const pkg = JSON.parse(execFileSync('tar', ['-xOzf', tarball, 'package/package.json'], { encoding: 'utf8' }))
for (const hook of ['preinstall', 'install', 'postinstall', 'prepare']) {
  if (Object.hasOwn(pkg.scripts ?? {}, hook)) throw new Error(`Forbidden install lifecycle script: ${hook}`)
}
console.log(`Packed ${tarball}; playbook and install-script checks passed.`)
NODE
node "$root/scripts/check-package.mjs" "$destination/$(node -p 'require(process.argv[1])[0].filename' "$cache/pack.json")"
