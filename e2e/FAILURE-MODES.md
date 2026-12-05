# pstack Index end-to-end failure coverage

Run with Node >=20, npm, Git, Bash and tar, a local upstream checkout pinned by
`upstream.json` at `.upstream`, and an installed Index runtime:

```sh
PSTACK_E2E_INDEX_BIN=/absolute/path/to/index/bin.js \
ALCOVE_RUNTIME_MODULES=/absolute/path/to/runtime/node_modules \
  ./e2e/run.sh out/index-e2e
```

`PSTACK_E2E_INDEX_BIN` is required; there is no sibling-checkout or global dsh
fallback. `ALCOVE_RUNTIME_MODULES` is optional when Index's own dependencies are
installed. The output directory must be new. Everything runs offline with a
loopback OpenAI-compatible model, disposable HOME and workspace, and fake keys.
The unchanged tarball built by `build.sh` is extracted and its declared skill
folders are passed to Index through `ALCOVE_PLUGIN_SKILL_DIRS`.

| Failure mode | Assertion in driver.mjs / evidence |
| --- | --- |
| Missing or wrong runtime selection | `runtime`: require explicit Index bin, record SHA-256 and `initialize` result; errors name the missing prerequisite. |
| Tarball loses skills, playbooks, agents or supporting files | `archive`: compare exact file inventory and bytes with staged skills/agents; require the upstream allowlist (52 skills, 19 playbooks, two agents), manifest and LICENSE. Keep archive listing and tarball with SHA-256. `build` also runs sync and reference checks. |
| Legacy bundle, incompatible host, dependencies or install hooks survive | `manifest`: require host `>=0.1.7`, `skillDirs: ["skills"]`, packaged agents, no dsh/main/exports/engines.dsh, lib/cordis entries, runtime dependencies or lifecycle hooks; also enforced by `scripts/check-package.mjs`. |
| A skill is hidden, duplicated, has a truncated description or wrong path; or a user-only skill leaks to the model | `catalog`: every model-invocable shipped skill's name, complete decoded description and extracted SKILL.md path occurs exactly once in the real model system prompt on every request; skills marked `disable-model-invocation` do not appear. A workspace skill is a positive control. |
| Explicit skill invocation loses its body or resource base | `invocations`: invoke every shipped `/name` in bounded batches and compare the complete skill body and extracted base in the model request. `invocations.json` maps each skill to evidence. |
| Relative playbook, principle or agent paths resolve against the workspace or are absent | `playbook`, `principle`, `agents`: resolve paths actually referenced by poteto-mode and no-comments against their advertised bases; Index's read tool must return the complete packaged text in the matching tool result on the next model request. Both agent briefs are checked. |
| A fake model claims success without a real file change | `repro`, `edit`, `fixed`: run add(7, 2) and require 5; Index reads and edits calc.js, returning the matching tool results; require exact changed file bytes and rerun the same command for 9. Keep before/after files and output. |
| test-strategy's packaged script is missing or cannot run | `strategy`: Index reads the complete extracted script; the driver executes its questions and decide commands in the same isolated workspace/environment with offline facts and e2e-first. Require exit 0, exact facts and expected static/e2e strategies. Keep CLI streams and strategy.json. No Jev/network required. Index bash is not used: macOS sandbox-exec cannot nest inside some CI/agent sandboxes. |
| Wrong model endpoint, real credentials or user config leak into the run | `isolation`: allowlisted child environment, disposable HOME/XDG dirs, no inherited provider keys or host/MCP config, exact loopback route and fake-key match, exact per-scenario request counts. HTTP metadata, request bodies and RPC trace are retained. |
| Tool failure or runtime termination is mistaken for success | `final`: require each scenario's assistant message, reject session errors and failed tool events, require shutdown acknowledgement and exit 0; RPC and process waits have timeouts and cleanup. |

Removed dsh-only checks: profile installation/bundle selection and engines.dsh
compatibility, Cordis registration/disposal, duplicate-registration guard,
headless title-generation overlay, and synthetic frontmatter variants for the
now-deleted bundle parser. Actual shipped frontmatter descriptions and bodies
are checked through Index. The old assertion that user-only pstack skills stay
out of the model catalog is kept, now against Index. No test imports Index's
implementation or mutates a different repository.

Every run writes report.md/report.json and traces to the requested directory;
the latest attempt is also recorded under e2e/report/. This is deterministic
package/protocol acceptance on Index, not a live-model quality evaluation or
pi/codex runtime acceptance.
