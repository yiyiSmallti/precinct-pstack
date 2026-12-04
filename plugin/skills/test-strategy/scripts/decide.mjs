#!/usr/bin/env node
// Picks the verification mix for one task. A judge answers fixed questions about the task's facts
// (Jev when allowed, otherwise the session model); the mix and the operator's preference live here, in code.
//
//   decide.mjs questions
//   decide.mjs decide --task <text> --repo <text> [--facts <file.json>] [--profile e2e-first|tdd-first|balanced]
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

const N = (instructions) => ({ type: 'noul', instructions })
export const QUESTIONS = {
  cheap_local_path: N('Can the behavior this task changes be checked by calling a function or module directly with inputs and comparing outputs, without starting processes, servers, browsers, or external tools?'),
  crosses_boundary: N('Does the behavior this task changes depend on more than one process, a network or IPC protocol, the filesystem layout after install, an external CLI or service, or a UI?'),
  user_observable: N('Does this task change something an end user of the product can see or do, rather than only internal structure?'),
  behavior_preserving: N('Is this task meant to keep observable behavior exactly the same (rename, move, restructure, dependency bump) rather than add or fix behavior?'),
  e2e_harness: N('Does `repo` already have an end-to-end harness that can exercise the changed behavior through its real entry point?'),
  wire_contract: N('Does this task change a message format, API, schema, or plugin interface that another separately built or released component reads or writes?'),
  arbitrary_input: N('Does the changed code parse, escape, serialize, or transform input whose shape is open-ended (text formats, paths, user content, protocol frames)?'),
  exact_artifact: N('Does the changed code produce a generated artifact (document, PDF, prompt text, config file, report) whose exact content matters to someone?'),
  visual_layout: N('Does this task change how a screen looks (layout, spacing, styling, rendering) as opposed to only what it does?'),
  performance_goal: N('Is speed, memory, latency, throughput, or size a stated goal or a plausible regression of this task?'),
  concurrency: N('Can two or more actors (threads, processes, devices, retries, timers) touch the changed state at the same time or in different orders?'),
  failure_handling: N('Does the changed behavior matter specifically when something fails: a crash, restart, timeout, network loss, or a dependency being down?'),
  persisted_state: N('Must data, settings, or installed state written by an older version keep working after this change?'),
  multi_platform: N('Does the changed code run on more than one OS, or within a declared range of dependency versions, with behavior that could differ between them?'),
  security_boundary: N('Does this task touch authentication, authorization, approvals, sandboxing, secrets, or token scope?'),
  model_facing: N('Does this task change prompts, skills, tool descriptions, or other text an AI model reads to decide what to do?'),
  prose_only: N('Does this task only edit prose or Markdown instructions, with no executable code, schema, or configuration changing?'),
  risk: { type: 'score', instructions: 'If this task ships with a defect, how bad is the result for users?', criteria: ['Cosmetic or easy to notice and undo', 'A feature misbehaves for some users', 'Data loss, security exposure, or a whole feature broken for everyone'] },
}

const STRATEGY = {
  static: 'Static checks: type check, lint, and the repo\'s existing fast checks.',
  'static-prose': 'Static checks for prose: links resolve, referenced files and skills exist.',
  e2e: 'End-to-end: drive the real entry point the user or the other component uses and keep a reproducible artifact (log, report, screenshot).',
  'e2e-build': 'End-to-end with a new harness: the repo has none that reaches this behavior, so build the smallest one that drives the real entry point.',
  tdd: 'TDD: write the failing test at the cheapest local seam first, then the fix (the **tdd** skill).',
  'failure-modes-tdd': 'Isolated test: first write down every way the unit can fail, then write the failing test, then the fix (the **tdd** skill).',
  'existing-suite': 'Run the existing suite before and after; behavior must not change. Add a characterization pin only where coverage is missing.',
  eval: 'Blinded agent eval: run representative tasks with the old and new text and compare behavior (the **Eval** playbook).',
  security_boundary: 'Negative tests: show that the actor who must be refused is refused, including after revocation.',
  wire_contract: 'Contract test: check both sides against the published schema, including the previous version still accepted.',
  persisted_state: 'Upgrade test: start from state written by the last release and run the new version on it.',
  concurrency: 'Concurrency stress: race detector or repeated interleavings of the actors that share the state.',
  failure_handling: 'Fault injection: kill, time out, or disconnect at the step that matters and check the end state.',
  model_facing: 'Blinded agent eval of the changed model-facing text on representative tasks.',
  arbitrary_input: 'Property or fuzz test of the parser or transform at its function boundary.',
  exact_artifact: 'Golden-file comparison of the generated artifact; review each golden diff by eye.',
  visual_layout: 'Screenshot comparison against the expected rendering.',
  performance_goal: 'Benchmark against a recorded baseline (the **benchmark-checklist** skill).',
  multi_platform: 'Run on each supported platform or at both ends of the declared version range.',
  formal: 'Consider a formal model of the state machine; the interleavings are too many to test by hand.',
  runtime: 'Runtime evidence: run the change and show its output, logs, or a screenshot.',
}

