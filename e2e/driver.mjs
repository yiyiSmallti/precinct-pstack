// Real packed plugin + real Index stdio + a local scripted model. Failure modes:
// - missing runtime, wrong tarball inventory/bytes, missing attachments or scripts;
// - legacy bundle metadata, wrong host range, install hooks or runtime dependencies;
// - hidden/duplicate skills, wrong descriptions, lost invocation body/resource base;
// - relative playbook/principle/agent reads resolving outside the extracted package;
// - model claims success without a real edit, or packaged test-strategy cannot run;
// - inherited credentials/config, unexpected model requests, tool/session failures;
// - failed shutdown or hung runtime accepted as success. See FAILURE-MODES.md.
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { appendFileSync, copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const root = fileURLToPath(new URL('../', import.meta.url))
const exec = promisify(execFile)
const upstream = JSON.parse(readFileSync(path.join(root, 'upstream.json'), 'utf8'))
const names = [...upstream.skills.include, ...upstream.local.skills].sort()
const testKey = 'pstack-e2e-local-only'
const control = 'pstack-e2e-visible-control'
const broken = 'exports.add = (a, b) => a - b\n'
const fixed = broken.replace('a - b', 'a + b')
const checks = Object.fromEntries([
  'runtime', 'build', 'archive', 'manifest', 'catalog', 'invocations',
  'playbook', 'principle', 'agents', 'repro', 'edit', 'fixed', 'strategy', 'isolation', 'final',
].map(id => [id, { status: 'NOT RUN', evidence: '' }]))
const metadata = { node: process.version, upstream: upstream.commit }
let output, env, project, phase, failure
const read = file => readFileSync(file, 'utf8')
const json = file => JSON.parse(read(file))
const write = (file, content) => writeFileSync(path.join(output, file), content)
const dump = (file, value) => write(file, JSON.stringify(value, null, 2) + '\n')
const sha = file => createHash('sha256').update(readFileSync(file)).digest('hex')
const pass = (id, evidence) => { checks[id] = { status: 'PASS', evidence } }
const textOf = value => typeof value === 'string' ? value : (value ?? []).map(b => b.text ?? '').join('\n')
const call = (id, name, args) => ({ id, name, args })

async function command(log, executable, args, cwd = project) {
  try {
    const result = await exec(executable, args, { cwd, env, timeout: 120_000, maxBuffer: 16 << 20 })
    write(`${log}.stdout.log`, result.stdout)
    write(`${log}.stderr.log`, result.stderr)
    return result.stdout
  } catch (error) {
    write(`${log}.stdout.log`, error.stdout ?? '')
    write(`${log}.stderr.log`, error.stderr ?? '')
    throw new Error(`${log} failed: ${error.stderr || error.message}`, { cause: error })
  }
}
function filesUnder(dir, prefix = '') {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(prefix, entry.name)
    assert.ok(entry.isFile() || entry.isDirectory(), `Unexpected non-regular file: ${file}`)
    return entry.isDirectory() ? filesUnder(path.join(dir, entry.name), file) : [file]
  }).sort()
}
// Shipped descriptions use plain or quoted single-line scalars. Fail explicitly
// if upstream adds a new form so expected text never comes from Index's parser.
function skill(file) {
  const source = read(file)
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(source)
  assert.ok(match, `Missing frontmatter: ${file}`)
  const raw = /^description: (.+)$/m.exec(match[1])?.[1]
  assert.ok(raw && !/^[>|]/.test(raw), `Unsupported description form: ${file}`)
  const description = raw.startsWith('"') ? JSON.parse(raw) : raw.startsWith("'")
    ? raw.slice(1, -1).replaceAll("''", "'") : raw.replace(/\s+#.*$/, '')
  const hidden = /^disable-model-invocation:\s*(?:true|True|TRUE)\s*$/m.test(match[1])
  return { file, base: path.dirname(file), description, hidden, body: source.slice(match[0].length).trim() }
}
function catalog(request, skills) {
  const system = request.messages.filter(m => ['system', 'developer'].includes(m.role)).map(m => textOf(m.content)).join('\n')
  // Upstream marks most pstack skills disable-model-invocation: they stay out
  // of the model catalog and load only when the user types /name.
  for (const [name, info] of skills) {
    if (info.hidden) {
      assert.ok(!system.includes(`- **${name}** (`), `User-only skill leaked into the model catalog: ${name}`)
      continue
    }
    const line = `- **${name}** (${info.file}): ${info.description}`
    assert.equal(system.split('\n').filter(l => l === line).length, 1, `Missing/duplicate catalog entry or wrong description: ${name}`)
  }
  assert.ok(system.includes(`- **${control}**`), 'Workspace positive control missing')
  for (const name of ['read', 'edit', 'write', 'bash']) {
    assert.ok(request.tools.some(t => t.function.name === name), `Missing Index tool: ${name}`)
  }
}
function invocation(request, name, info) {
  const user = request.messages.filter(m => m.role === 'user').map(m => textOf(m.content)).join('\n')
  const blocks = [...user.matchAll(new RegExp(`<skill_content name="${name}">([\\s\\S]*?)</skill_content>`, 'g'))]
  assert.equal(blocks.length, 1, `Missing/duplicate invocation: ${name}`)
  assert.ok(blocks[0][1].includes(`Base directory for this skill: ${info.base}\n`), `Wrong base: ${name}`)
  assert.ok(blocks[0][1].trimEnd().endsWith(info.body), `Wrong skill body: ${name}`)
  return info.base
}
function result(request, id) {
  const matches = request.messages.filter(m => m.role === 'tool' && m.tool_call_id === id)
  assert.equal(matches.length, 1, `Missing/duplicate result: ${id}`)
  return textOf(matches[0].content)
}
function assertRead(request, id, file) {
  const numbered = read(file).split('\n').map((line, i) => `${i + 1}: ${line}`).join('\n')
  assert.equal(result(request, id), numbered, `Wrong read result: ${file}`)
}

async function modelServer(skills) {
  const scenarios = []
  const errors = []
  let active
  const server = createServer(async (req, res) => {
    try {
      const authorized = req.headers.authorization === `Bearer ${testKey}`
      appendFileSync(path.join(output, 'http.jsonl'), JSON.stringify({ method: req.method, path: req.url, authorized }) + '\n')
      assert.equal(req.method, 'POST')
      assert.equal(req.url, '/v1/chat/completions')
      assert.ok(authorized, 'Wrong fake model credential')
      assert.ok(active, 'Request outside an active scenario')
      let raw = ''
      for await (const chunk of req) raw += chunk
      const request = JSON.parse(raw)
      const step = ++active.requests
      dump(`${active.name}-request-${step}.json`, request)
      assert.equal(request.model, 'pstack-test')
      assert.equal(request.stream, true)
      phase = 'catalog'
      catalog(request, skills)
      const response = active.respond(request, step)
      const tool = typeof response !== 'string'
      const delta = tool ? { tool_calls: [{ index: 0, id: response.id, type: 'function', function: { name: response.name, arguments: JSON.stringify(response.args) } }] } : { content: response }
      const frame = { id: 'pstack-e2e', object: 'chat.completion.chunk', created: 1, model: request.model }
      const chunks = [
        { ...frame, choices: [{ index: 0, delta: { role: 'assistant', ...delta }, finish_reason: null }] },
        { ...frame, choices: [{ index: 0, delta: {}, finish_reason: tool ? 'tool_calls' : 'stop' }] },
      ]
      const sse = chunks.map(c => `data: ${JSON.stringify(c)}\n\n`).join('') + 'data: [DONE]\n\n'
      write(`${active.name}-response-${step}.sse`, sse)
      res.writeHead(200, { 'content-type': 'text/event-stream' }).end(sse)
    } catch (error) {
      errors.push(error)
      res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { message: error.message } }))
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return {
    url: `http://127.0.0.1:${server.address().port}/v1`, errors, scenarios,
    start(name, respond) { active = { name, respond, requests: 0 }; scenarios.push(active); return active },
    end() { active = undefined },
    async close() { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)) },
  }
}

