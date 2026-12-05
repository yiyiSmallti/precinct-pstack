// test-strategy 技能的 decide.mjs（local/skills/test-strategy/scripts/decide.mjs，打包时原样复制进 plugin/）。
// PS-10 jevAllowed：任务文本只在“有 key、没关、不是组织工作区”时发给外部服务；组织工作区的判据
//       是 Alcove 的约定“每个非本机运行时都有 ALCOVE_SOUL_FILE，只有个人工作区有 ALCOVE_PERSONAL_HOME”。
//       对 4 个变量各自的取值（未设、空串、非空；PSTACK_JEV 另加 off）穷举：已证明。
// PS-11 mix：输出非空、以 static 或 static-prose 开头、没有重复、每项都是 STRATEGY 里的键、长度 ≤ 7；
//       同一输入结果相同（纯函数）。随机 20 万组事实 × 3 个 profile。
// PS-12 checkFacts 拒绝越界、非数值、缺项；接受边界值 0 与上界。
// PS-13 plugin/ 里的副本与 local/ 的源逐字节相同（sync 的本地技能复制）。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { REPO } from '../lib/upstream.mjs'

const SRC = path.join(REPO, 'local', 'skills', 'test-strategy', 'scripts', 'decide.mjs')
const { jevAllowed, mix, checkFacts, QUESTIONS, PROFILES } = await import(SRC)
const STRATEGY_KEYS = new Set([...readFileSync(SRC, 'utf8').match(/const STRATEGY = \{([\s\S]*?)\n\}/)[1].matchAll(/^\s+'?([a-z0-9_-]+)'?:/gm)].map((m) => m[1]))

test('PS-10 jevAllowed 真值表穷举', () => {
  const vals = { TYPESAFE_API_KEY: [undefined, '', 'k'], PSTACK_JEV: [undefined, 'off', 'on', ''], ALCOVE_SOUL_FILE: [undefined, '', '/soul'], ALCOVE_PERSONAL_HOME: [undefined, '', '/home'] }
  let n = 0
  for (const k of vals.TYPESAFE_API_KEY) for (const j of vals.PSTACK_JEV) for (const s of vals.ALCOVE_SOUL_FILE) for (const p of vals.ALCOVE_PERSONAL_HOME) {
    const env = Object.fromEntries(Object.entries({ TYPESAFE_API_KEY: k, PSTACK_JEV: j, ALCOVE_SOUL_FILE: s, ALCOVE_PERSONAL_HOME: p }).filter(([, v]) => v !== undefined))
    const org = !!s && !p
    const want = !!k && j !== 'off' && !org
    assert.equal(jevAllowed(env).ok, want, JSON.stringify(env))
    if (org) assert.equal(jevAllowed(env).ok, false)
    n++
  }
  assert.equal(n, 3 * 4 * 3 * 3)
})

// mulberry32：全程 32 位整数运算，周期 2^32，不会因浮点舍入塌成短循环
function rng (seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

test('PS-11 mix 的输出形状', () => {
  const r = rng(42)
  const pick = () => { const x = r(); return x < 0.15 ? 0 : x < 0.3 ? 1 : x < 0.45 ? [0.3, 0.4, 0.5, 0.6, 0.7, 0.75, 0.8][Math.floor(r() * 7)] : x }
  for (let i = 0; i < 200000; i++) {
    const facts = {}
    for (const [k, q] of Object.entries(QUESTIONS)) facts[k] = q.type === 'score' ? [0, 1, 2, r() * 2][Math.floor(r() * 4)] : pick()
    for (const profile of Object.keys(PROFILES)) {
      const out = mix(facts, profile)
      assert.ok(out.length >= 1 && out.length <= 7, JSON.stringify({ facts, profile, out }))
      assert.ok(out[0] === 'static' || out[0] === 'static-prose')
      assert.equal(new Set(out).size, out.length, JSON.stringify(out))
      for (const s of out) assert.ok(STRATEGY_KEYS.has(s), s)
      assert.deepEqual(mix(facts, profile), out)
    }
  }
})

test('PS-12 checkFacts 边界', () => {
  const ok = Object.fromEntries(Object.entries(QUESTIONS).map(([k, q]) => [k, q.type === 'score' ? q.criteria.length - 1 : 1]))
  assert.doesNotThrow(() => checkFacts({ ...ok }))
  assert.doesNotThrow(() => checkFacts(Object.fromEntries(Object.keys(ok).map((k) => [k, 0]))))
  for (const k of Object.keys(ok)) {
    for (const bad of [-0.01, ok[k] + 0.01, NaN, '1', null, undefined, Infinity]) {
      assert.throws(() => checkFacts({ ...ok, [k]: bad }), new RegExp(k), `${k}=${bad}`)
    }
  }
})

test('PS-13 打包副本与本地源一致', () => {
  assert.ok(readFileSync(path.join(REPO, 'plugin', 'skills', 'test-strategy', 'scripts', 'decide.mjs')).equals(readFileSync(SRC)))
})
