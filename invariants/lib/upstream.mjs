// 由 plugin/ 反推“上游”树，并让真实的 scripts/sync.mjs 在它上面运行。
// 上游仓库（upstream.json 的 repository@commit）不在本机，也不能联网取；这里的上游是
// “plugin/ 减去本地技能、再按逆序反打全部补丁、LICENSE 去掉修改声明”得到的树。
// 用它验证的是 sync.mjs 的选取、打补丁、本地技能、lint、LICENSE 拼接与 --check 比对这些真实代码路径，
// 不能证明补丁能打在真正的上游提交上（见 pstack.md 的未覆盖）。
import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const REPO = fileURLToPath(new URL('../../', import.meta.url))
export const CONFIG = JSON.parse(readFileSync(path.join(REPO, 'upstream.json'), 'utf8'))
export const PATCHES = readdirSync(path.join(REPO, 'patches')).filter((n) => n.endsWith('.patch')).sort()
const REAL_GIT = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim()

export const run = (cmd, args, opts = {}) => spawnSync(cmd, args, { encoding: 'utf8', ...opts })
export const git = (cwd, ...args) => execFileSync(REAL_GIT, args, { cwd, encoding: 'utf8', stdio: 'pipe' })

// 把 plugin/ 的 skills、agents（不含本地技能）复制到 dir，逆序反打补丁。返回失败的补丁名（没有则 null）。
export function unpatch (dir) {
  mkdirSync(dir, { recursive: true })
  cpSync(path.join(REPO, 'plugin', 'skills'), path.join(dir, 'skills'), { recursive: true })
  cpSync(path.join(REPO, 'plugin', 'agents'), path.join(dir, 'agents'), { recursive: true })
  for (const s of CONFIG.local.skills) rmSync(path.join(dir, 'skills', s), { recursive: true, force: true })
  for (const p of [...PATCHES].reverse()) {
    const r = run(REAL_GIT, ['apply', '-R', path.join(REPO, 'patches', p)], { cwd: dir })
    if (r.status !== 0) return { failed: p, stderr: r.stderr }
  }
  return { failed: null }
}

export function upstreamLicense () {
  const packaged = readFileSync(path.join(REPO, 'plugin', 'LICENSE'), 'utf8')
  const tail = CONFIG.modificationsCopyright + ' (modifications)\n'
  if (!packaged.endsWith('\n' + tail)) throw new Error('plugin/LICENSE has no modifications line')
  return packaged.slice(0, -('\n' + tail).length)
}

// 建一个上游仓库：<root>/<config.root>/{skills,agents,LICENSE}，提交一次。
// 再造一个 bin/git：只把 `rev-parse HEAD` 答成钉住的提交、把 `ls-tree … <钉住的提交>` 换成 HEAD，其余原样转给真 git。
export function makeUpstream (mutate = () => {}) {
  const tmp = mkdtempSync(path.join(tmpdir(), 'pstack-inv-'))
  const src = path.join(tmp, 'upstream')
  const content = path.join(src, CONFIG.root)
  const r = unpatch(content)
  if (r.failed) throw new Error(`reverse patch ${r.failed} failed: ${r.stderr}`)
  writeFileSync(path.join(content, CONFIG.license), upstreamLicense())
  git(src, 'init', '-q')
  mutate(content)
  git(src, 'add', '-A')
  git(src, '-c', 'user.name=inv', '-c', 'user.email=inv@example.invalid', 'commit', '-q', '-m', 'reconstructed upstream')
  const bin = path.join(tmp, 'bin')
  mkdirSync(bin)
  writeFileSync(path.join(bin, 'git'), `#!/bin/sh
pinned='${CONFIG.commit}'
if [ "$3" = rev-parse ] && [ "$4" = HEAD ]; then echo "$pinned"; exit 0; fi
if [ "$3" = ls-tree ]; then
  a=""; for x in "$@"; do if [ "$x" = "$pinned" ]; then x=HEAD; fi; a="$a '$x'"; done
  eval exec '${REAL_GIT}' $a
fi
exec '${REAL_GIT}' "$@"
`)
  chmodSync(path.join(bin, 'git'), 0o755)
  return { tmp, src, content, bin, cleanup: () => rmSync(tmp, { recursive: true, force: true }) }
}

// 运行真实的 sync.mjs --check --from <上游>（只比对，不写仓库）。
export function syncCheck (up) {
  return run(process.execPath, [path.join(REPO, 'scripts', 'sync.mjs'), '--check', '--from', up.src],
    { cwd: REPO, env: { ...process.env, PATH: up.bin + path.delimiter + process.env.PATH } })
}
