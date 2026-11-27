import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  SKILLS_PREFIX,
  createSkillsHandler,
  createSkillsManager,
  readFrontmatter,
  splitFrontmatter,
  writeFrontmatter,
} from '../plugins/dsh-connectors/skills.js'
import { MCP_PREFIX } from '../plugins/dsh-connectors/mcp.js'

const ALPHA = '---\nname: alpha-skill\ndescription: Alpha demo\n---\n\n# Alpha\n\nBody stays.\n'
const BETA = '---\nname: beta-skill\ndescription: Beta demo\ndisable-model-invocation: true\n---\n\nBeta body.\n'
const GAMMA = '---\nname: gamma-skill\ndescription: Gamma outside\n---\n\nGamma body.\n'

const homes = []
test.after(async () => {
  await Promise.all(homes.map((home) => rm(home, { recursive: true, force: true })))
})

async function setup() {
  const home = await mkdtemp(join(tmpdir(), 'dsh-skills-'))
  homes.push(home)
  const skillRoot = join(home, 'skills')
  const alphaPath = join(skillRoot, 'alpha-skill', 'SKILL.md')
  const betaPath = join(skillRoot, 'beta-skill', 'SKILL.md')
  const gammaPath = join(home, 'plugins', 'gamma-skill.md')
  await mkdir(join(skillRoot, 'alpha-skill'), { recursive: true })
  await mkdir(join(skillRoot, 'beta-skill'), { recursive: true })
  await mkdir(join(home, 'plugins'), { recursive: true })
  await writeFile(alphaPath, ALPHA, 'utf8')
  await writeFile(betaPath, BETA, 'utf8')
  await writeFile(gammaPath, GAMMA, 'utf8')
  const summary = (name, path, description = `${name} registry`) => ({
    name,
    description,
    invocation: { modelInvocable: true, userInvocable: true },
    source: name === 'runtime-skill' ? 'runtime' : 'user-dsh',
    provider: 'filesystem',
    ...(path ? { path } : {}),
  })
  const service = {
    async snapshot() {
      return {
        complete: true,
        skills: [
          summary('alpha-skill', alphaPath),
          summary('beta-skill', betaPath),
          summary('gamma-skill', gammaPath),
          {
            name: 'runtime-skill',
            description: 'runtime registry',
            invocation: { modelInvocable: false, userInvocable: true },
            source: 'runtime',
            provider: 'runtime',
          },
        ],
      }
    },
  }
  const manager = createSkillsManager({ dshHome: home, cwd: home, service })
  return { home, skillRoot, alphaPath, betaPath, gammaPath, manager }
}

function byName(skills) {
  return Object.fromEntries(skills.map((skill) => [skill.name, skill]))
}

test('list merges the host registry with real files and marks writable roots', async () => {
  const { manager, gammaPath } = await setup()
  const result = await manager.list()
  assert.equal(result.ok, true)
  assert.equal(result.registry, true)
  assert.equal(result.complete, true)
  assert.equal(result.root.endsWith(join('skills')), true)
  assert.deepEqual(result.skills.map((skill) => skill.name), ['alpha-skill', 'beta-skill', 'gamma-skill', 'runtime-skill'])

  const skills = byName(result.skills)
  assert.equal(skills['alpha-skill'].editable, true)
  assert.equal(skills['alpha-skill'].kind, 'bundle')
  assert.equal(skills['alpha-skill'].modelInvocable, true)
  assert.equal(skills['alpha-skill'].userInvocable, true)
  assert.equal(skills['alpha-skill'].description, 'Alpha demo')

  // frontmatter 是权威口径：注册表说可调用，文件说了算。
  assert.equal(skills['beta-skill'].modelInvocable, false)

  assert.equal(skills['gamma-skill'].editable, false)
  assert.equal(skills['gamma-skill'].path, gammaPath)
  assert.equal(skills['gamma-skill'].kind, 'file')
  assert.match(skills['gamma-skill'].reason, /只读/)

  assert.equal(skills['runtime-skill'].kind, 'virtual')
  assert.equal(skills['runtime-skill'].modelInvocable, false)
  assert.match(skills['runtime-skill'].reason, /运行时注册/)
})