export const PROFILES = {
  // e2e is the only mechanism when it can reach the behavior; an isolated test needs its failure modes written first.
  'e2e-first': { e2e: 0.35, tdd: 0.75, tddOnlyWithoutE2e: true },
  'tdd-first': { e2e: 0.6, tdd: 0.45 },
  balanced: { e2e: 0.5, tdd: 0.6 },
}
// [fact, minimum risk 0..1]. Capped by risk so low-risk work stays small.
const EXTRA = [
  ['security_boundary', 0], ['wire_contract', 0], ['persisted_state', 0.3], ['concurrency', 0.3],
  ['failure_handling', 0.3], ['model_facing', 0], ['arbitrary_input', 0.3], ['exact_artifact', 0],
  ['visual_layout', 0], ['performance_goal', 0], ['multi_platform', 0.5],
]

export function mix(facts, profile) {
  const t = PROFILES[profile]
  const p = (k) => facts[k]
  const risk = facts.risk / 2
  // Instructions for a model: only behavior on real tasks tells whether the text works.
  if (p('prose_only') >= 0.7) return p('model_facing') >= 0.6 ? ['static-prose', 'eval'] : ['static-prose']
  const out = ['static']
  const e2eNeed = Math.max(p('crosses_boundary'), p('user_observable') * (1 - p('cheap_local_path') / 2)) * (0.6 + 0.4 * risk)
  const e2e = e2eNeed >= t.e2e
  if (e2e) out.push(p('e2e_harness') >= 0.5 ? 'e2e' : 'e2e-build')
  if (p('cheap_local_path') >= t.tdd && p('behavior_preserving') < 0.6 && !(t.tddOnlyWithoutE2e && e2e)) {
    out.push(t.tddOnlyWithoutE2e ? 'failure-modes-tdd' : 'tdd')
  }
  if (p('behavior_preserving') >= 0.6) out.push('existing-suite')
  const eligible = ([k, min]) => p(k) >= 0.6 && risk >= min &&
    (k !== 'arbitrary_input' || (p(k) >= 0.75 && p('cheap_local_path') >= 0.5))
  out.push(...EXTRA.filter(eligible).sort((x, y) => p(y[0]) - p(x[0]))
    .slice(0, risk >= 0.75 ? 3 : risk >= 0.4 ? 2 : 1).map(([k]) => k))
  if (risk >= 0.8 && p('concurrency') >= 0.8 && p('failure_handling') >= 0.6) out.push('formal')
  if (out.length === 1) out.push('runtime')
  return out
}

function projectRoot(start) {
  for (let dir = path.resolve(start); ; dir = path.dirname(dir)) {
    if (existsSync(path.join(dir, '.git'))) return dir
    if (path.dirname(dir) === dir) return path.resolve(start)
  }
}

// Project setting, then the personal profile ("关于我"), then balanced.
export function preference(cwd = process.cwd(), env = process.env) {
  const valid = (value, from) => {
    if (value === undefined) return undefined
    if (!Object.hasOwn(PROFILES, value)) throw new Error(`Unknown test preference "${value}" in ${from}; use ${Object.keys(PROFILES).join(', ')}`)
    return { profile: value, from }
  }
  const project = path.join(projectRoot(cwd), '.agents', 'pstack.json')
  if (existsSync(project)) {
    const found = valid(JSON.parse(readFileSync(project, 'utf8')).testPreference, project)
    if (found) return found
  }
  if (env.ALCOVE_PERSONAL_HOME) {
    const about = path.join(env.ALCOVE_PERSONAL_HOME, 'AGENTS.md')
    const match = existsSync(about) && readFileSync(about, 'utf8').match(/pstack[- ]test[- ]preference\s*[:：]\s*([a-z-]+)/i)
    if (match) return valid(match[1].toLowerCase(), about)
  }
  return { profile: 'balanced', from: 'default' }
}