async function runtime(bin, home, skillsDir, model) {
  const frames = [], pending = new Map()
  let nextId = 0, buffer = '', stderr = '', stopped = false
  const child = spawn(process.execPath, [bin, '--home', home], {
    cwd: project, env: {
      ...env, ALCOVE_PLUGIN_SKILL_DIRS: skillsDir,
      ...(process.env.ALCOVE_RUNTIME_MODULES ? { ALCOVE_RUNTIME_MODULES: path.resolve(process.env.ALCOVE_RUNTIME_MODULES) } : {}),
      ALCOVE_CUSTOM_BASE_URL: model.url, ALCOVE_CUSTOM_MODEL: 'pstack-test',
      ALCOVE_CUSTOM_API: 'openai-completions', ALCOVE_CUSTOM_API_KEY: testKey,
      ALCOVE_COMPACTION: '{"auto":false}', ALCOVE_NODE: process.execPath, PSTACK_JEV: 'off',
    }, stdio: ['pipe', 'pipe', 'pipe'],
  })
  const rejectAll = error => { for (const job of pending.values()) job.reject(error); pending.clear() }
  const exited = new Promise(resolve => {
    child.on('error', error => { stopped = true; rejectAll(error); resolve({ error: error.message }) })
    child.on('exit', (code, signal) => { stopped = true; rejectAll(new Error(`Index exited ${code ?? signal}: ${stderr}`)); resolve({ code, signal }) })
  })
  child.stderr.on('data', chunk => { stderr += chunk; appendFileSync(path.join(output, 'index.stderr.log'), chunk) })
  child.stdout.on('data', chunk => {
    appendFileSync(path.join(output, 'index.stdout.jsonl'), chunk)
    buffer += chunk
    let nl
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl); buffer = buffer.slice(nl + 1)
      try {
        const frame = JSON.parse(line)
        frames.push(frame)
        const job = pending.get(frame.id)
        if (job) { pending.delete(frame.id); frame.error ? job.reject(new Error(frame.error.message)) : job.resolve(frame.result) }
      } catch (error) { rejectAll(error); child.kill() }
    }
  })
  child.stdin.on('error', rejectAll)
  async function rpc(method, params = {}) {
    if (stopped) throw new Error(`Index is not running: ${stderr}`)
    const id = ++nextId
    const frame = { jsonrpc: '2.0', id, method, params }
    appendFileSync(path.join(output, 'index.stdin.jsonl'), JSON.stringify(frame) + '\n')
    let timer
    try {
      return await new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`${method} timed out: ${stderr}`)), 30_000)
        pending.set(id, { resolve, reject })
        child.stdin.write(JSON.stringify(frame) + '\n')
      })
    } finally { clearTimeout(timer); pending.delete(id) }
  }
  async function close(graceful = false) {
    try { if (graceful) await rpc('shutdown') } finally {
      if (!graceful && !stopped) child.kill()
      const timer = setTimeout(() => child.kill('SIGKILL'), 5000)
      try {
        const status = await exited
        dump('index-exit.json', status)
        if (graceful) assert.deepEqual(status, { code: 0, signal: null })
      } finally { clearTimeout(timer) }
    }
  }
  try {
    metadata.initialize = await rpc('initialize', { cwd: project, provider: 'custom', model: 'pstack-test' })
  } catch (error) { await close(); throw error }
  return { frames, rpc, close }
}

