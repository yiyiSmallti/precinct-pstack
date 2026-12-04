import os from 'node:os'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import {
  appendFileSync, copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync,
  realpathSync, rmSync, writeFileSync,
} from 'node:fs'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

// Reports are committed to a public repository; keep the local home directory out of them.
const tilde = (value) => value.replace(os.homedir(), '~')

const exec = promisify(execFile)
const root = fileURLToPath(new URL('../', import.meta.url))
const prompt = '/poteto-mode the add() in calc.js returns a-b, fix it'
const answer = 'Fixed calc.js: add now returns a + b.'
const testKey = 'pstack-e2e-local-only'
const control = 'pstack-e2e-visible-control'
const broken = 'exports.add = (a, b) => a - b\n'
const fixed = broken.replace('a - b', 'a + b')
const playbook = 'playbooks/bug-fix.md'
const principle = '../principle-fix-root-causes/SKILL.md'

// Every packaged skill: upstream selection plus Precinct's local skills.
const manifest = JSON.parse(readFileSync(new URL('../upstream.json', import.meta.url), 'utf8'))
const SKILLS = [...manifest.skills.include, ...manifest.local.skills]

const checks = new Map([
  ['cli', 'Installed dsh version and executable'],
  ['build', 'Fresh build and pinned upstream commit'],
  ['archive', `Tarball contains ${SKILLS.length} skills, ${manifest.playbooks.include.length} playbooks, both agents and package files`],
  ['install', 'Shipped headless profile accepted the tarball and engines.dsh'],
  ['repro', 'Original add(7, 2) returns 5'],
  ['skill', 'Request 1 contains poteto-mode, its installed base, and its packaged instructions'],
  ['catalog', `Real skill tool and filesystem control visible, all ${SKILLS.length} pstack names absent from the model catalog`],
  ['playbook', 'Request 2 contains the complete bug-fix playbook in the matching read result'],
  ['principle', 'Request 3 contains the complete root-cause principle in the matching read result'],
  ['calc-read', 'Request 4 contains the original calc.js in the matching read result'],
  ['edit', 'Request 5 contains the successful dsh edit result'],
  ['final', 'Final answer printed and headless CLI exited 0'],
  ['fixed', 'Edited calc.js returns 9 from the same add(7, 2) command'],
  ['registrations', `All ${SKILLS.length} packaged skills resolve through user slash invocation`],
  ['frontmatter', 'Five frontmatter name and description forms appear decoded in the model catalog'],
  ['isolation', 'Isolated home and project, fake credential, expected loopback model turns'],
].map(([id, label]) => [id, { label, status: 'NOT RUN', detail: '' }]))

const metadata = { Node: process.version }
let output
let env
let project
let dsh
let phase
let failure

function pass(id, detail = '') {
  Object.assign(checks.get(id), { status: 'PASS', detail })
}

const read = (path) => readFileSync(path, 'utf8')
const json = (path) => JSON.parse(read(path))
const write = (name, content) => writeFileSync(join(output, name), content)
const dump = (name, value) => write(name, JSON.stringify(value, null, 2) + '\n')

async function command(log, executable, args, options = {}) {
  const { cwd = project, baseURL } = options
  const childEnv = baseURL ? { ...env, DEEPSEEK_BASE_URL: baseURL, DEEPSEEK_API_KEY: testKey } : env
  try {
    const result = await exec(executable, args, { cwd, env: childEnv, timeout: 120_000, maxBuffer: 8 * 1024 * 1024 })
    if (log) {
      write(`${log}.stdout.log`, result.stdout)
      write(`${log}.stderr.log`, result.stderr)
    }
    return result.stdout
  } catch (error) {
    if (log) {
      write(`${log}.stdout.log`, error.stdout ?? '')
      write(`${log}.stderr.log`, error.stderr ?? '')
    }
    throw new Error(`${log ?? executable} failed (${error.signal ?? error.code ?? 'spawn error'}). ${(error.stderr || error.stdout || error.message).trim().slice(-2500)}`, { cause: error })
  }
}

function cli(log, args, baseURL) {
  return command(log, process.execPath, [dsh, ...args], { baseURL })
}

