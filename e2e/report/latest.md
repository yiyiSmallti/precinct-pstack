# pstack dsh E2E

**PASS** · 2026-12-04T01:47:19.729Z

Artifacts directory · `out/check-20261203-174701/e2e`

- Node · `v24.22.1`
- dsh CLI · `~/node-v24.17.0-darwin-arm64/lib/node_modules/@deepseek-ai/dsh/lib/bin.js`
- dsh selection · `PSTACK_E2E_DSH override`
- dsh version · `0.2.2-rc.5`
- Upstream commit · `dd030dda751effb4c09931ecf0179c138b1ffa58`
- Upstream checkout · `dd030dda751effb4c09931ecf0179c138b1ffa58`
- Tarball · `out/check-20261203-174701/e2e/package/precinct-pstack-0.1.0.tgz`
- Package · `@precinct/pstack@0.1.0`
- engines.dsh · `>=0.2.1-rc.5 <0.3.0`
- Fake model · `http://127.0.0.1:62359`
- Model protocol · `OpenAI Chat Completions through the shipped llm-pi-ai provider`
- Profile adjustment · `Isolated headless profile uses the loopback provider; session-title-llm disabled`
- Reproduce · `TMPDIR=/tmp PSTACK_E2E_DSH="$HOME/node-v24.17.0-darwin-arm64/lib/node_modules/@deepseek-ai/dsh/lib/bin.js" ./e2e/run.sh "out/e2e-$(date +%Y%m%d-%H%M%S)"`

## Assertions

| Assertion | Status | Evidence |
| --- | --- | --- |
| Installed dsh version and executable | PASS |  |
| Fresh build and pinned upstream commit | PASS | build.stdout.log |
| Tarball contains 52 skills, 19 playbooks, both agents and package files | PASS | archive.stdout.log |
| Shipped headless profile accepted the tarball and engines.dsh | PASS | install-headless.stdout.log and profile-headless.package.json |
| Original add(7, 2) returns 5 | PASS | calc-before.stdout.log |
| Request 1 contains poteto-mode, its installed base, and its packaged instructions | PASS | bug-fix-request-1.json |
| Real skill tool and filesystem control visible, all 52 pstack names absent from the model catalog | PASS | Positive control and exact name checks on every model request |
| Request 2 contains the complete bug-fix playbook in the matching read result | PASS | bug-fix-request-2.json |
| Request 3 contains the complete root-cause principle in the matching read result | PASS | bug-fix-request-3.json |
| Request 4 contains the original calc.js in the matching read result | PASS | bug-fix-request-4.json |
| Request 5 contains the successful dsh edit result | PASS | bug-fix-request-5.json |
| Final answer printed and headless CLI exited 0 | PASS | bug-fix.stdout.log |
| Edited calc.js returns 9 from the same add(7, 2) command | PASS | calc.after.js and calc-after.stdout.log |
| All 52 packaged skills resolve through user slash invocation | PASS | registrations.json maps all 52 names to request artifacts |
| Five frontmatter name and description forms appear decoded in the model catalog | PASS | frontmatter-request-1.json (dsh normalizes catalog description whitespace) |
| Isolated home and project, fake credential, expected loopback model turns | PASS | 12 streamed requests; http.jsonl contains route and credential-match evidence |

Lifecycle disposal is outside this one-shot CLI check. The process exits and its temporary home is removed. Same-process registry cleanup would require a live unload or reload observation.
