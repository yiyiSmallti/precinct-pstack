// Resolve every in-package reference against the packed tarball, not the source tree,
// so a path dropped by `files` or broken by a patch fails the build.
import { execFileSync } from 'node:child_process'
import path from 'node:path'

const tarball = process.argv[2]
if (!tarball) throw new Error('usage: node scripts/check-package.mjs <tarball>')

const entries = new Set(execFileSync('tar', ['-tzf', tarball], { encoding: 'utf8' })
  .split('\n').filter(Boolean).map(entry => entry.replace(/^package\//, '')))
const skills = new Set([...entries].map(entry => entry.match(/^skills\/([^/]+)\/SKILL\.md$/)?.[1]).filter(Boolean))
const read = entry => execFileSync('tar', ['-xOzf', tarball, `package/${entry}`], { encoding: 'utf8', maxBuffer: 1 << 26 })

// A path reference names a packaged file type and starts like a relative path the skill means to open.
const PATH = /`((?:\.\.?\/)*[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*\.(?:md|sh|mjs|js|ts|json|ya?ml|tsv))`|\]\(([^\s)#]+)(?:#[^)]*)?\)/g
const BOLD = /\*\*([a-z0-9]+(?:-[a-z0-9]+)*)\*\*/g

const errors = []
let checked = 0
for (const entry of entries) {
  if (!/^(skills|agents)\/.*\.md$/.test(entry)) continue
  const skillDir = entry.match(/^skills\/[^/]+/)?.[0]
  read(entry).split('\n').forEach((line, index) => {
    for (const [, code, link] of line.matchAll(PATH)) {
      const target = code ?? link
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.includes('<')) continue
      // Bare names like `SKILL.md` or `feature-map.md` usually mean a file in the user's project.
      if (code && !target.includes('/')) continue
      const bases = [path.posix.dirname(entry), skillDir].filter(Boolean)
      const candidates = bases.map(base => path.posix.normalize(path.posix.join(base, target)))
      if (candidates.some(candidate => candidate.startsWith('..'))) {
        errors.push(`${entry}:${index + 1}: escapes the package: ${target}`)
        continue
      }
      checked++
      const inPackage = candidates.some(candidate => entries.has(candidate) || [...entries].some(e => e.startsWith(candidate.replace(/\/?$/, '/'))))
      // Paths into project folders (.agents/, src/, e2e/) belong to the user's repo, not the package.
      const packageScoped = /^\.\.?\//.test(target) || /^(playbooks|references|agents|skills|scripts)\//.test(target)
      if (!inPackage && packageScoped) errors.push(`${entry}:${index + 1}: missing in tarball: ${target}`)
    }
    // Bold kebab names are skill references; principles may use the short title (poteto-mode's convention).
    for (const [, name] of line.matchAll(BOLD)) {
      if (!name.includes('-') && !/\bskills?\b/i.test(line)) continue
      const known = skills.has(name) || skills.has(`principle-${name}`)
      if (known) { checked++; continue }
      if (/\b(skill|principle)s?\b/i.test(line) && name.includes('-')) errors.push(`${entry}:${index + 1}: names a skill not in the package: ${name}`)
    }
  })
}
if (errors.length) {
  console.error(`Package reference check failed:\n${errors.join('\n')}`)
  process.exit(1)
}
console.log(`Package reference check passed: ${checked} references across ${skills.size} skills resolve in ${path.basename(tarball)}.`)