function filesUnder(directory, prefix = '') {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(prefix, entry.name)
    return entry.isDirectory() ? filesUnder(join(directory, entry.name), path) : [path]
  })
}

function texts(content) {
  return typeof content === 'string' ? content : (content ?? []).map((part) => part.text ?? '').join('\n')
}

function requestText(request) {
  return request.messages.map((message) => texts(message.content)).join('\n')
}

function catalog(request) {
  return Array.from(requestText(request).matchAll(/<available_skills>\n([\s\S]*?)\n<\/available_skills>/g),
    ([, body]) => body).join('\n')
}

function assertCatalog(request, names) {
  const entries = catalog(request)
  assert.ok(entries.includes(`- \`${control}\`: `), 'Workspace skill is missing from available_skills')
  assert.ok(request.tools?.some((tool) => (tool.function ?? tool).name === 'skill'), 'The real skill tool is missing')
  const listed = new Set(Array.from(entries.matchAll(/^- `([a-z0-9-]+)`: /gm), ([, name]) => name))
  assert.deepEqual(names.filter((name) => listed.has(name)), [], 'User-only pstack skills leaked into available_skills')
  return entries
}

function assertSkill(request, name, installedSkills) {
  const matches = Array.from(requestText(request).matchAll(
    new RegExp(`<skill_content name="${name}">([\\s\\S]*?)</skill_content>`, 'g'),
  ))
  assert.equal(matches.length, 1, `Expected one slash invocation for /${name}`)
  const block = matches[0][1]
  const base = /^Base directory for this skill: (.+)$/m.exec(block)?.[1]
  assert.ok(base && isAbsolute(base), `/${name} has no absolute Base directory`)
  const physicalBase = realpathSync(base.replaceAll('&lt;', '<').replaceAll('&amp;', '&'))
  assert.equal(physicalBase, join(installedSkills, name), `Wrong installed Base directory for /${name}`)
  const body = /<skill_instructions>\n([\s\S]*?)\n<\/skill_instructions>/.exec(block)?.[1]
  const file = read(join(physicalBase, 'SKILL.md'))
  const frontmatter = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/.exec(file)?.[0]
  assert.ok(frontmatter && body !== undefined, `Missing frontmatter or instructions for /${name}`)
  assert.equal(body.trim(), file.slice(frontmatter.length).trim(), `Wrong instructions for /${name}`)
  return physicalBase
}

function toolResult(request, id) {
  for (const message of request.messages.toReversed()) {
    if (message.role === 'tool' && message.tool_call_id === id) return texts(message.content)
    if (!Array.isArray(message.content)) continue
    const result = message.content.find((part) => part.type === 'tool_result' && part.tool_use_id === id)
    if (result) {
      assert.notEqual(result.is_error, true, `dsh tool ${id} failed: ${texts(result.content)}`)
      return texts(result.content)
    }
  }
  assert.fail(`Missing dsh tool result for ${id}`)
}

function assertRead(request, id, file, expected) {
  const result = toolResult(request, id)
  const envelope = /^<path>([^\n]+)<\/path>\n<type>file<\/type>\n<content>\n([\s\S]*?)\n\n\(End of file - total (\d+) lines\)\n<\/content>$/.exec(result)
  assert.ok(envelope, `Missing complete file content for ${id}: ${result.slice(0, 400)}`)
  assert.equal(realpathSync(resolve(project, envelope[1])), file, `Wrong file returned for ${id}`)
  const lines = expected.replaceAll('\r\n', '\n').replace(/\n$/, '').split('\n')
  assert.equal(Number(envelope[3]), lines.length)
  assert.equal(envelope[2], lines.map((line, index) => `${index + 1}: ${line}`).join('\n'), `Wrong contents for ${id}`)
}

const call = (id, name, input) => ({ id, name, input })