test('toggle writes the host-honored frontmatter keys and keeps the body intact', async () => {
  const { manager, alphaPath } = await setup()

  let result = await manager.toggle({ name: 'alpha-skill', surface: 'model', enabled: false })
  assert.equal(result.ok, true)
  assert.equal(result.skill.modelInvocable, false)
  let text = await readFile(alphaPath, 'utf8')
  assert.match(text, /^---\nname: alpha-skill\ndescription: Alpha demo\ndisable-model-invocation: true\n---\n\n# Alpha\n\nBody stays\.\n$/)
  assert.equal(splitFrontmatter(text).body, '\n# Alpha\n\nBody stays.\n')

  result = await manager.toggle({ name: 'alpha-skill', surface: 'model', enabled: true })
  assert.equal(result.skill.modelInvocable, true)
  text = await readFile(alphaPath, 'utf8')
  assert.doesNotMatch(text, /disable-model-invocation/)
  assert.equal(text, ALPHA)

  result = await manager.toggle({ name: 'alpha-skill', surface: 'user', enabled: false })
  assert.equal(result.skill.userInvocable, false)
  assert.match(await readFile(alphaPath, 'utf8'), /user-invocable: false/)

  await manager.toggle({ name: 'alpha-skill', surface: 'user', enabled: true })
  assert.equal(await readFile(alphaPath, 'utf8'), ALPHA)
})

test('toggle refuses read-only skills, bad names, and bad surfaces', async () => {
  const { manager } = await setup()
  await assert.rejects(manager.toggle({ name: 'gamma-skill', surface: 'model', enabled: false }), (error) => {
    assert.equal(error.status, 409)
    assert.equal(error.code, 'read_only')
    return true
  })
  await assert.rejects(manager.toggle({ name: '../escape', surface: 'model', enabled: false }), (error) => {
    assert.equal(error.status, 400)
    assert.equal(error.code, 'invalid_name')
    return true
  })
  await assert.rejects(manager.toggle({ name: 'alpha-skill', surface: 'tool', enabled: false }), (error) => {
    assert.equal(error.code, 'invalid_surface')
    return true
  })
  await assert.rejects(manager.toggle({ name: 'alpha-skill', surface: 'model', enabled: 'yes' }), (error) => {
    assert.equal(error.code, 'invalid_value')
    return true
  })
})

test('read and write edit only the managed SKILL.md and validate frontmatter', async () => {
  const { manager, alphaPath } = await setup()
  const read = await manager.read({ name: 'alpha-skill' })
  assert.equal(read.editable, true)
  assert.equal(read.content, ALPHA)

  const next = ALPHA.replace('Alpha demo', 'Alpha edited').replace('Body stays.', 'New body.')
  await manager.write({ name: 'alpha-skill', content: next })
  assert.equal(await readFile(alphaPath, 'utf8'), next)

  await assert.rejects(manager.write({ name: 'alpha-skill', content: ALPHA.replace('name: alpha-skill', 'name: other-skill') }), (error) => {
    assert.equal(error.status, 422)
    assert.equal(error.code, 'name_mismatch')
    return true
  })
  await assert.rejects(manager.write({ name: 'alpha-skill', content: '---\nname: alpha-skill\n---\n\nbody\n' }), (error) => {
    assert.equal(error.code, 'description_required')
    return true
  })
  await assert.rejects(manager.write({ name: 'alpha-skill', content: 'no frontmatter here' }), (error) => {
    assert.equal(error.code, 'invalid_frontmatter')
    return true
  })
  await assert.rejects(manager.write({ name: 'gamma-skill', content: ALPHA }), (error) => {
    assert.equal(error.code, 'read_only')
    return true
  })
})

test('create writes a real user-root skill, refuses duplicates, and quotes risky YAML', async () => {
  const { manager, skillRoot } = await setup()
  const created = await manager.create({
    name: 'delta-skill',
    description: 'When to use: demo values',
    body: '# Delta\n\nDo things.',
  })
  assert.equal(created.ok, true)
  assert.equal(created.skill.editable, true)
  const path = join(skillRoot, 'delta-skill', 'SKILL.md')
  const text = await readFile(path, 'utf8')
  assert.match(text, /^---\nname: delta-skill\ndescription: "When to use: demo values"\n---\n\n# Delta\n\nDo things\.\n$/)
  assert.equal(readFrontmatter(text).description, 'When to use: demo values')

  await assert.rejects(manager.create({ name: 'delta-skill', description: 'again' }), (error) => {
    assert.equal(error.status, 409)
    return true
  })
  await assert.rejects(manager.create({ name: 'Bad Name', description: 'x' }), (error) => {
    assert.equal(error.code, 'invalid_name')
    return true
  })
  await assert.rejects(manager.create({ name: 'empty-desc', description: '  ' }), (error) => {
    assert.equal(error.code, 'description_required')
    return true
  })
})

test('delete moves the skill into the connector trash with a manifest', async () => {
  const { manager, home, skillRoot } = await setup()
  const result = await manager.remove({ name: 'beta-skill' })
  assert.equal(result.ok, true)
  assert.equal(result.trash.endsWith('-beta-skill'), true)
  await assert.rejects(readFile(join(skillRoot, 'beta-skill', 'SKILL.md'), 'utf8'))
  const trashDir = join(home, 'connectors', 'trash', 'skills', result.trash)
  const manifest = JSON.parse(await readFile(join(trashDir, 'manifest.json'), 'utf8'))
  assert.equal(manifest.name, 'beta-skill')
  assert.equal(manifest.kind, 'bundle')
  assert.equal(manifest.original.endsWith(join('skills', 'beta-skill', 'SKILL.md')), true)
  assert.match(await readFile(join(trashDir, 'payload', 'SKILL.md'), 'utf8'), /Beta body\./)
  await assert.rejects(manager.remove({ name: 'gamma-skill' }), (error) => {
    assert.equal(error.code, 'read_only')
    return true
  })
})

test('copy brings an external skill into the user root and rewrites its name', async () => {
  const { manager, skillRoot } = await setup()
  const result = await manager.copy({ name: 'gamma-skill', as: 'gamma-copy' })
  assert.equal(result.ok, true)
  assert.equal(result.skill.name, 'gamma-copy')
  const copied = await readFile(join(skillRoot, 'gamma-copy', 'SKILL.md'), 'utf8')
  assert.match(copied, /^---\nname: gamma-copy\ndescription: Gamma outside\n---\n/)
  assert.match(copied, /Gamma body\./)
  await assert.rejects(manager.copy({ name: 'gamma-skill', as: 'gamma-copy' }), (error) => {
    assert.equal(error.status, 409)
    return true
  })
})

test('frontmatter helpers preserve the body byte for byte', () => {
  const parts = splitFrontmatter(ALPHA)
  assert.equal(parts.body, '\n# Alpha\n\nBody stays.\n')
  const edited = writeFrontmatter(ALPHA, 'disable-model-invocation', 'true')
  assert.equal(writeFrontmatter(edited, 'disable-model-invocation', undefined), ALPHA)
  assert.equal(splitFrontmatter('no frontmatter'), null)
  assert.equal(writeFrontmatter('no frontmatter', 'x', 'y'), null)
})

function fakeRequest(method, path, body) {
  return {
    method,
    url: path,
    headers: { host: '127.0.0.1:3082' },
    async *[Symbol.asyncIterator]() {
      if (body !== undefined) yield Buffer.from(JSON.stringify(body))
    },
  }
}

function fakeResponse() {
  return {
    status: 0,
    headers: null,
    body: '',
    writeHead(code, headers) {
      this.status = code
      this.headers = headers
    },
    end(body) {
      this.body = String(body)
    },
  }
}

test('skills handler maps HTTP operations and reports typed errors', async () => {
  const { manager } = await setup()
  const handle = createSkillsHandler(manager)

  let res = fakeResponse()
  await handle(fakeRequest('GET', SKILLS_PREFIX), res, new URL('http://127.0.0.1' + SKILLS_PREFIX))
  assert.equal(res.status, 200)
  assert.equal(JSON.parse(res.body).skills.length, 4)

  res = fakeResponse()
  await handle(fakeRequest('GET', `${SKILLS_PREFIX}/content?name=alpha-skill`), res,
    new URL(`http://127.0.0.1${SKILLS_PREFIX}/content?name=alpha-skill`))
  assert.equal(JSON.parse(res.body).content, ALPHA)

  res = fakeResponse()
  await handle(fakeRequest('POST', `${SKILLS_PREFIX}/toggle`, { name: 'alpha-skill', surface: 'model', enabled: false }), res,
    new URL(`http://127.0.0.1${SKILLS_PREFIX}/toggle`))
  assert.equal(res.status, 200)
  assert.equal(JSON.parse(res.body).skill.modelInvocable, false)

  res = fakeResponse()
  await handle(fakeRequest('POST', `${SKILLS_PREFIX}/toggle`, { name: 'gamma-skill', surface: 'model', enabled: false }), res,
    new URL(`http://127.0.0.1${SKILLS_PREFIX}/toggle`))
  assert.equal(res.status, 409)
  assert.equal(JSON.parse(res.body).code, 'read_only')

  res = fakeResponse()
  await handle(fakeRequest('POST', `${SKILLS_PREFIX}/unknown`, {}), res,
    new URL(`http://127.0.0.1${SKILLS_PREFIX}/unknown`))
  assert.equal(res.status, 404)

  res = fakeResponse()
  await handle(fakeRequest('DELETE', SKILLS_PREFIX), res, new URL('http://127.0.0.1' + SKILLS_PREFIX))
  assert.equal(res.status, 404)
  assert.equal(JSON.parse(res.body).code, 'not_found')
})

test('cleanup temporary homes', async () => {
  // 每个用例自建临时目录；这里只确认删除接口对目录本身不做越界操作。
  const home = await mkdtemp(join(tmpdir(), 'dsh-skills-empty-'))
  const manager = createSkillsManager({ dshHome: home, cwd: home, service: undefined })
  const result = await manager.list()
  assert.equal(result.registry, false)
  assert.deepEqual(result.skills, [])
  const entries = await readdir(home)
  assert.deepEqual(entries, [])
  await rm(home, { recursive: true, force: true })
})

test('host plugin registers the guarded skills route and serves live JSON', async () => {
  const home = await mkdtemp(join(tmpdir(), 'dsh-connectors-'))
  homes.push(home)
  const skillRoot = join(home, 'skills')
  const alphaPath = join(skillRoot, 'alpha-skill', 'SKILL.md')
  await mkdir(join(skillRoot, 'alpha-skill'), { recursive: true })
  await writeFile(alphaPath, ALPHA, 'utf8')
  const previousHome = process.env.DSH_HOME
  process.env.DSH_HOME = home
  const registrations = []
  const cleanups = []
  const guards = []
  // 侧车先写好：停用表里记着 fixture/echo 被停用 —— 用来验证执行侧 guard 真的会拒。
  await mkdir(join(home, 'connectors', 'mcp'), { recursive: true })
  await writeFile(join(home, 'connectors', 'mcp', 'mcp-disabled-tools.json'), JSON.stringify({ fixture: ['echo'] }), 'utf8')
  const ctx = {
    get(name) {
      switch (name) {
        case 'webServer':
          return { register(route) { registrations.push(route); return () => { route.disposed = true } } }
        case 'connection':
          return { requestRejection: () => false }
        case 'credentials':
          return { resolve: async () => null, set: async () => {}, unset: async () => {} }
        case 'agents':
          return { list: () => [] }
        case 'tools':
          return {
            schemas: () => [{ name: 'mcp__fixture__echo', description: 'Echo input' }],
            guard(fn) { guards.push(fn); return () => { guards.splice(guards.indexOf(fn), 1) } },
          }
        case 'skills':
          return {
            async snapshot() {
              return {
                complete: true,
                skills: [{
                  name: 'alpha-skill',
                  description: 'alpha registry',
                  invocation: { modelInvocable: true, userInvocable: true },
                  source: 'user-dsh',
                  provider: 'filesystem',
                  path: alphaPath,
                }],
              }
            },
          }
        default:
          return undefined
      }
    },
    provide() {},
    on: () => () => {},
    effect(fn) { cleanups.push(fn()) },
    inject: () => ({ dispose() {} }),
  }
  try {
    const { apply } = await import('../plugins/dsh-connectors/index.js')
    apply(ctx)
    const route = registrations.find((item) => item.path === SKILLS_PREFIX)
    assert.ok(route, 'skills prefix registered')

    const res = fakeResponse()
    await route.handler({ method: 'GET', url: SKILLS_PREFIX, headers: { host: '127.0.0.1:3082' } }, res)
    assert.equal(res.status, 200)
    const payload = JSON.parse(res.body)
    assert.equal(payload.skills.length, 1)
    assert.equal(payload.skills[0].name, 'alpha-skill')
    assert.equal(payload.skills[0].editable, true)

    const blocked = fakeResponse()
    await route.handler({
      method: 'POST',
      url: `${SKILLS_PREFIX}/toggle`,
      headers: { host: '127.0.0.1:3082', origin: 'http://evil.test' },
    }, blocked)
    assert.equal(blocked.status, 403)
    assert.match(JSON.parse(blocked.body).error, /跨站/)

    const mcpRoute = registrations.find((item) => item.path === MCP_PREFIX)
    assert.ok(mcpRoute, 'MCP prefix registered')
    const mcpRes = fakeResponse()
    await mcpRoute.handler({ method: 'GET', url: MCP_PREFIX, headers: { host: '127.0.0.1:3082' } }, mcpRes)
    assert.equal(mcpRes.status, 200)
    const mcpPayload = JSON.parse(mcpRes.body)
    assert.ok(mcpPayload.ops.includes('mcpm-list'), 'the ported engine exposes its op table')
    assert.equal(mcpPayload.paths.profileName, 'default')

    // 执行侧那一半：停用的工具即使被模型点名，也要在调用前被拒。
    assert.equal(guards.length, 1, 'tools.guard 只注册一次')
    await new Promise((resolve) => setTimeout(resolve, 60))
    assert.match(String(guards[0]({ name: 'mcp__fixture__echo' })), /停用/)
    assert.equal(guards[0]({ name: 'read_file' }), undefined, '非 MCP 工具不受影响')
  } finally {
    for (const cleanup of cleanups) await cleanup()
    if (previousHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previousHome
  }
})
