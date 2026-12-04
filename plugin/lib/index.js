import { readFileSync, readdirSync, realpathSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const name = 'precinct-pstack'
export const inject = ['skills']

function scalar(value) {
  if (value.startsWith('"')) return JSON.parse(value)
  if (value.startsWith("'")) {
    if (!/^'(?:[^']|'')*'$/.test(value)) throw new Error('Malformed single-quoted scalar')
    return value.slice(1, -1).replaceAll("''", "'")
  }
  return value.replace(/\s+#.*$/, '').trim()
}

function parseSkill(text, filename) {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)
  if (!match) throw new Error(`Missing frontmatter: ${filename}`)
  const lines = match[1].split(/\r?\n/)
  const metadata = {}
  for (let i = 0; i < lines.length; i++) {
    const field = lines[i].match(/^(name|description|disable-model-invocation):\s*(.*)$/)
    if (!field) continue
    const [, key, raw] = field
    if (Object.hasOwn(metadata, key)) throw new Error(`Duplicate ${key}: ${filename}`)
    if (/^[>|][-+]?$/.test(raw)) {
      const block = []
      while (i + 1 < lines.length && (/^\s/.test(lines[i + 1]) || lines[i + 1] === '')) block.push(lines[++i])
      const indent = Math.min(...block.filter(line => line.trim()).map(line => line.match(/^ */)[0].length))
      if (!Number.isFinite(indent) || indent < 1) throw new Error(`Empty block scalar: ${filename}`)
      const body = block.map(line => line.slice(indent))
      let value = ''
      for (let j = 0; j < body.length; j++) {
        value += body[j]
        if (j + 1 < body.length) {
          const normal = line => line.length > 0 && !/^\s/.test(line)
          if (raw[0] === '>' && normal(body[j]) && normal(body[j + 1])) value += ' '
          else if (raw[0] === '>' && normal(body[j]) && !body[j + 1] && normal(body.slice(j + 2).find(line => line.length > 0) ?? '')) continue
          else value += '\n'
        }
      }
      value += '\n'
      metadata[key] = raw.endsWith('-') ? value.replace(/\n+$/, '') : raw.endsWith('+') ? value : value.replace(/\n+$/, '\n')
    } else metadata[key] = scalar(raw)
  }
  if (typeof metadata.name !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(metadata.name.trim())) throw new Error(`Invalid skill name: ${filename}`)
  if (typeof metadata.description !== 'string' || !metadata.description.trim()) throw new Error(`Missing description: ${filename}`)
  if (metadata['disable-model-invocation'] !== undefined && !['true', 'false'].includes(metadata['disable-model-invocation'])) throw new Error(`Invalid disable-model-invocation: ${filename}`)
  return { name: metadata.name.trim(), description: metadata.description, content: text.slice(match[0].length), dmi: metadata['disable-model-invocation'] === 'true' }
}

export function apply(ctx) {
  const root = fileURLToPath(new URL('../skills/', import.meta.url))
  // Inside Alcove the host already mounts this folder for every runtime (alcove.skillDirs →
  // ALCOVE_PLUGIN_SKILL_DIRS, dsh included); registering it here too would list each skill twice.
  const mounted = (process.env.ALCOVE_PLUGIN_SKILL_DIRS || '').split(path.delimiter).filter(Boolean)
  const real = dir => { try { return realpathSync(dir) } catch { return path.resolve(dir) } }
  if (mounted.some(dir => real(dir) === real(root))) return
  const registrations = readdirSync(root, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name).sort().map(directory => {
    const filename = path.join(root, directory, 'SKILL.md')
    const skill = parseSkill(readFileSync(filename, 'utf8'), filename)
    if (skill.name !== directory) throw new Error(`Skill name differs from directory: ${filename}`)
    return {
      name: skill.name,
      description: skill.description,
      content: skill.content,
      path: filename,
      source: 'runtime',
      resourceBase: { kind: 'directory', path: path.dirname(filename) },
      invocation: { modelInvocable: !skill.dmi, userInvocable: true },
    }
  })
  // register() attaches its disposer to the calling Cordis context's effect scope.
  for (const registration of registrations) ctx.skills.register(registration)
}
