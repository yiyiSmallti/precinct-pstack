---
name: test-strategy
description: "Pick the verification mix for a task before you verify it: which of end-to-end, TDD, contract, upgrade, concurrency, fault-injection, security, eval, property, golden, screenshot, benchmark and platform checks it needs, under the operator's test preference. Playbooks call it at their verify step; use it directly with /test-strategy."
disable-model-invocation: true
---

# Test strategy

Pick how to verify one task before you verify it. A judge answers fixed yes/no questions about the task. `scripts/decide.mjs` turns the answers and the operator's preference into a short list of checks. The list is the bar. Add nothing above it, and drop nothing from it without saying why.

## Steps

1. Write the task in one or two sentences, and the repo in one sentence: what it is and which test harnesses it already has.
2. Run `"${ALCOVE_NODE:-node}" <this skill's folder>/scripts/decide.mjs decide --task "<task>" --repo "<repo>"`.
   - It asks Jev when `TYPESAFE_API_KEY` is set and the workspace is not an Alcove organization workspace. Jev receives the task and repo text, nothing else.
   - Exit 2 or 3 means Jev is not available. Run `decide.mjs questions`, answer every question yourself about the task (judge the task, not the preference), write the answers to a JSON file in the system temp folder, and rerun with `--facts <file>`.
3. Put the result in the plan you show the operator: the profile and where it came from, the judge, the facts at 0.6 or above, and the picked checks. The operator corrects the list there.
4. Do each picked check on the real artifact. Each check's `do` line says what it means. Report the evidence per check.

## Preference

The operator's preference shifts the thresholds, never the facts.

| Profile | Meaning |
| --- | --- |
| `e2e-first` | End-to-end is the only mechanism when it can reach the behavior. An isolated test comes only when it cannot, and starts with a written list of the ways the unit can fail. |
| `tdd-first` | A failing local test first whenever a cheap seam exists. End-to-end for behavior that crosses a boundary. |
| `balanced` | The default. |

The script reads the first of these that exists:

1. `.agents/pstack.json` at the project root: `{ "testPreference": "e2e-first" }`.
2. A line `pstack-test-preference: e2e-first` in the operator's personal profile (`$ALCOVE_PERSONAL_HOME/AGENTS.md`).
3. `balanced`.

## Rules

- Prose-only changes get link checks, plus a blinded eval when a model reads the text.
- Low-risk work gets at most one check beyond static checks and the primary one. High-risk work gets at most three.
- The judge's answers vary a little between runs. A check near its threshold can come and go. That is why the list goes into the confirmed plan, not straight into work.
