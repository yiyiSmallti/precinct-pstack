#!/usr/bin/env bash
# Tiered check (docs/design.md 第 7 节方案 D): static checks every time; the real-dsh e2e only
# when the code that talks to dsh, the dsh version, or the e2e itself changed, or before a release.
#   ./check.sh [--release] [--base <git-ref>]
set -euo pipefail
root="$(cd "$(dirname "$0")" && pwd)"
cd "$root"
release=0
base=origin/main
while [[ $# -gt 0 ]]; do
  case "$1" in
    --release) release=1; shift ;;
    --base) base="$2"; shift 2 ;;
    *) echo 'usage: ./check.sh [--release] [--base <git-ref>]' >&2; exit 2 ;;
  esac
done

out="out/check-$(date +%Y%m%d-%H%M%S)"
./build.sh "$out/package"

reasons=()
[[ $release == 1 ]] && reasons+=('release')
if git rev-parse --verify -q "$base" >/dev/null; then
  changed=$( { git diff --name-only "$base"...HEAD; git diff --name-only HEAD; git ls-files --others --exclude-standard; } | sort -u)
else
  # No base to compare with (first commit, detached clone): treat everything as changed.
  changed=$(git ls-files; git ls-files --others --exclude-standard)
fi
while IFS= read -r file; do
  case "$file" in
    plugin/lib/*|plugin/package.json|plugin/cordis.patch.yml|e2e/driver.mjs|e2e/run.sh) reasons+=("changed $file") ;;
  esac
done <<< "$changed"

dsh="${PSTACK_E2E_DSH:-$(npm root -g)/@deepseek-ai/dsh/lib/bin.js}"
current=$(node "$dsh" --version 2>/dev/null || echo unknown)
recorded=$(sed -n 's/^- dsh version · `\(.*\)`$/\1/p' e2e/report/latest.md 2>/dev/null || true)
[[ "$current" != "$recorded" ]] && reasons+=("dsh $recorded → $current")

if [[ ${#reasons[@]} == 0 ]]; then
  echo "e2e: not required (static checks passed; last e2e ran on dsh $recorded)"
  exit 0
fi
printf 'e2e: required (%s)\n' "$(IFS=';'; echo "${reasons[*]}")"
PSTACK_E2E_DSH="$dsh" ./e2e/run.sh "$out/e2e"