async function scenario(rt, model, name, prompt, expected, respond) {
  const s = model.start(name, respond)
  await rt.rpc('session/prompt', { sessionId: name, contentBlocks: [{ type: 'text', text: prompt }] })
  await rt.rpc('session/wait', { sessionId: name })
  if (model.errors.length) throw model.errors[0]
  assert.equal(s.requests, expected, `Wrong request count: ${name}`)
  const events = rt.frames.filter(f => f.method === 'session.event' && f.params.sessionId === name).map(f => f.params.event)
  assert.ok(!events.some(e => e.type === 'session/error' || e.type === 'error' || e.data?.reason?.kind === 'error' || e.data?.message?.isError), `Failed runtime event: ${name}`)
  const messages = events.filter(e => e.type === 'assistant/message').map(e => textOf(e.data.message.content))
  assert.equal(messages.at(-1), `${name} verified.`)
  model.end()
}

async function run(temp) {
  phase = 'runtime'
  assert.ok(process.env.PSTACK_E2E_INDEX_BIN, 'Set PSTACK_E2E_INDEX_BIN to the absolute path of Index bin.js (no fallback).')
  assert.ok(path.isAbsolute(process.env.PSTACK_E2E_INDEX_BIN), 'PSTACK_E2E_INDEX_BIN must be an absolute path to Index bin.js')
  let bin
  try { bin = realpathSync(process.env.PSTACK_E2E_INDEX_BIN) } catch {
    throw new Error(`Cannot read PSTACK_E2E_INDEX_BIN: ${process.env.PSTACK_E2E_INDEX_BIN}`)
  }
  metadata.index = bin
  metadata.indexSHA256 = sha(bin)
  metadata.runtimeModules = process.env.ALCOVE_RUNTIME_MODULES ?? '(Index dependencies)'
  project = path.join(temp, 'project')
  const home = path.join(temp, 'home')
  env = {
    PATH: `${path.dirname(process.execPath)}${path.delimiter}${process.env.PATH}`, HOME: home,
    TMPDIR: path.join(temp, 'tmp'), XDG_CONFIG_HOME: path.join(home, 'config'),
    XDG_CACHE_HOME: path.join(home, 'cache'), XDG_DATA_HOME: path.join(home, 'data'),
    XDG_STATE_HOME: path.join(home, 'state'), CI: '1', COPYFILE_DISABLE: '1',
    npm_config_offline: 'true', npm_config_update_notifier: 'false',
  }
  for (const dir of [project, home, env.TMPDIR]) mkdirSync(dir)
  const controlDir = path.join(project, '.agents/skills', control)
  mkdirSync(controlDir, { recursive: true })
  writeFileSync(path.join(controlDir, 'SKILL.md'), `---\nname: ${control}\ndescription: Catalog positive control.\n---\nControl skill.\n`)
  phase = 'build'
  await command('build', './build.sh', [path.join(output, 'package')], root)
  const tarballs = readdirSync(path.join(output, 'package')).filter(f => f.endsWith('.tgz'))
  assert.equal(tarballs.length, 1)
  const tarball = path.join(output, 'package', tarballs[0])
  metadata.tarball = path.relative(root, tarball)
  metadata.tarballSHA256 = sha(tarball)
  pass('build', 'build.stdout.log; fresh tarball, pinned upstream and package reference checks')
  phase = 'archive'
  const listing = await command('archive', 'tar', ['-tzf', tarball])
  const unpacked = path.join(temp, 'unpacked')
  mkdirSync(unpacked)
  await command('unpack', 'tar', ['-xzf', tarball, '-C', unpacked])
  const packed = path.join(unpacked, 'package')
  const pkg = json(path.join(packed, 'package.json'))
  const expected = ['package.json', 'LICENSE', ...['skills', 'agents'].flatMap(dir => filesUnder(path.join(root, 'plugin', dir), dir))].sort()
  assert.deepEqual(listing.trim().split('\n').map(e => e.replace(/^package\//, '')).sort(), expected)
  for (const file of expected) assert.deepEqual(readFileSync(path.join(packed, file)), readFileSync(path.join(root, 'plugin', file)), `Packed bytes differ: ${file}`)
  assert.deepEqual(readdirSync(path.join(packed, 'skills')).sort(), names)
  for (const name of upstream.playbooks.include) assert.ok(expected.includes(`skills/poteto-mode/playbooks/${name}.md`))
  for (const file of upstream.agents) assert.ok(expected.includes(`agents/${file}`))
  pass('archive', `archive.stdout.log: ${names.length} skills, ${upstream.playbooks.include.length} playbooks, ${upstream.agents.length} agents, exact file bytes`)
  phase = 'manifest'
  assert.equal(pkg.name, '@precinct/pstack')
  assert.equal(pkg.alcove.host, '>=0.2.0')
  assert.deepEqual(pkg.alcove.skillDirs, ['skills'])
  assert.ok(pkg.files.includes('agents'))
  for (const key of ['main', 'exports', 'dsh']) assert.ok(!Object.hasOwn(pkg, key), `Legacy manifest key: ${key}`)
  assert.ok(!Object.hasOwn(pkg.engines ?? {}, 'dsh'))
  for (const key of ['dependencies', 'optionalDependencies', 'peerDependencies']) assert.equal(Object.keys(pkg[key] ?? {}).length, 0)
  for (const hook of ['preinstall', 'install', 'postinstall', 'prepare', 'prepublish', 'prepublishOnly', 'prepack', 'postpack']) assert.ok(!Object.hasOwn(pkg.scripts ?? {}, hook), `Lifecycle script: ${hook}`)
  assert.ok(!expected.some(f => f.startsWith('lib/') || f === 'cordis.patch.yml'))
  metadata.package = `${pkg.name}@${pkg.version}`
  pass('manifest', 'package/package.json inside retained tarball; skills and agents only, no bundle/hooks/dependencies')

  const skillsDir = path.join(packed, pkg.alcove.skillDirs[0])
  const skills = new Map(names.map(name => [name, skill(path.join(skillsDir, name, 'SKILL.md'))]))
  const model = await modelServer(skills)
  let rt
  try {
    phase = 'runtime'
    rt = await runtime(bin, home, skillsDir, model)
    pass('runtime', 'index.stdin.jsonl / index.stdout.jsonl: initialize; Index bin SHA-256 in metadata')
    phase = 'invocations'
    const invocations = []
    for (let offset = 0; offset < names.length; offset += 8) {
      const batch = names.slice(offset, offset + 8)
      const name = `invocations-${offset / 8 + 1}`
      await scenario(rt, model, name, batch.map(n => `/${n}`).join(' '), 1, request => {
        phase = 'invocations'
        for (const name of batch) invocation(request, name, skills.get(name))
        return `${name} verified.`
      })
      invocations.push({ skills: batch, artifact: `${name}-request-1.json` })
    }
    dump('invocations.json', invocations)
    pass('invocations', `invocations.json: all ${names.length} complete bodies and extracted resource bases`)

    phase = 'repro'
    writeFileSync(path.join(project, 'calc.js'), broken)
    write('calc.before.js', broken)
    const repro = ['-e', 'console.log(require("./calc.js").add(7, 2))']
    assert.equal((await command('calc-before', process.execPath, repro)).trim(), '5')
    pass('repro', 'calc.before.js; calc-before.stdout.log = 5')
    const poteto = skills.get('poteto-mode'), noComments = skills.get('no-comments')
    phase = 'playbook'
    const template = /`(playbooks\/<title>\.md)`/.exec(poteto.body)?.[1]
    assert.ok(template && poteto.body.includes('Bug fix'), 'Missing bug-fix playbook routing instructions')
    const playbook = template.replace('<title>', 'bug-fix')
    phase = 'principle'
    const principle = /\*\*(principle-fix-root-causes)\*\*/.exec(noComments.body)?.[1]
    assert.ok(principle, 'Missing root-cause principle reference')
    const references = [
      ['playbook', poteto, playbook],
      ['principle', noComments, `../${principle}/SKILL.md`],
      ['agent-poteto', poteto, '../../agents/poteto-agent.md'],
      ['agent-comments', noComments, '../../agents/comment-sicko.md'],
    ].map(([id, owner, relative]) => {
      if (id.startsWith('agent-')) assert.ok(owner.body.includes(relative), `Skill no longer references ${relative}`)
      const file = path.resolve(owner.base, relative)
      assert.ok(file.startsWith(packed + path.sep))
      return { id, file }
    })
    await scenario(rt, model, 'bug-fix', '/poteto-mode /no-comments Fix calc.js add(7, 2).', 7, (request, step) => {
      if (step === 1) {
        invocation(request, 'poteto-mode', poteto)
        invocation(request, 'no-comments', noComments)
      }
      if (step > 1 && step <= 5) {
        const previous = references[step - 2]
        phase = previous.id.startsWith('agent-') ? 'agents' : previous.id
        assertRead(request, previous.id, previous.file)
        if (phase !== 'agents' || step === 5) pass(phase, `bug-fix-request-${step}.json${phase === 'agents' ? ' (both brief reads in requests 4 and 5)' : ''}`)
      }
      if (step <= 4) return call(references[step - 1].id, 'read', { file_path: references[step - 1].file })
      if (step === 5) return call('calc-read', 'read', { file_path: 'calc.js' })
      phase = 'edit'
      if (step === 6) {
        assertRead(request, 'calc-read', path.join(project, 'calc.js'))
        return call('calc-edit', 'edit', { file_path: 'calc.js', old_string: 'a - b', new_string: 'a + b' })
      }
      assert.equal(result(request, 'calc-edit'), `Edited ${path.join(project, 'calc.js')}`)
      pass('edit', 'bug-fix-request-6.json / bug-fix-request-7.json; real Index read and edit results')
      return 'bug-fix verified.'
    })
    phase = 'fixed'
    assert.equal(read(path.join(project, 'calc.js')), fixed)
    write('calc.after.js', read(path.join(project, 'calc.js')))
    assert.equal((await command('calc-after', process.execPath, repro)).trim(), '9')
    pass('fixed', 'calc.after.js; calc-after.stdout.log = 9')

    phase = 'strategy'
    const strategy = skills.get('test-strategy')
    assert.ok(strategy.body.includes('scripts/decide.mjs'))
    const script = path.resolve(strategy.base, 'scripts/decide.mjs')
    await scenario(rt, model, 'strategy', '/test-strategy Pick verification for this file edit.', 2, (request, step) => {
      phase = 'strategy'
      if (step === 1) {
        invocation(request, 'test-strategy', strategy)
        return call('strategy-script', 'read', { file_path: script })
      }
      assertRead(request, 'strategy-script', script)
      return 'strategy verified.'
    })
    // Execute the extracted CLI directly under the same isolated environment.
    // Index's macOS bash tool needs sandbox-exec, which cannot nest inside some
    // CI/agent sandboxes; exercising that sandbox is not a pstack package contract.
    const questions = JSON.parse(await command('strategy-questions', process.execPath, [script, 'questions']))
    assert.ok(questions.questions.crosses_boundary && questions.questions.risk)
    const facts = Object.fromEntries(Object.keys(questions.questions).map(k => [k, 0]))
    Object.assign(facts, { crosses_boundary: 1, user_observable: 1, e2e_harness: 1 })
    writeFileSync(path.join(project, 'facts.json'), JSON.stringify(facts) + '\n')
    dump('strategy-facts.json', facts)
    const decision = JSON.parse(await command('strategy-decide', process.execPath, [
      script, 'decide', '--task', 'Fix add', '--repo', 'Offline E2E fixture',
      '--facts', 'facts.json', '--profile', 'e2e-first',
    ]))
    assert.equal(decision.profile, 'e2e-first')
    assert.equal(decision.judge, 'session model')
    assert.deepEqual(decision.facts, facts)
    assert.deepEqual(decision.strategies.map(s => s.id), ['static', 'e2e'])
    dump('strategy.json', decision)
    pass('strategy', 'strategy-request-2.json: Index read; strategy-questions/decide.stdout.log: extracted CLI exit 0; strategy.json')
    phase = 'isolation'
    assert.deepEqual(model.errors, [])
    pass('catalog', `${[...skills.values()].filter(s => !s.hidden).length} model-invocable skills listed, ${[...skills.values()].filter(s => s.hidden).length} user-only skills absent, on each of ${model.scenarios.reduce((n, s) => n + s.requests, 0)} real model requests`)
    pass('isolation', 'http.jsonl; allowlisted child env; exact request counts per scenario')
    phase = 'final'
    await rt.close(true)
    pass('final', 'index.stdout.jsonl: final messages and shutdown; index-exit.json: exit 0')
  } finally {
    try { if (rt) await rt.close() } finally { await model.close() }
  }
}

function report() {
  const clean = value => JSON.stringify(value, null, 2).replaceAll(os.homedir(), '~')
  const value = { status: failure ? 'FAIL' : 'PASS', date: new Date().toISOString(), metadata, checks, error: failure?.message }
  write('report.json', clean(value) + '\n')
  const md = [
    '# pstack Index E2E', '', `**${value.status}** · ${value.date}`, '',
    `Artifacts: \`${path.relative(root, output)}\``, '',
    ...Object.entries(metadata).map(([k, v]) => `- ${k}: \`${typeof v === 'object' ? JSON.stringify(v) : v}\``), '',
    '| Check | Status | Evidence |', '| --- | --- | --- |',
    ...Object.entries(checks).map(([id, c]) => `| ${id} | ${c.status} | ${c.evidence.replaceAll('|', '\\|')} |`), '',
    ...(failure ? ['Failure: ' + failure.message, ''] : []),
    'Reproduce (use a new output directory):', '', '```sh',
    'PSTACK_E2E_INDEX_BIN=/absolute/path/to/index/bin.js \\',
    'ALCOVE_RUNTIME_MODULES=/absolute/path/to/runtime/node_modules \\',
    '  ./e2e/run.sh out/index-e2e', '```', '',
    'See FAILURE-MODES.md for the full mapping and removed dsh-only checks. This run verifies Index with a fake model; pi/codex and live model quality are outside this harness.', '',
  ].join('\n').replaceAll(os.homedir(), '~')
  write('report.md', md)
  mkdirSync(path.join(root, 'e2e/report'), { recursive: true })
  copyFileSync(path.join(output, 'report.md'), path.join(root, 'e2e/report/latest.md'))
  copyFileSync(path.join(output, 'report.json'), path.join(root, 'e2e/report/latest.json'))
  console.log(`${value.status} · ${path.join(output, 'report.md')}`)
}

if (process.argv.length !== 3 || !process.argv[2].trim()) {
  console.error('Usage: PSTACK_E2E_INDEX_BIN=/absolute/path/to/index/bin.js ./e2e/run.sh <new-output-dir>')
  process.exitCode = 2
} else {
  output = path.resolve(process.argv[2])
  let temp
  try {
    mkdirSync(path.dirname(output), { recursive: true })
    mkdirSync(output)
  } catch (error) { console.error(error.message); process.exitCode = 2 }
  if (!process.exitCode) {
    try {
      temp = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'pstack-e2e-')))
      await run(temp)
      assert.ok(Object.values(checks).every(c => c.status === 'PASS'), 'Not every check completed')
    } catch (error) {
      failure = error; process.exitCode = 1
      if (checks[phase]) checks[phase].status = 'FAIL'
      console.error(error.message)
    } finally {
      if (temp) rmSync(temp, { recursive: true, force: true })
      report()
    }
  }
}