function messagesSSE(model, response) {
  const tool = typeof response !== 'string'
  const block = tool
    ? { type: 'tool_use', id: response.id, name: response.name, input: {} }
    : { type: 'text', text: '' }
  const delta = tool
    ? { type: 'input_json_delta', partial_json: JSON.stringify(response.input) }
    : { type: 'text_delta', text: response }
  return [
    { type: 'message_start', message: { id: 'msg_pstack_e2e', type: 'message', role: 'assistant', model, content: [], stop_reason: null, usage: { input_tokens: 10, output_tokens: 0 } } },
    { type: 'content_block_start', index: 0, content_block: block },
    { type: 'content_block_delta', index: 0, delta },
    { type: 'content_block_stop', index: 0 },
    { type: 'message_delta', delta: { stop_reason: tool ? 'tool_use' : 'end_turn' }, usage: { output_tokens: 5 } },
    { type: 'message_stop' },
  ].map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join('')
}

function openAISSE(model, response) {
  const tool = typeof response !== 'string'
  const delta = tool
    ? { role: 'assistant', tool_calls: [{ index: 0, id: response.id, type: 'function', function: { name: response.name, arguments: JSON.stringify(response.input) } }] }
    : { role: 'assistant', content: response }
  const frame = { id: 'chatcmpl-pstack-e2e', object: 'chat.completion.chunk', created: 1, model }
  const chunks = [
    { ...frame, choices: [{ index: 0, delta, finish_reason: null }] },
    { ...frame, choices: [{ index: 0, delta: {}, finish_reason: tool ? 'tool_calls' : 'stop' }] },
    { ...frame, choices: [], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } },
  ]
  return chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join('') + 'data: [DONE]\n\n'
}

async function fakeModel() {
  const scenarios = new Map()
  const unexpected = []
  const server = createServer(async (req, res) => {
    try {
      const path = new URL(req.url, 'http://127.0.0.1').pathname
      const authorized = req.headers['x-api-key'] === testKey || req.headers.authorization === `Bearer ${testKey}`
      appendFileSync(join(output, 'http.jsonl'), JSON.stringify({ method: req.method, path, authorized }) + '\n')
      assert.ok(authorized, `Unexpected credential on ${req.method} ${path}`)
      if (req.method === 'GET' && path.endsWith('/models')) {
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
          object: 'list', data: [{ id: 'deepseek-flash', object: 'model' }],
        }))
        return
      }
      const match = /^\/([a-z-]+)\/(?:v1\/)?(messages|chat\/completions)$/.exec(path)
      const scenario = match && scenarios.get(match[1])
      assert.ok(req.method === 'POST' && scenario, `Unexpected model route ${req.method} ${path}`)
      let raw = ''
      for await (const chunk of req.setEncoding('utf8')) raw += chunk
      const step = scenario.requests.length + 1
      write(`${match[1]}-request-${step}.json`, raw + '\n')
      const request = JSON.parse(raw)
      scenario.requests.push(request)
      assert.equal(request.stream, true, 'Expected a streaming model request')
      assert.ok(Array.isArray(request.messages) && request.model, 'Missing model or messages')
      let response
      try {
        response = scenario.respond(request, step)
      } catch (error) {
        scenario.error ??= error
        response = 'The local e2e assertion failed.'
      }
      const sse = match[2] === 'messages' ? messagesSSE : openAISSE
      const payload = sse(request.model, response)
      write(`${match[1]}-response-${step}.sse`, payload)
      res.writeHead(200, { 'content-type': 'text/event-stream' }).end(payload)
    } catch (error) {
      unexpected.push(error.message)
      res.writeHead(400).end('Unexpected e2e model request')
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = `http://127.0.0.1:${server.address().port}`
  return { server, url, scenarios, unexpected }
}

async function headless(model, name, profile, task, expectedRequests, respond) {
  const scenario = { requests: [], respond }
  model.scenarios.set(name, scenario)
  const stdout = await cli(name, [profile, '--permission-mode', 'workspace-write', '--approval-policy', 'never', task], `${model.url}/${name}`)
    .catch((error) => { throw scenario.error ?? error })
  if (scenario.error) throw scenario.error
  assert.equal(scenario.requests.length, expectedRequests, `Unexpected number of ${name} model requests`)
  return stdout.trim()
}

