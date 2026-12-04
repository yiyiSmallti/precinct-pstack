# pstack Index E2E

**PASS** · 2026-12-04T11:37:44.887Z

Artifacts: `out/check.OqRsYX/e2e`

- node: `v24.22.1`
- upstream: `dd030dda751effb4c09931ecf0179c138b1ffa58`
- index: `/Volumes/OpenClawSSD/Projects/precinct/precinct-index-p3/bin.js`
- indexSHA256: `27ca83607e0b04e0114b31fc8bce6c945c6b2d69bf80a7452415e1a4b29c3e4e`
- runtimeModules: `/private/tmp/alcove-proxy-deps/node_modules`
- tarball: `out/check.OqRsYX/e2e/package/precinct-pstack-0.1.0.tgz`
- tarballSHA256: `f47994980d081b02db1203e1adbb583490af9e2decb7d9269ae01ae573c6e9c3`
- package: `@precinct/pstack@0.1.0`
- initialize: `{"serverInfo":{"name":"precinct-index","version":"0.1.0"}}`

| Check | Status | Evidence |
| --- | --- | --- |
| runtime | PASS | index.stdin.jsonl / index.stdout.jsonl: initialize; Index bin SHA-256 in metadata |
| build | PASS | build.stdout.log; fresh tarball, pinned upstream and package reference checks |
| archive | PASS | archive.stdout.log: 52 skills, 19 playbooks, 2 agents, exact file bytes |
| manifest | PASS | package/package.json inside retained tarball; skills and agents only, no bundle/hooks/dependencies |
| catalog | PASS | 0 model-invocable skills listed, 52 user-only skills absent, on each of 16 real model requests |
| invocations | PASS | invocations.json: all 52 complete bodies and extracted resource bases |
| playbook | PASS | bug-fix-request-2.json |
| principle | PASS | bug-fix-request-3.json |
| agents | PASS | bug-fix-request-5.json (both brief reads in requests 4 and 5) |
| repro | PASS | calc.before.js; calc-before.stdout.log = 5 |
| edit | PASS | bug-fix-request-6.json / bug-fix-request-7.json; real Index read and edit results |
| fixed | PASS | calc.after.js; calc-after.stdout.log = 9 |
| strategy | PASS | strategy-request-2.json: Index read; strategy-questions/decide.stdout.log: extracted CLI exit 0; strategy.json |
| isolation | PASS | http.jsonl; allowlisted child env; exact request counts per scenario |
| final | PASS | index.stdout.jsonl: final messages and shutdown; index-exit.json: exit 0 |

Reproduce (use a new output directory):

```sh
PSTACK_E2E_INDEX_BIN=/absolute/path/to/index/bin.js \
ALCOVE_RUNTIME_MODULES=/absolute/path/to/runtime/node_modules \
  ./e2e/run.sh out/index-e2e
```

See FAILURE-MODES.md for the full mapping and removed dsh-only checks. This run verifies Index with a fake model; pi/codex and live model quality are outside this harness.
