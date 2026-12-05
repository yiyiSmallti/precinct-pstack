// Resolve every in-package reference against the packed tarball, not the source tree,
// so a path dropped by `files` or broken by a patch fails the build.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'

const tarball = process.argv[2]
if (!tarball) throw new Error('usage: node scripts/check-package.mjs <tarball>')

// Read the whole tarball once instead of spawning tar for every file.
const files = new Map()
const names = []
{
  const tar = gunzipSync(readFileSync(tarball))
  const field = (block, start, length) => block.toString('utf8', start, start + length).replace(/\0[\s\S]*$/, '')
  let longName
  for (let at = 0; at + 512 <= tar.length;) {
    const header = tar.subarray(at, at + 512)
    if (header.every(byte => byte === 0)) break
    const size = parseInt(field(header, 124, 12).trim() || '0', 8)
    const type = String.fromCharCode(header[156] || 48)
    const body = tar.subarray(at + 512, at + 512 + size)
    at += 512 + Math.ceil(size / 512) * 512
    if (type === 'g') continue
    if (type === 'x') { longName = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(body.toString('utf8'))?.[1]; continue }
    if (type === 'L') { longName = body.toString('utf8').replace(/\0[\s\S]*$/, ''); continue }
    const prefix = field(header, 345, 155)
    const name = longName ?? (prefix ? `${prefix}/${field(header, 0, 100)}` : field(header, 0, 100))
    longName = undefined
    names.push(name)
    if (type === '0' || type === '7') files.set(name, body)
  }
}
const entries = new Set(names.map(entry => entry.replace(/^package\//, '')))
const skills = new Set([...entries].map(entry => entry.match(/^skills\/([^/]+)\/SKILL\.md$/)?.[1]).filter(Boolean))
const read = entry => {
  const body = files.get(`package/${entry}`)
  if (!body) throw new Error(`tar: package/${entry}: Not found in archive`)
  return body.toString('utf8')
}

// A path reference names a packaged file type and starts like a relative path the skill means to open.
const PATH = /`((?:\.\.?\/)*[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*\.(?:md|sh|mjs|js|ts|json|ya?ml|tsv))`|\]\(([^\s)#]+)(?:#[^)]*)?\)/g
const BOLD = /\*\*([a-z0-9]+(?:-[a-z0-9]+)*)\*\*/g

const errors = []
const pkg = JSON.parse(read('package.json'))
const upstream = JSON.parse(readFileSync(new URL('../upstream.json', import.meta.url), 'utf8'))
const expectedSkills = [...upstream.skills.include, ...upstream.local.skills].sort()
if (pkg.name !== '@precinct/pstack' || pkg.alcove?.host !== '>=0.2.0' || pkg.alcove?.protocol !== 1) errors.push('Invalid pstack package or Alcove host contract')
if (JSON.stringify(pkg.alcove?.skillDirs) !== '["skills"]') errors.push('alcove.skillDirs must be ["skills"]')
if (JSON.stringify(pkg.files) !== '["skills","agents","LICENSE"]') errors.push('files must retain skills, agents and LICENSE only')
for (const key of ['main', 'exports', 'dsh']) if (Object.hasOwn(pkg, key)) errors.push(`Legacy bundle field: ${key}`)
if (Object.hasOwn(pkg.engines ?? {}, 'dsh')) errors.push('Legacy engines.dsh field')
for (const key of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
  if (Object.keys(pkg[key] ?? {}).length) errors.push(`Content-only package must not declare ${key}`)
}
for (const hook of ['preinstall', 'install', 'postinstall', 'prepare', 'prepublish', 'prepublishOnly', 'prepack', 'postpack']) {
  if (Object.hasOwn(pkg.scripts ?? {}, hook)) errors.push(`Forbidden lifecycle script: ${hook}`)
}
for (const entry of entries) {
  if (!/^(skills\/|agents\/|package\.json$|LICENSE$)/.test(entry)) errors.push(`Unexpected tarball entry: ${entry}`)
}
if (JSON.stringify([...skills].sort()) !== JSON.stringify(expectedSkills)) errors.push('Tarball skill inventory differs from upstream and local allowlists')
for (const file of ['LICENSE', ...upstream.agents.map(name => `agents/${name}`), ...upstream.playbooks.include.map(name => `skills/poteto-mode/playbooks/${name}.md`)]) {
  if (!entries.has(file)) errors.push(`Missing required tarball file: ${file}`)
}
for (const name of skills) {
  const text = read(`skills/${name}/SKILL.md`)
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text)?.[1]
  if (!frontmatter || !/^description:\s*\S/m.test(frontmatter)) errors.push(`Missing skill description: ${name}`)
}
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
  console.error(`Package contract/reference check failed:\n${errors.join('\n')}`)
  process.exit(1)
}
console.log(`Package contract/reference check passed: content-only Alcove >=0.2.0 package; ${checked} references across ${skills.size} skills resolve in ${path.basename(tarball)}.`)