async function install(profile, tarball, pkg) {
  await cli(`install-${profile}`, ['plugin', '--profile', profile, 'add', tarball, '--offline', '--ignore-scripts'])
  const profileDir = join(env.DSH_HOME, 'profiles', profile)
  const profilePackage = json(join(profileDir, 'package.json'))
  assert.ok(profilePackage.dsh?.profile?.bundles?.includes(pkg.name), `dsh did not select ${pkg.name} in ${profile}`)
  dump(`profile-${profile}.package.json`, profilePackage)
  const installed = realpathSync(join(profileDir, 'node_modules', pkg.name))
  assert.ok(installed.startsWith(profileDir + '/'), `Installed package escaped the disposable profile: ${installed}`)
  assert.equal(json(join(installed, 'package.json')).version, pkg.version)
  const profilePatch = [
    '- id: session-title-llm',
    '  disabled: true',
    '- id: agent-default-model',
    '  config:',
    '    provider: pstack-e2e',
    '    model: pstack-test',
    '- id: llm-pi-ai',
    '  config:',
    '    providers:',
    '      pstack-e2e:',
    '        apiKeyEnv: DEEPSEEK_API_KEY',
    '        api: openai-completions',
    "        baseURL: !!js process.env.DEEPSEEK_BASE_URL + '/v1'",
    '        models:',
    '          - id: pstack-test',
    '            contextWindow: 1000000',
    '            maxTokens: 4096',
    '            reasoningEfforts: false',
    '',
  ].join('\n')
  // Keep title generation from interleaving unrelated model calls with the tool journey.
  const overlay = join(profileDir, 'cordis.patch.yml')
  assert.equal(read(overlay).replace(/^#.*$/gm, '').trim(), '[]', 'Expected the new profile to have an empty local overlay')
  writeFileSync(overlay, profilePatch)
  write(`profile-${profile}.cordis.patch.yml`, read(overlay))
  return join(installed, 'skills')
}

async function exerciseBugFix(model, installedSkills, names) {
  phase = 'repro'
  const calc = join(project, 'calc.js')
  writeFileSync(calc, broken)
  write('calc.before.js', broken)
  const repro = ['-e', 'console.log(require("./calc.js").add(7, 2))']
  assert.equal((await command('calc-before', process.execPath, repro)).trim(), '5')
  pass('repro', 'calc-before.stdout.log')

  let skillBase
  const stdout = await headless(model, 'bug-fix', 'headless', prompt, 5, (request, step) => {
    phase = 'catalog'
    assertCatalog(request, names)
    pass('catalog', 'Positive control and exact name checks on every model request')
    if (step === 1) {
      phase = 'skill'
      assert.ok(requestText(request).includes(prompt), 'First request omitted the exact task')
      skillBase = assertSkill(request, 'poteto-mode', installedSkills)
      pass('skill', 'bug-fix-request-1.json')
      return call('read_playbook', 'read', { file_path: resolve(skillBase, playbook) })
    }
    if (step === 2) {
      phase = 'playbook'
      const file = resolve(skillBase, playbook)
      assertRead(request, 'read_playbook', file, read(file))
      pass('playbook', 'bug-fix-request-2.json')
      return call('read_principle', 'read', { file_path: resolve(skillBase, principle) })
    }
    if (step === 3) {
      phase = 'principle'
      const file = resolve(skillBase, principle)
      assertRead(request, 'read_principle', file, read(file))
      pass('principle', 'bug-fix-request-3.json')
      return call('read_calc', 'read', { file_path: 'calc.js' })
    }
    if (step === 4) {
      phase = 'calc-read'
      assertRead(request, 'read_calc', calc, broken)
      pass('calc-read', 'bug-fix-request-4.json')
      return call('edit_calc', 'edit', { file_path: 'calc.js', old_string: 'a - b', new_string: 'a + b' })
    }
    phase = 'edit'
    assert.equal(step, 5, 'Unexpected bug-fix model turn')
    assert.match(toolResult(request, 'edit_calc'), /calc\.js has been updated successfully\./)
    pass('edit', 'bug-fix-request-5.json')
    phase = 'final'
    return answer
  })
  assert.equal(stdout, answer)
  pass('final', 'bug-fix.stdout.log')

  phase = 'fixed'
  write('calc.after.js', read(calc))
  assert.equal(read(calc), fixed, 'dsh did not make the exact intended file edit')
  assert.equal((await command('calc-after', process.execPath, repro)).trim(), '9')
  pass('fixed', 'calc.after.js and calc-after.stdout.log')
}

async function exerciseFrontmatter(model, unpacked, pkg, names) {
  const fixtures = [
    ['pstack-e2e-plain', 'pstack-e2e-plain # name comment', 'Plain value # trailing comment', 'Plain value'],
    ['pstack-e2e-single-quoted', "'pstack-e2e-single-quoted'", "'Single quoted: it''s literal # text'", "Single quoted: it's literal # text"],
    ['pstack-e2e-double-quoted', String.raw`"pstack-e2e-\u0064ouble-quoted"`, String.raw`"Double quoted: \"inside\" and \u0062"`, 'Double quoted: "inside" and b'],
    ['pstack-e2e-folded', '>-\n  pstack-e2e-folded', '>-\n  Folded first line\n  folded second line', 'Folded first line folded second line'],
    ['pstack-e2e-literal', '|\n  pstack-e2e-literal', '|\n  Literal first line\n  literal second line', 'Literal first line literal second line'],
  ]
  for (const [name, rawName, rawDescription] of fixtures) {
    const skill = join(unpacked, 'package', 'skills', name)
    mkdirSync(skill)
    writeFileSync(join(skill, 'SKILL.md'), `---\nname: ${rawName}\ndescription: ${rawDescription}\ndisable-model-invocation: false\n---\n\n${name} instructions.\n`)
  }
  const variantArchive = join(output, 'frontmatter-variants.tgz')
  await command('pack-frontmatter', 'tar', ['-czf', variantArchive, '-C', unpacked, 'package'])
  const profile = 'pstack-frontmatter'
  await cli('init-frontmatter', ['--profile', profile, '--from-default-profile', 'headless', '--dump-config'])
  await install(profile, variantArchive, pkg)
  const final = 'Frontmatter catalog verified.'
  assert.equal(await headless(model, 'frontmatter', profile, 'Inspect the test skill catalog.', 1, (request) => {
    const entries = assertCatalog(request, names).split('\n')
    for (const [name, , , expected] of fixtures) {
      assert.ok(entries.includes(`- \`${name}\`: ${expected}`), `Wrong catalog description for ${name}\n${entries.join('\n')}`)
    }
    return final
  }), final)
  pass('frontmatter', 'frontmatter-request-1.json (dsh normalizes catalog description whitespace)')
}

async function run(temp) {
  project = join(temp, 'project')
  env = {
    PATH: process.env.PATH,
    HOME: join(temp, 'home'),
    DSH_HOME: join(temp, 'dsh'),
    DSH_AGENTS_HOME: join(temp, 'agents-home'),
    TMPDIR: join(temp, 'tmp'),
    XDG_CONFIG_HOME: join(temp, 'config'),
    XDG_CACHE_HOME: join(temp, 'cache'),
    XDG_DATA_HOME: join(temp, 'data'),
    XDG_STATE_HOME: join(temp, 'state'),
    CI: '1',
    COPYFILE_DISABLE: '1',
    npm_config_offline: 'true',
    npm_config_update_notifier: 'false',
  }
  for (const dir of [env.HOME, env.DSH_HOME, env.TMPDIR, project]) mkdirSync(dir)
  const controlDir = join(project, '.agents', 'skills', control)
  mkdirSync(controlDir, { recursive: true })
  writeFileSync(join(controlDir, 'SKILL.md'), `---\nname: ${control}\ndescription: Catalog positive control.\n---\n\nThis test skill is visible.\n`)

  phase = 'cli'
  const override = process.env.PSTACK_E2E_DSH
  const configured = override
    ? resolve(override)
    : join((await command('npm-global-root', 'npm', ['root', '-g'])).trim(), '@deepseek-ai/dsh/lib/bin.js')
  metadata['dsh CLI'] = tilde(configured)
  metadata['dsh selection'] = override ? 'PSTACK_E2E_DSH override' : 'npm root -g default'
  try {
    dsh = realpathSync(configured)
  } catch (error) {
    throw new Error(`Cannot read dsh at ${configured}. Set PSTACK_E2E_DSH to the installed dsh lib/bin.js.`, { cause: error })
  }
  metadata['dsh CLI'] = tilde(dsh)
  metadata['dsh version'] = (await cli('dsh-version', ['--version'])).trim()
  assert.match(metadata['dsh version'], /^\d+\.\d+\.\d+/)
  assert.match(await cli('dsh-help', ['--help']), /headless/)
  assert.match(await cli('headless-help', ['--profile', 'headless', '--help']), /task/i)
  pass('cli')

  phase = 'build'
  const upstream = json(join(root, 'upstream.json'))
  metadata['Upstream commit'] = upstream.commit
  metadata['Upstream checkout'] = (await command('upstream-commit', 'git', ['-C', '.upstream', 'rev-parse', 'HEAD'], { cwd: root })).trim()
  assert.equal(metadata['Upstream checkout'], upstream.commit)
  const packageDir = join(output, 'package')
  await command('build', './build.sh', [packageDir], { cwd: root })
  const tarballs = readdirSync(packageDir).filter((file) => file.endsWith('.tgz'))
  assert.equal(tarballs.length, 1, 'Expected one freshly built .tgz')
  const tarball = join(packageDir, tarballs[0])
  metadata.Tarball = relative(root, tarball)
  pass('build', 'build.stdout.log')

  phase = 'archive'
  const listing = await command('archive', 'tar', ['-tzf', tarball])
  const entries = new Set(listing.trimEnd().split('\n'))
  const unpacked = join(temp, 'unpacked')
  mkdirSync(unpacked)
  await command('unpack', 'tar', ['-xzf', tarball, '-C', unpacked])
  const pkg = json(join(unpacked, 'package', 'package.json'))
  metadata.Package = `${pkg.name}@${pkg.version}`
  metadata['engines.dsh'] = pkg.engines?.dsh ?? '(missing)'
  assert.equal(pkg.name, '@precinct/pstack')
  assert.ok(pkg.engines?.dsh, 'Tarball has no engines.dsh range')
  assert.equal(SKILLS.length, upstream.skills.include.length + upstream.local.skills.length)
  assert.equal(upstream.playbooks.include.length, 19)
  assert.equal(upstream.agents.length, 2)
  const expected = [
    'package.json', 'LICENSE', pkg.main, pkg.dsh.bundle.patch,
    ...SKILLS.map((name) => `skills/${name}/SKILL.md`),
    ...upstream.playbooks.include.map((name) => `skills/poteto-mode/playbooks/${name}.md`),
    ...upstream.agents.map((name) => `agents/${name}`),
    ...['skills', 'agents'].flatMap((dir) => filesUnder(join(root, 'plugin', dir), dir)),
  ]
  for (const file of new Set(expected)) assert.ok(entries.has(`package/${file.replace(/^\.\//, '')}`), `Missing from tarball: ${file}`)
  const names = [...SKILLS].sort()
  const packedNames = Array.from(entries).flatMap((entry) => /^package\/skills\/([^/]+)\/SKILL\.md$/.exec(entry)?.slice(1) ?? []).sort()
  assert.deepEqual(packedNames, names, 'The packed skill inventory differs from the upstream allowlist')
  pass('archive', 'archive.stdout.log')

  phase = 'install'
  const installedSkills = await install('headless', tarball, pkg)
  pass('install', 'install-headless.stdout.log and profile-headless.package.json')

  phase = 'isolation'
  const model = await fakeModel()
  metadata['Fake model'] = model.url
  metadata['Model protocol'] = 'OpenAI Chat Completions through the shipped llm-pi-ai provider'
  metadata['Profile adjustment'] = 'Isolated headless profile uses the loopback provider; session-title-llm disabled'
  metadata['Reproduce'] = `TMPDIR=/tmp PSTACK_E2E_DSH=${JSON.stringify(dsh.replace(os.homedir(), "$HOME"))} ./e2e/run.sh "out/e2e-$(date +%Y%m%d-%H%M%S)"`
  try {
    await exerciseBugFix(model, installedSkills, names)

    phase = 'registrations'
    const remaining = names.filter((name) => name !== 'poteto-mode')
    const final = 'Slash registrations verified.'
    const requests = []
    // Bound each prompt's size when the shipped instruction bodies grow.
    for (let offset = 0; offset < remaining.length; offset += 10) {
      const batch = remaining.slice(offset, offset + 10)
      const name = `registrations-${String.fromCharCode(97 + offset / 10)}`
      const task = batch.map((skill) => `/${skill}`).join(' ') + ' Confirm the explicit skill invocations.'
      assert.equal(await headless(model, name, 'headless', task, 1, (request) => {
        assertCatalog(request, names)
        for (const skill of batch) assertSkill(request, skill, installedSkills)
        requests.push({ artifact: `${name}-request-1.json`, skills: batch })
        return final
      }), final)
    }
    dump('registrations.json', [{ artifact: 'bug-fix-request-1.json', skills: ['poteto-mode'] }, ...requests])
    pass('registrations', `registrations.json maps all ${SKILLS.length} names to request artifacts`)

    phase = 'frontmatter'
    await exerciseFrontmatter(model, unpacked, pkg, names)

    phase = 'isolation'
    assert.deepEqual(model.unexpected, [], 'Unexpected calls reached the fake backend')
    const count = Array.from(model.scenarios.values()).reduce((sum, scenario) => sum + scenario.requests.length, 0)
    pass('isolation', `${count} streamed requests; http.jsonl contains route and credential-match evidence`)
  } finally {
    model.server.closeAllConnections()
    await new Promise((done) => model.server.close(done))
  }
}

function writeReport() {
  const escapeCell = (value) => String(value).replaceAll('|', '\\|').replaceAll('\n', ' ')
  const report = [
    '# pstack dsh E2E',
    '',
    `**${failure ? 'FAIL' : 'PASS'}** · ${new Date().toISOString()}`,
    '',
    `Artifacts directory · \`${relative(root, output)}\``,
    '',
    ...Object.entries(metadata).map(([key, value]) => `- ${key} · \`${value}\``),
    '',
    ...(failure ? ['## Failure', '', '~~~text', failure.message, '~~~', ''] : []),
    '## Assertions',
    '',
    '| Assertion | Status | Evidence |',
    '| --- | --- | --- |',
    ...Array.from(checks.values(), ({ label, status, detail }) => `| ${label} | ${status} | ${escapeCell(detail)} |`),
    '',
    'Lifecycle disposal is outside this one-shot CLI check. The process exits and its temporary home is removed. Same-process registry cleanup would require a live unload or reload observation.',
    '',
  ].join('\n')
  write('report.md', report)
  if (!failure) {
    mkdirSync(join(root, 'e2e', 'report'), { recursive: true })
    copyFileSync(join(output, 'report.md'), join(root, 'e2e', 'report', 'latest.md'))
  }
  console.log(`${failure ? 'FAIL' : 'PASS'} · ${join(output, 'report.md')}`)
}

if (process.argv.length !== 3 || process.argv[2].trim() === '') {
  console.error('Usage: [PSTACK_E2E_DSH=/path/to/dsh/lib/bin.js] ./e2e/run.sh <new-output-dir>')
  process.exitCode = 2
} else {
  output = resolve(process.argv[2])
  try {
    mkdirSync(dirname(output), { recursive: true })
    mkdirSync(output)
  } catch (error) {
    console.error(error.code === 'EEXIST' ? `Output path already exists: ${output}` : error.message)
    process.exitCode = 2
  }
  if (!process.exitCode) {
    const temp = realpathSync(mkdtempSync('/tmp/pstack-e2e-'))
    try {
      await run(temp)
    } catch (error) {
      failure = error
      process.exitCode = 1
      if (checks.has(phase)) checks.get(phase).status = 'FAIL'
      console.error(error.message)
    } finally {
      rmSync(temp, { recursive: true, force: true })
      writeReport()
    }
  }
}
