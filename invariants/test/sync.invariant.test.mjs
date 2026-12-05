// pstack 的同步与补丁不变量。运行：cd invariants && node --test test/
// PS-1 全部补丁可按逆序从 plugin/ 反打（git apply -R），再按 sync.mjs 的方式（排序后 --whitespace=error）
//      正向打回，得到与 plugin/ 逐字节相同的 skills/、agents/（补丁序列自洽，且无空白错误）。
// PS-2 真实 sync.mjs --check 在反推的上游上通过：选取、补丁、本地技能、lint、LICENSE 拼接与仓库内容一致。
// PS-3 sync --check 对漂移敏感：上游任一入选文件改一个字节即报 "Sync drift"。
// PS-4 选取规则：上游新增被排除的技能、excludePaths 下的文件、未列入的 playbook，产物不变（--check 仍通过）。
// PS-5 lint：入选文件里提到被排除的技能名即失败。
// PS-6 补丁上下文变了（上游改动了补丁触及的行）时 sync 失败而不是静默跳过。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { CONFIG, PATCHES, REPO, git, makeUpstream, syncCheck, unpatch } from '../lib/upstream.mjs'

function tree (dir, prefix = '') {
  return readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).flatMap((e) =>
    e.isDirectory() ? tree(path.join(dir, e.name), prefix + e.name + '/') : [[prefix + e.name, readFileSync(path.join(dir, e.name)), statSync(path.join(dir, e.name)).mode & 0o111]])
}

test('PS-1 补丁序列自洽：逆序反打再正向打回，逐字节还原', () => {
  const tmp = mkdtempSync(path.join(tmpdir(), 'pstack-ps1-'))
  try {
    const r = unpatch(tmp)
    assert.equal(r.failed, null, r.stderr)
    for (const p of PATCHES) git(tmp, 'apply', '--whitespace=error', path.join(REPO, 'patches', p))
    const want = path.join(tmp, 'want')
    mkdirSync(want)
    cpSync(path.join(REPO, 'plugin', 'skills'), path.join(want, 'skills'), { recursive: true })
    cpSync(path.join(REPO, 'plugin', 'agents'), path.join(want, 'agents'), { recursive: true })
    for (const s of CONFIG.local.skills) rmSync(path.join(want, 'skills', s), { recursive: true })
    for (const d of ['skills', 'agents']) assert.deepEqual(tree(path.join(tmp, d)), tree(path.join(want, d)), d)
  } finally { rmSync(tmp, { recursive: true, force: true }) }
})

test('PS-2 真实 sync.mjs --check 在反推的上游上通过', () => {
  const up = makeUpstream()
  try {
    const r = syncCheck(up)
    assert.equal(r.status, 0, r.stderr)
    assert.match(r.stdout, /dangling-reference lint passed/)
  } finally { up.cleanup() }
})

test('PS-3 上游入选文件改一个字节，--check 报 Sync drift', () => {
  // 补丁没碰过的文件，改动不会让补丁失败，只会造成漂移。
  const up = makeUpstream((c) => appendFileSync(path.join(c, 'skills', 'why', 'SKILL.md'), ' '))
  try {
    const r = syncCheck(up)
    assert.notEqual(r.status, 0)
    assert.match(r.stderr, /Sync drift[\s\S]*why\/SKILL\.md/)
  } finally { up.cleanup() }
})

test('PS-4 被排除的内容不进产物', () => {
  const up = makeUpstream((c) => {
    const add = (rel, text) => { mkdirSync(path.dirname(path.join(c, rel)), { recursive: true }); writeFileSync(path.join(c, rel), text) }
    for (const s of CONFIG.skills.exclude) add(`skills/${s}/SKILL.md`, `---\nname: ${s}\n---\n`)
    for (const p of CONFIG.playbooks.exclude) add(`skills/poteto-mode/playbooks/${p}.md`, '# x\n')
    add('skills/poteto-mode/scripts/run.sh', 'echo\n')
    add('automations/a.md', 'x\n')
    add('docs/d.md', 'x\n')
    add('agents/other-agent.md', 'x\n')
    add('README.md', 'x\n')
  })
  try {
    const r = syncCheck(up)
    assert.equal(r.status, 0, r.stderr)
  } finally { up.cleanup() }
})

test('PS-5 入选文件提到被排除的技能名，lint 失败', () => {
  for (const name of ['statechart', 'setup-pstack', 'worktree cleanup']) {
    const up = makeUpstream((c) => appendFileSync(path.join(c, 'skills', 'why', 'SKILL.md'), `\nSee ${name} for more.\n`))
    try {
      const r = syncCheck(up)
      assert.notEqual(r.status, 0, name)
      assert.match(r.stderr, /Dangling-reference lint failed/, name)
    } finally { up.cleanup() }
  }
})

test('PS-6 补丁上下文被上游改动时 sync 失败', () => {
  const up = makeUpstream((c) => {
    const f = path.join(c, 'skills', 'tdd', 'SKILL.md')
    const lines = readFileSync(f, 'utf8').split('\n')
    writeFileSync(f, lines.map((l) => (l.trim() ? l + ' (upstream edit)' : l)).join('\n'))
  })
  try {
    const r = syncCheck(up)
    assert.notEqual(r.status, 0)
    assert.match(r.stderr, /patch|apply/i)
  } finally { up.cleanup() }
})

test('PS-0 upstream.json 自洽：include 与 exclude 不相交，本地技能不与上游重名，补丁只碰入选文件', () => {
  const inter = (a, b) => a.filter((x) => b.includes(x))
  assert.deepEqual(inter(CONFIG.skills.include, CONFIG.skills.exclude), [])
  assert.deepEqual(inter(CONFIG.playbooks.include, CONFIG.playbooks.exclude), [])
  assert.deepEqual(inter(CONFIG.local.skills, [...CONFIG.skills.include, ...CONFIG.skills.exclude]), [])
  for (const p of PATCHES) {
    for (const [, f] of readFileSync(path.join(REPO, 'patches', p), 'utf8').matchAll(/^\+\+\+ b\/(.+)$/gm)) {
      const parts = f.split('/')
      const ok = (parts[0] === 'agents' && CONFIG.agents.includes(parts[1])) ||
        (parts[0] === 'skills' && CONFIG.skills.include.includes(parts[1]) &&
          !(parts[1] === 'poteto-mode' && parts[2] === 'playbooks' && !CONFIG.playbooks.include.includes(parts[3].replace(/\.md$/, ''))))
      assert.ok(ok, `${p} 改动了未入选的 ${f}`)
    }
  }
})
