import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = fileURLToPath(new URL('../', import.meta.url))
const config = JSON.parse(readFileSync(path.join(repo, 'upstream.json'), 'utf8'))
let source = path.join(repo, '.upstream')
let check = false
for (let i = 2; i < process.argv.length; i++) {
  const arg = process.argv[i]
  if (arg === '--check') check = true
  else if (arg === '--from' && process.argv[i + 1]) source = path.resolve(process.argv[++i])
  else throw new Error(`Unknown or incomplete argument: ${arg}`)
}
const git = (...args) => execFileSync('git', ['-C', source, ...args], { encoding: 'utf8' }).trim()
if (git('rev-parse', 'HEAD') !== config.commit) throw new Error(`Upstream must be at ${config.commit}`)
if (git('status', '--porcelain', '--untracked-files=no', '--', config.root)) {
  throw new Error('Upstream content has tracked changes; restore the pinned checkout before syncing')
}

function files(directory, prefix = '') {
  if (!existsSync(directory)) return []
  return readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0).flatMap(entry => {
    const relative = prefix + entry.name
    if (entry.isDirectory()) return files(path.join(directory, entry.name), relative + '/')
    if (!entry.isFile()) throw new Error(`Expected a regular file: ${directory}/${entry.name}`)
    return [relative]
  })
}

function selected(file) {
  if (config.excludePaths.some(excluded => file === excluded || file.startsWith(excluded.endsWith('/') ? excluded : excluded + '/'))) return false
  const parts = file.split('/')
  if (parts[0] === 'agents') return parts.length === 2 && config.agents.includes(parts[1])
  if (parts[0] !== 'skills' || !config.skills.include.includes(parts[1])) return false
  if (parts[1] === 'poteto-mode' && parts[2] === 'playbooks') {
    return parts.length === 4 && config.playbooks.include.includes(parts[3].replace(/\.md$/, ''))
  }
  return true
}

function lint(directory) {
  const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const patterns = [
    ...[...config.skills.exclude, ...config.playbooks.exclude].map(name => ({
      name: `Excluded skill/playbook ${name}`,
      pattern: `(?<![a-z0-9-])${escape(name).replaceAll('-', '[- ]')}(?![a-z0-9-])`,
    })),
    ...config.lint.patterns,
  ].map(rule => ({ ...rule, regex: new RegExp(rule.pattern, 'i') }))
  const errors = []
  for (const file of files(directory)) {
    if (!/^(skills|agents)\//.test(file)) continue
    readFileSync(path.join(directory, file), 'utf8').split('\n').forEach((line, index) => {
      for (const rule of patterns) if (rule.regex.test(line)) errors.push(`${file}:${index + 1}: ${rule.name}: ${line.trim()}`)
      for (const match of line.matchAll(/\]\(([^\s)]+)\)/g)) {
        const target = match[1].split('#')[0]
        if (!target || /^[a-z][a-z0-9+.-]*:/i.test(target)) continue
        const resolved = path.resolve(directory, path.dirname(file), target)
        if (!resolved.startsWith(directory + path.sep) || !existsSync(resolved)) errors.push(`${file}:${index + 1}: Missing packaged link: ${target}`)
      }
    })
  }
  if (errors.length) throw new Error(`Dangling-reference lint failed:\n${errors.join('\n')}`)
}

function compare(expected, actual) {
  const wanted = files(expected)
  const present = files(actual)
  const differences = [...new Set([...wanted, ...present])].filter(file => {
    if (!wanted.includes(file) || !present.includes(file)) return true
    return !readFileSync(path.join(expected, file)).equals(readFileSync(path.join(actual, file))) ||
      (lstatSync(path.join(expected, file)).mode & 0o111) !== (lstatSync(path.join(actual, file)).mode & 0o111)
  })
  if (differences.length) throw new Error(`Sync drift in ${path.relative(repo, actual)}:\n${differences.join('\n')}`)
}

const temporary = mkdtempSync(path.join(tmpdir(), 'precinct-pstack-sync-'))
try {
  const tracked = git('ls-tree', '-r', '--name-only', config.commit, '--', config.root).split('\n')
  const prefix = config.root + '/'
  for (const trackedPath of tracked) {
    const relative = trackedPath.slice(prefix.length)
    if (!trackedPath.startsWith(prefix) || !selected(relative)) continue
    const original = path.join(source, trackedPath)
    if (!lstatSync(original).isFile()) throw new Error(`Unsupported upstream file: ${trackedPath}`)
    const destination = path.join(temporary, relative)
    mkdirSync(path.dirname(destination), { recursive: true })
    copyFileSync(original, destination)
  }
  for (const skill of config.skills.include) {
    if (!existsSync(path.join(temporary, 'skills', skill, 'SKILL.md'))) throw new Error(`Missing selected skill: ${skill}`)
  }
  for (const playbook of config.playbooks.include) {
    if (!existsSync(path.join(temporary, 'skills/poteto-mode/playbooks', playbook + '.md'))) throw new Error(`Missing playbook: ${playbook}`)
  }
  for (const agent of config.agents) {
    if (!existsSync(path.join(temporary, 'agents', agent))) throw new Error(`Missing agent: ${agent}`)
  }
  for (const patch of readdirSync(path.join(repo, 'patches')).filter(name => name.endsWith('.patch')).sort()) {
    execFileSync('git', ['apply', '--whitespace=error', path.join(repo, 'patches', patch)], { cwd: temporary, stdio: 'pipe' })
  }
  // Precinct's own skills, kept outside upstream so a sync never touches them.
  for (const skill of config.local.skills) {
    const from = path.join(repo, config.local.root, 'skills', skill)
    if (config.skills.include.includes(skill) || existsSync(path.join(temporary, 'skills', skill))) throw new Error(`Local skill collides with upstream: ${skill}`)
    if (!existsSync(path.join(from, 'SKILL.md'))) throw new Error(`Missing local skill: ${skill}`)
    for (const file of files(from)) {
      const destination = path.join(temporary, 'skills', skill, file)
      mkdirSync(path.dirname(destination), { recursive: true })
      copyFileSync(path.join(from, file), destination)
    }
  }
  lint(temporary)
  const license = readFileSync(path.join(source, config.root, config.license), 'utf8')
  const packagedLicense = license + (license.endsWith('\n') ? '\n' : '\n\n') + config.modificationsCopyright + ' (modifications)\n'
  if (check) {
    for (const directory of ['skills', 'agents']) compare(path.join(temporary, directory), path.join(repo, 'plugin', directory))
    for (const file of ['LICENSE', 'plugin/LICENSE']) {
      if (!existsSync(path.join(repo, file)) || readFileSync(path.join(repo, file), 'utf8') !== packagedLicense) throw new Error(`Sync drift in ${file}`)
    }
  } else {
    for (const directory of ['skills', 'agents']) {
      const destination = path.join(repo, 'plugin', directory)
      rmSync(destination, { recursive: true, force: true })
      for (const file of files(path.join(temporary, directory))) {
        mkdirSync(path.dirname(path.join(destination, file)), { recursive: true })
        copyFileSync(path.join(temporary, directory, file), path.join(destination, file))
      }
    }
    for (const file of ['LICENSE', 'plugin/LICENSE']) writeFileSync(path.join(repo, file), packagedLicense)
  }
  console.log(`${check ? 'Checked' : 'Synced'} ${config.skills.include.length} upstream and ${config.local.skills.length} local skills, ${config.playbooks.include.length} playbooks and ${config.agents.length} agent briefs at ${config.commit}; dangling-reference lint passed.`)
} finally {
  rmSync(temporary, { recursive: true, force: true })
}