// Jev sends the task text to TypeSafe. Allowed only with a key and never in an Alcove organization
// workspace (Alcove sets ALCOVE_SOUL_FILE for every runtime and ALCOVE_PERSONAL_HOME only for personal ones).
export function jevAllowed(env = process.env) {
  if (!env.TYPESAFE_API_KEY) return { ok: false, why: 'TYPESAFE_API_KEY is not set' }
  if (env.PSTACK_JEV === 'off') return { ok: false, why: 'PSTACK_JEV=off' }
  if (env.ALCOVE_SOUL_FILE && !env.ALCOVE_PERSONAL_HOME) return { ok: false, why: 'organization workspace: task text stays inside the organization' }
  return { ok: true }
}

async function askJev(state, env) {
  const res = await fetch('https://api.typesafe.ai/v1/systemone', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.TYPESAFE_API_KEY}` },
    body: JSON.stringify({ model: env.PSTACK_JEV_MODEL || 'jev-latest', state, questions: QUESTIONS }),
    signal: AbortSignal.timeout(30_000),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`Jev answered HTTP ${res.status}: ${JSON.stringify(body).slice(0, 300)}`)
  return Object.fromEntries(Object.entries(body.answers).map(([k, v]) => [k, v.type === 'score' ? v.score : v.noul]))
}

export function checkFacts(facts) {
  for (const [k, q] of Object.entries(QUESTIONS)) {
    const v = facts[k]
    const max = q.type === 'score' ? q.criteria.length - 1 : 1
    if (typeof v !== 'number' || !(v >= 0 && v <= max)) throw new Error(`Fact "${k}" must be a number from 0 to ${max}; got ${JSON.stringify(v)}`)
  }
  return facts
}

function args(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i++) {
    const m = argv[i].match(/^--(task|repo|facts|profile)$/)
    if (!m || argv[i + 1] === undefined) throw new Error(`Unknown or incomplete argument: ${argv[i]}`)
    out[m[1]] = argv[++i]
  }
  return out
}

async function main([command, ...rest]) {
  if (command === 'questions') {
    console.log(JSON.stringify({
      answer: 'For each noul give the probability (0 to 1) that the answer is yes; for risk give a number from 0 to 2 on its criteria. Judge the task, not the preference.',
      questions: QUESTIONS,
    }, null, 2))
    return 0
  }
  if (command !== 'decide') throw new Error('usage: decide.mjs questions | decide --task <text> --repo <text> [--facts <file>] [--profile <p>]')
  const a = args(rest)
  if (!a.task || !a.repo) throw new Error('decide needs --task and --repo')
  const pref = a.profile ? { profile: a.profile, from: '--profile' } : preference()
  if (!Object.hasOwn(PROFILES, pref.profile)) throw new Error(`Unknown profile ${pref.profile}`)
  let facts, judge
  if (a.facts) {
    facts = checkFacts(JSON.parse(readFileSync(a.facts, 'utf8')))
    judge = 'session model'
  } else {
    const allowed = jevAllowed()
    if (!allowed.ok) {
      console.error(`Jev not used: ${allowed.why}. Answer the questions yourself (decide.mjs questions), save them as JSON, and rerun with --facts <file>.`)
      return 2
    }
    try {
      facts = checkFacts(await askJev({ task: a.task, repo: a.repo }, process.env))
    } catch (error) {
      console.error(`Jev failed: ${error.message}. Answer the questions yourself (decide.mjs questions), save them as JSON, and rerun with --facts <file>.`)
      return 3
    }
    judge = 'Jev'
  }
  const picked = mix(facts, pref.profile)
  console.log(JSON.stringify({
    profile: pref.profile, preferenceFrom: pref.from, judge,
    facts: Object.fromEntries(Object.entries(facts).map(([k, v]) => [k, Math.round(v * 100) / 100])),
    strategies: picked.map((id) => ({ id, do: STRATEGY[id] })),
  }, null, 2))
  return 0
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('decide.mjs')) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (error) => { console.error(error.message); process.exit(1) })
}
