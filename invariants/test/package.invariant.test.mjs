// 构建产物不变量。运行：cd invariants && node --test test/
// PS-7 npm pack（--ignore-scripts）得到的 tarball 通过真实的 scripts/check-package.mjs。
// PS-8 打包是确定的：同一源两次打包逐字节相同（npm 固定了条目时间戳）。
// PS-9 tarball 只含 package.json、LICENSE、skills/、agents/；技能清单 = upstream.json 的 include + local.skills；
//      每个技能的 SKILL.md 首部 name 等于目录名、description 非空、disable-model-invocation 为 true。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { CONFIG, REPO, run } from '../lib/upstream.mjs'

function pack () {
  const dest = mkdtempSync(path.join(tmpdir(), 'pstack-pack-'))
  const cache = mkdtempSync(path.join(tmpdir(), 'pstack-npmcache-'))
  const r = run('npm', ['pack', '--ignore-scripts', '--cache', cache, '--pack-destination', dest, '--json'], { cwd: path.join(REPO, 'plugin') })
  rmSync(cache, { recursive: true, force: true })
  assert.equal(r.status, 0, r.stderr)
  const file = path.join(dest, JSON.parse(r.stdout)[0].filename)
  return { file, dest }
}

test('PS-7/PS-8/PS-9 打包产物', () => {
  const a = pack(); const b = pack()
  try {
    const chk = run(process.execPath, [path.join(REPO, 'scripts', 'check-package.mjs'), a.file])
    assert.equal(chk.status, 0, chk.stderr)
    const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex')
    assert.equal(sha(a.file), sha(b.file), 'PS-8 两次打包不同')
    const entries = run('tar', ['-tzf', a.file]).stdout.split('\n').filter(Boolean).map((e) => e.replace(/^package\//, ''))
    for (const e of entries) assert.match(e, /^(package\.json|LICENSE|skills\/.+|agents\/.+)$/)
    const skills = [...new Set(entries.map((e) => e.match(/^skills\/([^/]+)\/SKILL\.md$/)?.[1]).filter(Boolean))].sort()
    assert.deepEqual(skills, [...CONFIG.skills.include, ...CONFIG.local.skills].sort())
    for (const s of skills) {
      const text = run('tar', ['-xOzf', a.file, `package/skills/${s}/SKILL.md`]).stdout
      const fm = /^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? ''
      assert.match(fm, new RegExp(`^name: ${s}$`, 'm'), `${s}: name`)
      assert.match(fm, /^description: \S/m, `${s}: description`)
      assert.match(fm, /^disable-model-invocation: true$/m, `${s}: disable-model-invocation`)
    }
  } finally { rmSync(a.dest, { recursive: true, force: true }); rmSync(b.dest, { recursive: true, force: true }) }
})
