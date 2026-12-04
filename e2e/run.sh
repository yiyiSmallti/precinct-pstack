#!/usr/bin/env bash
# Node >=20. PSTACK_E2E_INDEX_BIN must name Index's absolute bin.js path.
# ALCOVE_RUNTIME_MODULES may point at its externally installed dependencies.
set -euo pipefail
root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
exec node "$root/e2e/driver.mjs" "$@"
