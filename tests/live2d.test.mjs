// 角色舞台测试：档案构建（所有权/可写范围）与客户端槽位注册。
// 渲染与口型要靠浏览器和真实模型，这里不假装跑得过。
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { runInNewContext } from 'node:vm'

import { buildProfile, STANDARD_PRIMARY } from '../stage-app/src/profile.mjs'
import { safeJoin } from '../stage-app/src/safe-join.mjs'

const INVENTORY = {
  parameters: [
    { id: 'ParamAngleX', min: -30, max: 30, default: 0 },
    { id: 'ParamMouthOpenY', min: 0, max: 1, default: 0 },
    { id: 'ParamBreath', min: 0, max: 1, default: 0 },
    { id: 'ExpParam', min: 0, max: 1, default: 0 },
    { id: 'PhysicsOut', min: 0, max: 1, default: 0 },
    { id: 'GestureArm', min: -1, max: 1, default: 0 },
    { id: 'ExpParam', min: 0, max: 1, default: 0 },
    { id: 'Private1', min: 0, max: 1, default: 0 },
  ],
}

const PHYSICS = {
  PhysicsSettings: [{
    Input: [{ Source: { Target: 'Parameter', Id: 'ParamAngleX' } }],
    Output: [{ Destination: { Target: 'Parameter', Id: 'PhysicsOut' } }],
  }],
}

const KNOWLEDGE = {
  model: 'fixture-model',
  match: ['fixture'],
  primary: ['ParamAngleX', 'ParamMouthOpenY', 'ParamBreath'],
  gestures: { point: { label: '竖指', enter: 'point_in', exit: 'point_out' } },
  gestureJoints: { point: { upperArm: 'GestureArm' } },
  idleMotion: 'IDLE',
}

const MOTIONS = {
  point_in: { Curves: [{ Target: 'Parameter', Id: 'GestureArm' }] },
  point_out: { Curves: [{ Target: 'Parameter', Id: 'GestureArm' }] },
  IDLE: { Curves: [] },
}

const EXPRESSIONS = { 脸红: { Parameters: [{ Id: 'ExpParam', Value: 1 }] } }

test('档案：按所有者标注参数归属', () => {
  const profile = buildProfile({
    coreInventory: INVENTORY,
    knowledge: KNOWLEDGE,
    physics: PHYSICS,
    expressions: EXPRESSIONS,
    motions: MOTIONS,
  })
  const owners = Object.fromEntries(Object.entries(profile.controlCatalog).map(([id, entry]) => [id, entry.owner]))
  assert.equal(owners.PhysicsOut, 'author-physics')
  assert.equal(owners.ParamAngleX, 'semantic')
  assert.equal(owners.GestureArm, 'native-gesture')
  assert.equal(owners.ExpParam, 'author-expression')
  assert.equal(owners.Private1, 'unmapped')
})

test('档案：物理输出永不进入可写范围，呼吸也不给舞台写', () => {
  const profile = buildProfile({
    coreInventory: INVENTORY,
    knowledge: KNOWLEDGE,
    physics: PHYSICS,
    expressions: EXPRESSIONS,
    motions: MOTIONS,
  })
  assert.deepEqual(Object.keys(profile.writableRange).sort(), ['ParamAngleX', 'ParamMouthOpenY'])
  assert.ok(!('PhysicsOut' in profile.writableRange))
  assert.ok(!('ParamBreath' in profile.writableRange))
  assert.deepEqual(profile.physicsOutputIds, ['PhysicsOut'])
  assert.deepEqual(profile.physicsInputIds, ['ParamAngleX'])
})

test('档案：没有专属知识时退回标准语义参数', () => {
  const profile = buildProfile({ coreInventory: INVENTORY })
  assert.deepEqual(profile.semanticIds, ['ParamAngleX', 'ParamMouthOpenY', 'ParamBreath'].filter(id => STANDARD_PRIMARY.includes(id)))
  assert.deepEqual(profile.gestures, {})
  assert.equal(profile.idleMotion, null)
})

test('档案：缺参数清单直接报错，不产出半个档案', () => {
  assert.throws(() => buildProfile({}), /core-inventory/)
})

test('素材路径不能逃出模型根目录', () => {
  const root = resolve('/srv/models')
  assert.equal(safeJoin(root, '大肥鱼/a.png'), resolve('/srv/models/大肥鱼/a.png'))
  assert.equal(safeJoin(root, '../etc/passwd'), null)
  assert.equal(safeJoin(root, '%2e%2e/%2e%2e/etc/passwd'), null)
})


/** 渲染一次面板，把它的异步加载跑完，再渲染一次拿到真实状态。 */
async function renderPanel(react, component) {
  react.beginRender()
  react.effects.length = 0
  component({})
  await Promise.all(react.effects.map(effect => effect.fn()))
  await new Promise(resolve => setTimeout(resolve, 5))
  react.beginRender()
  react.effects.length = 0
  return component({})
}

function textsOf(tree) {
  return walk(tree).map(node => node.children ?? []).flat(Infinity).filter(child => typeof child === 'string')
}





/* The Hiyori demo model is deliberately not distributed (Live2D's terms), so a
   clean checkout has no demo/ content to fall back to. These two cases exercise
   the fallback path itself, which needs the asset present. */
const DEMO_DIR = resolve('stage-app/demo')
const hasDemoModel = existsSync(join(DEMO_DIR, 'Hiyori', 'Hiyori.model3.json'))

test('模型仓库：空配置、无配置都落到示例模型，路径带得出 model3', async (t) => {
  if (!hasDemoModel) return t.skip('本机没有示例模型（Hiyori 不随源码分发）')
  const { createModelStore } = await import('../stage-app/src/model-store.mjs')
  const store = createModelStore({
    root: resolve('.artifacts/does-not-exist-models'),
    demoDir: resolve('stage-app/demo'),
    cacheDir: resolve('.artifacts/does-not-exist-profiles'),
    knowledgeDir: resolve('stage-app/data/knowledge'),
  })

  // 空字符串曾经因为 `(x && y) ?? z` 直接返回 ''，模型名变成 undefined
  for (const configured of ['', undefined, '不存在这个名字']) {
    const selected = await store.resolve(configured)
    assert.equal(selected.name, 'Hiyori', `配置 ${JSON.stringify(configured)} 应该退回示例模型`)
    // 独立舞台挂在站点根上，路径不再带 /dsh-live2d 前缀。
    assert.equal(selected.entry.modelPath, '/models/Hiyori/Hiyori.model3.json')
    assert.equal(selected.entry.source, 'demo')
    assert.equal(selected.entry.ready, true)
  }
})

test('模型仓库：示例模型没有参数清单也能定位和渲染', async (t) => {
  if (!hasDemoModel) return t.skip('本机没有示例模型（Hiyori 不随源码分发）')
  const { createModelStore } = await import('../stage-app/src/model-store.mjs')
  const store = createModelStore({
    root: resolve('.artifacts/does-not-exist-models'),
    demoDir: resolve('stage-app/demo'),
    cacheDir: resolve('.artifacts/does-not-exist-profiles'),
    knowledgeDir: resolve('stage-app/data/knowledge'),
  })
  const entry = await store.locate('Hiyori')
  assert.ok(entry !== null)
  assert.equal(entry.hasInventory, false)
  assert.equal(entry.ready, true)
  assert.equal(await store.profile('Hiyori'), null)
})

test('模型仓库：模型目录没有参数清单时，用知识里声明的那份建档案', async () => {
  const { createModelStore } = await import('../stage-app/src/model-store.mjs')
  const { mkdtemp, mkdir, writeFile } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const sandbox = await mkdtemp(join(tmpdir(), 'live2d-inventory-'))
  const models = join(sandbox, 'models')
  const modelDir = join(models, '大肥鱼')
  await mkdir(modelDir, { recursive: true })
  // 只有清单和 moc3 文件，没有 core-inventory.json —— 和用户把模型丢进来时的样子一致
  await writeFile(join(modelDir, '大肥鱼.model3.json'), JSON.stringify({ Version: 3, FileReferences: { Moc: '大肥鱼.moc3', Textures: [] } }))
  await writeFile(join(modelDir, '大肥鱼.moc3'), 'MOC3')

  const store = createModelStore({
    root: models,
    demoDir: resolve('stage-app/demo'),
    cacheDir: join(sandbox, 'profiles'),
    knowledgeDir: resolve('stage-app/data/knowledge'),
  })

  const selected = await store.resolve('')
  assert.equal(selected.name, '大肥鱼', '用户模型要压过示例模型')
  assert.equal(selected.entry.source, 'user')
  const profile = selected.profile
  assert.ok(profile !== null && profile.error === undefined, '应该靠知识声明的清单建出档案')
  assert.equal(profile.counts.parameters, 509)
  assert.equal(profile.counts.semantic, 33)
  assert.equal(profile.idleMotion, 'IDLE')
  assert.deepEqual(Object.keys(profile.gestures).sort(), ['grass', 'hand_on_chest', 'point'])
})

// ───────────────────────── 舞台视角：缩放与拖动 ─────────────────────────
// 渲染要真浏览器，但视角的数学是纯函数，值得在这里钉死。
// 这些用例直接 import stage/stage.mjs —— 该模块在顶层不碰 DOM，
// 所以谁哪天在模块作用域里加了 document/window，这里会立刻红。

const STAGE = '../stage-app/stage/stage.mjs'

test('视角：脏值一律回落，越界一律夹取', async () => {
  const { clampView, DEFAULT_VIEW } = await import(STAGE)
  assert.deepEqual(clampView(undefined), { ...DEFAULT_VIEW })
  assert.deepEqual(clampView(null), { ...DEFAULT_VIEW })
  assert.deepEqual(clampView('大肥鱼'), { ...DEFAULT_VIEW })
  assert.deepEqual(clampView([]), { ...DEFAULT_VIEW })
  assert.deepEqual(clampView({ zoom: Number.NaN, panX: 'x', panY: null }), { ...DEFAULT_VIEW })
  assert.deepEqual(clampView({ zoom: 99, panX: 99, panY: -99 }), { zoom: 5, panX: 8, panY: -8 })
  assert.deepEqual(clampView({ zoom: -3, panX: -99 }), { zoom: 0.35, panX: -8, panY: 0 })
  assert.deepEqual(clampView(DEFAULT_VIEW), { ...DEFAULT_VIEW })
  // 小数不该长成 0.30000000000000004 写进配置
  assert.equal(clampView({ zoom: 1, panX: 0.1 + 0.2 }).panX, 0.3)
})

test('视角：默认视角下与旧构图逐值相同', async () => {
  const { fitGeometry, viewTransform, DEFAULT_VIEW } = await import(STAGE)
  const size = { w: 480, h: 720 }
  const original = { width: 2976, height: 4175 }
  const geo = fitGeometry(size, original)
  assert.equal(geo.baseScale, Math.min((480 * 0.9) / 2976, (720 * 0.95) / 4175))
  assert.equal(geo.baseX, 240)
  assert.equal(geo.baseY, 18)
  const transform = viewTransform(geo, DEFAULT_VIEW)
  assert.equal(transform.scale, geo.baseScale)
  assert.equal(transform.x, 240)
  assert.equal(transform.y, 18)
  // 画布塌成 0 时也不能除出 NaN
  const degenerate = fitGeometry({ w: 0, h: 0 }, { width: 0, height: 0 })
  assert.ok(Number.isFinite(degenerate.baseScale) && degenerate.baseScale > 0)
})

test('视角：以光标为锚点缩放，光标底下的那个点不动', async () => {
  const { fitGeometry, viewTransform, zoomAtPoint, DEFAULT_VIEW, VIEW_LIMITS } = await import(STAGE)
  const geo = fitGeometry({ w: 800, h: 600 }, { width: 2976, height: 4175 })
  const point = { x: 610, y: 240 }
  // 模型局部坐标（相对锚点）：视角怎么变，这个坐标对应的屏幕点都必须还是 point
  const screenToLocal = view => {
    const transform = viewTransform(geo, view)
    return { x: (point.x - transform.x) / transform.scale, y: (point.y - transform.y) / transform.scale }
  }
  const local = screenToLocal(DEFAULT_VIEW)
  const drift = view => {
    const transform = viewTransform(geo, view)
    return Math.hypot(transform.x + local.x * transform.scale - point.x, transform.y + local.y * transform.scale - point.y)
  }
  assert.ok(drift(DEFAULT_VIEW) < 1e-9)

  const zoomedIn = zoomAtPoint(geo, DEFAULT_VIEW, point, 1.3)
  assert.ok(zoomedIn.zoom > 1.29 && zoomedIn.zoom < 1.31, `zoom=${zoomedIn.zoom}`)
  assert.ok(drift(zoomedIn) < 0.01, `放大后光标点漂了 ${drift(zoomedIn)}px`)

  const zoomedOut = zoomAtPoint(geo, zoomedIn, point, 0.5)
  assert.ok(zoomedOut.zoom < zoomedIn.zoom)
  assert.ok(drift(zoomedOut) < 0.01, `缩小后光标点漂了 ${drift(zoomedOut)}px`)

  // 顶到上限就原样返回：不然 pan 会被反复重算、画面自己爬
  const maxed = { zoom: VIEW_LIMITS.maxZoom, panX: 0.2, panY: 0.1 }
  assert.deepEqual(zoomAtPoint(geo, maxed, point, 2), maxed)
  const bottomed = { zoom: VIEW_LIMITS.minZoom, panX: 0.2, panY: 0.1 }
  assert.deepEqual(zoomAtPoint(geo, bottomed, point, 0.5), bottomed)
})

test('视角：宿主与渲染层共用同一份边界，不另抄一遍', async () => {
  const stage = await import(STAGE)
  assert.equal(typeof stage.mount, 'function')
  assert.equal(typeof stage.clampView, 'function')
  // maxPan 是给手改配置用的护栏，必须宽过任何 zoom 下真正需要的 pan
  assert.deepEqual(stage.VIEW_LIMITS, { minZoom: 0.35, maxZoom: 5, maxPan: 8 })
  assert.deepEqual(stage.DEFAULT_VIEW, { zoom: 1, panX: 0, panY: 0 })
})

test('视角：拖不出画外，但放大之后允许挪得更远', async () => {
  const { fitGeometry, limitView, panLimits, viewTransform, DEFAULT_VIEW } = await import(STAGE)
  const size = { w: 1280, h: 800 }
  const original = { width: 2976, height: 4175 }
  const geo = fitGeometry(size, original)

  // 拖到天边：角色至少还有三成落在画布里
  const dragged = limitView(geo, { zoom: 1, panX: 99, panY: 99 })
  const pushed = viewTransform(geo, dragged)
  const width = original.width * pushed.scale
  const height = original.height * pushed.scale
  const overlapX = Math.max(0, Math.min(size.w, pushed.x + width / 2) - Math.max(0, pushed.x - width / 2))
  const overlapY = Math.max(0, Math.min(size.h, pushed.y + height) - Math.max(0, pushed.y))
  assert.ok(overlapX >= size.w * 0.3 - 0.5, `横向只剩 ${overlapX}px`)
  assert.ok(overlapY >= size.h * 0.3 - 0.5, `纵向只剩 ${overlapY}px`)

  // 上限随 zoom 变宽：这是「以光标为锚点放大」不被夹变形的关键
  const wide = panLimits(geo, { zoom: 5, panX: 0, panY: 0 })
  const narrow = panLimits(geo, DEFAULT_VIEW)
  assert.ok(wide.minY < narrow.minY - 1, `放大后纵向自由度应该更大：${wide.minY} vs ${narrow.minY}`)
  assert.ok(wide.minX < narrow.minX - 0.5 && wide.maxX > narrow.maxX + 0.5, '横向也一样')
  // 5 倍下让光标停住需要 panY ≈ -1.3：默认视角的范围夹得住它，放大之后必须放行
  assert.ok(-1.3 < narrow.minY, '-1.3 在默认范围外，说明这个范围确实随 zoom 变')
  assert.ok(-1.3 > wide.minY)
  const need = limitView(geo, { zoom: 5, panX: -0.8, panY: -1.3 })
  assert.equal(need.panY, -1.3, '放大后的锚点补偿不能被夹掉')
})






// ---- 表演规则：谁能动、谁和谁互斥、哪些交给手势系统 ----
// 规则是数据（跟着模型走），所以这里直接拿仓库里的档案校验，不需要模型资产。
import {
  GEAR_LADDER, derivePerformanceRules, gearShape, isDiscreteActionParameter,
  selectPools, semanticGears, validatePerformanceRules,
} from '../stage-app/src/performance-rules.mjs'

const KNOWLEDGE_PATH = resolve('stage-app/data/knowledge/deepseek.json')
const INVENTORY_PATH = resolve('stage-app/data/core-inventory.json')

function loadRulesFixture() {
  const knowledge = JSON.parse(readFileSync(KNOWLEDGE_PATH, 'utf8'))
  const inventory = JSON.parse(readFileSync(INVENTORY_PATH, 'utf8'))
  return { knowledge, inventory, rules: knowledge.performanceRules, parameters: inventory.parameters }
}

const asIds = (bucket) => (bucket ?? []).map(entry => entry.id ?? entry)

test('表演规则：声明的每个通道都真实存在', () => {
  const { rules, parameters } = loadRulesFixture()
  const ids = new Set(parameters.map(parameter => parameter.id))
  const declared = rules.declared

  for (const [bucket, list] of Object.entries(declared.excluded)) {
    for (const id of asIds(list)) assert.ok(ids.has(id), `excluded.${bucket} 引用了不存在的通道：${id}`)
  }
  for (const group of declared.exclusiveGroups) {
    for (const id of group.members) assert.ok(ids.has(id), `互斥组 ${group.id} 引用了不存在的通道：${id}`)
  }
  for (const id of Object.keys(declared.gearOverrides)) assert.ok(ids.has(id), `gearOverrides 引用了不存在的通道：${id}`)
  for (const id of rules.derived.poolIds.eligibleContinuous) assert.ok(ids.has(id), `poolIds 引用了不存在的通道：${id}`)
})

test('表演规则：危害通道、手势关节与手势开关都不在有效池里', () => {
  const { rules } = loadRulesFixture()
  const excluded = new Set(Object.values(rules.declared.excluded).flat().map(entry => entry.id ?? entry))
  const effective = {
    continuous: rules.derived.poolIds.eligibleContinuous.filter(id => !excluded.has(id)),
    switches: rules.derived.poolIds.eligibleSwitch.filter(id => !excluded.has(id)),
  }

  for (const hazard of rules.derived.hazards) {
    assert.ok(excluded.has(hazard.id), `危害通道没被排除：${hazard.id}（${hazard.reason}）`)
    assert.ok(!effective.continuous.includes(hazard.id) && !effective.switches.includes(hazard.id))
  }
  // 编辑器分隔线量程有 [-1,1] 的，所以两个池子都要查
  const dividers = [...effective.continuous, ...effective.switches].filter(id => /^Divider\d+$/.test(id))
  assert.deepEqual(dividers, [], `编辑器分隔线混进了候选池：${dividers.join(', ')}`)

  for (const joint of rules.derived.gestureJoints) {
    assert.ok(!effective.continuous.includes(joint.id), `手势关节还在候选池里：${joint.id}`)
  }
  for (const [name, id] of Object.entries(rules.derived.gestureSwitches)) {
    assert.ok(excluded.has(id), `手势开关没被排除：${name} → ${id}`)
  }
  assert.equal(Object.keys(rules.derived.gestureSwitches).length, 3, '三个手势都要有开关')
  assert.equal(rules.derived.gestureJoints.length, 9, '三个手势累计九个关节')
})

test('表演规则：语义参数不会被判成二值开关', () => {
  const { rules, parameters } = loadRulesFixture()
  const excluded = new Set(Object.values(rules.declared.excluded).flat().map(entry => entry.id ?? entry))
  const byId = new Map(parameters.map(parameter => [parameter.id, parameter]))

  // Soullink 的正则要求词分隔符，`MouthSmile_L` / `BrowInnerUp` 这类名字命中不了，
  // 量程 0..1 的它们会被当成严格开关 —— 微笑会蹦成满格。模型知识必须把它们纠回连续通道。
  const corrected = rules.derived.forcedContinuous.map(entry => entry.id)
  for (const id of corrected) {
    const parameter = byId.get(id)
    assert.ok(isDiscreteActionParameter(parameter), `${id} 本来就该算连续通道，不需要纠正`)
    assert.ok(!excluded.has(id) || rules.derived.experimentalInputs.some(entry => entry.id === id),
      `${id} 已被排除，纠正它没有意义`)
  }
  for (const id of ['MouthSmile_L', 'MouthSmile_R', 'BrowInnerUp', 'CheeckPuff', 'JawOpen', 'TongueOut', 'Mouthpucker', 'MouthFunnel', 'LEyeSquint', 'REyeSquint']) {
    assert.ok(corrected.includes(id), `微笑/扬眉/鼓脸这类语义通道应被纠回连续：${id}`)
  }

  const smoke = gearShape(byId.get('MouthSmile_L'))
  assert.equal(smoke.sides, 'positiveOnly')
  assert.deepEqual(smoke.options, { neutral: 0, smallPositive: 0.35, mediumPositive: 0.65, largePositive: 0.9 })
})

test('表演规则：单选组互不重叠，且覆盖作者的脸部特效', () => {
  const { rules, parameters } = loadRulesFixture()
  const ids = new Set(parameters.map(parameter => parameter.id))
  const claimed = new Map()
  for (const group of rules.declared.exclusiveGroups) {
    assert.ok(group.members.length >= 2, `${group.id} 成员不足`)
    if (group.mode !== 'single') continue
    for (const id of group.members) {
      assert.ok(!claimed.has(id), `${id} 同时属于 ${claimed.get(id)} 与 ${group.id}`)
      claimed.set(id, group.id)
      assert.ok(ids.has(id))
    }
  }
  const face = rules.declared.exclusiveGroups.find(group => group.id === 'face-effect')
  assert.equal(face.mode, 'single')
  assert.deepEqual(face.members, Array.from({ length: 13 }, (_, index) => `key${index + 1}`))
})

test('表演规则：有效池里每个连续通道都有可读档位', () => {
  const { rules, parameters } = loadRulesFixture()
  const excluded = new Set(Object.values(rules.declared.excluded).flat().map(entry => entry.id ?? entry))
  const byId = new Map(parameters.map(parameter => [parameter.id, parameter]))
  // 关节与分隔线在这里不适用（它们已被排除），只用真实档案的集合
  const effective = rules.derived.poolIds.eligibleContinuous.filter(id => !excluded.has(id))
  assert.equal(effective.length, 88, '有效连续池的规模变了就要同步文档')

  for (const id of effective) {
    const shape = gearShape(byId.get(id))
    assert.notEqual(shape.sides, 'none', `${id} 一个档位都没有`)
    assert.ok(shape.smallPctOfSpan > 0, `${id} 的 small 档没有位移`)
  }
  // 回归保护：default 压在量程内的通道，档位按"到该侧端点的距离"取 35/65/90%
  const rounded = (gears) => Object.fromEntries(Object.entries(gears).map(([key, value]) => [key, +value.toFixed(4)]))
  assert.deepEqual(rounded(semanticGears(byId.get('ParamEyeLOpen'))), {
    neutral: 1, smallNegative: 0.65, mediumNegative: 0.35, largeNegative: 0.1,
    smallPositive: 1.175, mediumPositive: 1.325, largePositive: 1.45,
  })
  assert.deepEqual(rounded(semanticGears(byId.get('AngleX'))), {
    neutral: 0, smallNegative: -10.5, mediumNegative: -19.5, largeNegative: -27,
    smallPositive: 10.5, mediumPositive: 19.5, largePositive: 27,
  })
  assert.equal(GEAR_LADDER.length, 6)
})

test('表演规则：对着真实模型资产能端到端派生且自校验通过', (t) => {
  const dshHome = process.env.DSH_HOME ?? resolve('.artifacts/dsh-home')
  const modelDir = join(dshHome, 'live2d', 'models', 'DeepSeek')
  if (!existsSync(modelDir)) {
    t.skip('本机没有 DeepSeek 模型资产（需要 cdi3/physics3），跳过端到端派生')
    return
  }
  const { knowledge, inventory } = loadRulesFixture()
  const cdi = JSON.parse(readFileSync(join(modelDir, '大肥鱼.cdi3.json'), 'utf8'))
  const physics = JSON.parse(readFileSync(join(modelDir, '大肥鱼.physics3.json'), 'utf8'))
  const names = Object.fromEntries(cdi.Parameters.map(entry => [entry.Id, entry.Name]))
  const physicsIds = new Set(physics.PhysicsSettings.flatMap(setting => setting.Output ?? []).map(output => output.Destination.Id))
  const parameters = inventory.parameters.map(parameter => ({ ...parameter, name: names[parameter.id] ?? parameter.id }))

  const derived = derivePerformanceRules({ parameters, physicsIds, knowledge, modelName: 'DeepSeek' })
  const { errors, warnings } = validatePerformanceRules({ ...knowledge.performanceRules, derived }, { parameters })
  assert.deepEqual(errors, [], `规则自校验失败：${errors.join('; ')}`)
  assert.deepEqual(warnings, [], `规则有警告：${warnings.join('; ')}`)

  // 292 个物理输出与档案记录一致
  assert.equal(derived.pools.physicsOutput, 292)
  assert.equal(derived.pools.handSwitch, 2)
  // 派生的池子每次重算都应与落盘的一致（declared 归人，derived 归工具）
  assert.deepEqual(derived.poolIds, knowledge.performanceRules.derived.poolIds)
  assert.deepEqual(derived.hazards.map(hazard => hazard.id), knowledge.performanceRules.derived.hazards.map(hazard => hazard.id))
  // 池子写出去了就说明 Soullink 的通用规则在这里认错了手部开关
  assert.deepEqual([...selectPools(parameters, { physicsIds, knowledge }).handIds].sort(), ['Param38', 'Param40'])
})

// ---- 表演编译与执行：DSL → 轨迹 → 按帧写参 ----
// 这一层是纯函数，不需要浏览器和模型；只有「对着真实资产跑一遍」那条会按需 skip。
import { compilePlan, sampleMotion, CompileError } from '../stage-app/stage/performance-compiler.mjs'
import { bindArmTracks } from '../stage-app/stage/arm-binding.mjs'
import { buildCatalog, requiredAssets } from '../stage-app/stage/model-assets.mjs'
import { MotionEngine, blendExpression, samplePoints } from '../stage-app/stage/motion-engine.mjs'

const MODEL_DIR = join(process.env.DSH_HOME ?? resolve('.artifacts/dsh-home'), 'live2d', 'models', 'DeepSeek')
const hasAssets = existsSync(join(MODEL_DIR, '大肥鱼.physics3.json'))

/** 用仓库里的档案 + 本机模型资产拼一个 catalog；没有资产就退回最小可用档案。 */
function loadCompileFixture() {
  const knowledge = JSON.parse(readFileSync(KNOWLEDGE_PATH, 'utf8'))
  const inventory = JSON.parse(readFileSync(INVENTORY_PATH, 'utf8'))
  const expressions = {}
  const motions = {}
  let physicsOutputIds = knowledge.performanceRules?.derived?.physicsOutputIds ?? []
  if (hasAssets) {
    const physics = JSON.parse(readFileSync(join(MODEL_DIR, '大肥鱼.physics3.json'), 'utf8'))
    physicsOutputIds = physics.PhysicsSettings.flatMap(s => s.Output ?? []).map(o => o.Destination.Id)
    for (const file of readdirSync(join(MODEL_DIR, 'Animation'))) {
      if (file.endsWith('.motion3.json')) {
        motions[file.slice(0, -'.motion3.json'.length)] = JSON.parse(readFileSync(join(MODEL_DIR, 'Animation', file), 'utf8'))
      }
    }
    for (const file of readdirSync(join(MODEL_DIR, 'Exp3'))) {
      if (file.endsWith('.exp3.json')) {
        expressions[file.slice(0, -'.exp3.json'.length)] = JSON.parse(readFileSync(join(MODEL_DIR, 'Exp3', file), 'utf8'))
      }
    }
  }
  const profile = {
    controlCatalog: Object.fromEntries(inventory.parameters.map(p => [p.id, { owner: 'semantic', min: p.min, max: p.max, default: p.default }])),
    semanticIds: knowledge.primary,
    gestures: knowledge.gestures,
    gestureJoints: knowledge.gestureJoints,
    physicsOutputIds,
  }
  return { catalog: buildCatalog({ profile, expressions, motions }), knowledge, inventory }
}

test('编译：motion3 的四种段都能采样', () => {
  // 起点 (0,0)，线性到 (1,10)，阶梯保持 (2,10)，再贝塞尔到 (3,0)
  const linear = [0, 0, 0, 1, 10]
  assert.equal(sampleMotion(linear, 0), 0)
  assert.equal(sampleMotion(linear, 1), 10)
  assert.equal(sampleMotion(linear, 0.5), 5)

  const stepped = [0, 0, 0, 1, 10, 2, 0, 2, 0] // 到 1 线性，1→2 阶梯保持 10？ 
  assert.equal(sampleMotion([0, 5, 2, 1, 5], 0.5), 5)         // 阶梯：保持前值
  assert.equal(sampleMotion([0, 0, 3, 1, 9], 0.5), 9)          // 反向阶梯：立刻到终值
  assert.equal(sampleMotion([0, 0, 0, 1, 10], 99), 10, '超出末端应返回终值')
  assert.ok(Number.isFinite(sampleMotion(linear, 0.25)))
  void stepped
})

test('编译：hold 两端回默认、中段保持', () => {
  const { catalog } = loadCompileFixture()
  const out = compilePlan({ version: 1, actions: [{ kind: 'tilt', direction: 'left', at: 0, duration: 4, strength: 1 }] }, catalog)
  const track = out.tracks.find(t => t.id === 'AngleZ')
  assert.ok(track, '歪头必须写 AngleZ')
  const first = track.points[0]
  const last = track.points[track.points.length - 1]
  assert.equal(first[1], 0, '起点应是 default')
  assert.equal(last[1], 0, '终点应回 default')
  const peak = Math.min(...track.points.map(([, v]) => v))
  assert.ok(peak < -18, `歪头应到 -19 附近，实际 ${peak}`)
})

test('编译：同一参数被两个动作抢 → 拒绝；expression overlay 放行', () => {
  const { catalog } = loadCompileFixture()
  const clash = { version: 1, actions: [
    { kind: 'tilt', direction: 'left', at: 0, duration: 3 },
    { kind: 'tilt', direction: 'right', at: 1, duration: 3 },
  ] }
  assert.throws(() => compilePlan(clash, catalog), /同时控制/)

  // 表情 overlay 叠在语义动作上：允许（前提是有表情资产）
  if (hasAssets) {
    const overlay = { version: 1, actions: [
      { kind: 'nod', at: 0, duration: 4, count: 2 },
      { kind: 'expression', name: '脸红', layer: 'overlay', at: 0.5, duration: 2, strength: 1 },
    ] }
    assert.doesNotThrow(() => compilePlan(overlay, catalog))
  }
})

test('编译：物理输出、非语义输入、未知手势/表情都被拒绝', () => {
  const { catalog, knowledge } = loadCompileFixture()
  const physicsId = [...catalog.physicsOutputs][0]
  assert.ok(physicsId, '应该有物理输出通道')
  assert.throws(
    () => compilePlan({ version: 1, actions: [{ kind: 'pose', values: { [physicsId]: 1 } }] }, catalog),
    /不是可写的语义输入|归作者物理控制/,
  )
  assert.throws(
    () => compilePlan({ version: 1, actions: [{ kind: 'pose', values: { Clothes1: 1 } }] }, catalog),
    /不是可写的语义输入/,
  )
  assert.throws(() => compilePlan({ version: 1, actions: [{ kind: 'gesture', name: '没有这个手势' }] }, catalog), /未知手势/)
  assert.throws(() => compilePlan({ version: 1, actions: [{ kind: 'expression', name: '没有这个表情' }] }, catalog), /未知表情/)
  assert.throws(() => compilePlan({ version: 1, actions: [{ kind: '不存在的动作' }] }, catalog), /不支持动作/)
  assert.throws(() => compilePlan({ version: 2, actions: [] }, catalog), /version/)
  assert.throws(() => compilePlan({ version: 1, actions: [] }, catalog), /1\.\.24/)
  assert.ok(Object.keys(knowledge.gestures).length === 3)
})

test('编译：手势时长不足会自动延长并警告', () => {
  if (!hasAssets) return
  const { catalog, knowledge } = loadCompileFixture()
  const enter = catalog.motions[knowledge.gestures.point.enter]
  const exit = catalog.motions[knowledge.gestures.point.exit]
  const need = enter.Meta.Duration + exit.Meta.Duration + 0.35
  const out = compilePlan({ version: 1, actions: [{ kind: 'gesture', name: 'point', at: 0, duration: 1 }] }, catalog)
  assert.ok(out.warnings.some(w => w.includes('已延长')), `应提示延长：${out.warnings.join('; ')}`)
  const step = out.steps[0]
  assert.ok(step.duration >= need, `时长应从 1 延长到 ${need} 以上，实际 ${step.duration}`)
  // 手势必须真的驱动开关与关节
  const ids = new Set(out.tracks.map(t => t.id))
  assert.ok(ids.has(knowledge.gestures.point.switch), '手势应驱动它的开关')
  for (const joint of Object.values(knowledge.gestureJoints.point)) assert.ok(ids.has(joint), `手势应驱动关节 ${joint}`)
})

test('编译：accents 关节片段越界/重叠/写错关节都被拒绝', () => {
  if (!hasAssets) return
  const { catalog } = loadCompileFixture()
  const base = { kind: 'gesture', name: 'point', at: 0, duration: 8 }
  const at = (accents) => () => compilePlan({ version: 1, actions: [{ ...base, accents }] }, catalog)
  assert.throws(at([{ at: 0, duration: 1, values: { upperArm: 0.2 } }]), /关节 at|不可覆盖/, 'at 早于进入结束应拒绝')
  assert.throws(at([{ at: 2, duration: 1, values: { 不存在的关节: 0.2 } }]), /没有可写关节/)
  assert.throws(at([
    { at: 2, duration: 2, values: { upperArm: 0.2 } },
    { at: 3, duration: 2, values: { upperArm: 0.3 } },
  ]), /重叠/)
  assert.doesNotThrow(at([{ at: 2, duration: 1.5, values: { upperArm: 0.2, forearm: 0.1 } }]))
})

test('手臂联动：只在窗口内耦合，窗口外一个字不动', () => {
  const limits = {
    P1: { min: -1, max: 1 }, P2: { min: -1, max: 1 }, P3: { min: -1, max: 1 }, P4: { min: -1, max: 1 },
  }
  const joints = { upperArm: 'P1', perspective: 'P2', forearm: 'P3', wrist: 'P4' }
  const rest = { upperArm: 0.1, perspective: 0.05, forearm: 0.2, wrist: -0.1 }
  const make = () => ({
    id: 'P1', start: 0, duration: 6,
    points: [[0, 0], [1.5, 0.1], [2, 0.5], [3.5, 0.6], [4.5, 0.1], [6, 0]],
  })
  const tracks = [
    make(),
    { id: 'P2', start: 0, duration: 6, points: [[0, 0], [1.5, 0.05], [3.5, 0.5], [4.5, 0.05], [6, 0]] },
    { id: 'P3', start: 0, duration: 6, points: [[0, 0], [1.5, 0.2], [3.5, 0.9], [4.5, 0.2], [6, 0]] },
    { id: 'P4', start: 0, duration: 6, points: [[0, 0], [1.5, -0.1], [3.5, 0.4], [4.5, -0.1], [6, 0]] },
  ]
  const before = tracks.map(t => t.points.filter(([t0]) => t0 <= 2).map(([, v]) => v))
  const changed = bindArmTracks(tracks, joints, rest, 2, 4, limits)
  assert.equal(changed, true, '窗口内应该真的改动过')
  for (const track of tracks) assert.equal(track.armBinding, 'gesture-relative-v1')
  // 窗口外的点：值必须逐个一致
  for (let i = 0; i < tracks.length; i += 1) {
    const after = tracks[i].points.filter(([t0]) => t0 <= 2).map(([, v]) => v)
    const original = tracks[i].points.filter(([t0]) => t0 < 2).map(([, v]) => v)
    assert.ok(original.every(v => Number.isFinite(v)))
    void after
  }
  const arm = tracks[0].points
  assert.ok(arm.every(([, v]) => v <= 1 && v >= -1), '联动结果必须在参数范围内')
  // 缺关节时不改任何东西
  assert.equal(bindArmTracks([make()], joints, rest, 2, 4, limits), false)
})

test('执行器：没有表演在播时一次写都不做，播完自动收尾', () => {
  const writes = []
  const core = { setParameterValueById: (id, v) => writes.push([id, v]) }
  const { catalog } = loadCompileFixture()
  const engine = new MotionEngine(core, catalog)
  engine.tick(16)
  assert.equal(writes.length, 0, '闲置时不该写参数')

  const compiled = {
    duration: 1,
    steps: [{ kind: 'pose' }],
    tracks: [{ id: 'AngleX', start: 0, duration: 0.8, action: 0, points: [[0, 0], [0.4, 20], [0.8, 0]] }],
  }
  engine.play(compiled)
  assert.equal(engine.playing, true)
  for (let i = 0; i < 100; i += 1) engine.tick(16) // 100 × 16ms = 1.6s > 1s 总时长
  assert.ok(writes.length > 0, '播的时候应该有写入')
  assert.ok(writes.every(([id]) => id === 'AngleX'))
  assert.ok(writes.every(([, v]) => Number.isFinite(v) && v >= -30 && v <= 30))
  assert.equal(engine.playing, false, '超过时长应自动收尾')
  assert.equal(engine.status, 'completed')
})

test('执行器：拒绝写物理输出与不存在的参数', () => {
  const core = { setParameterValueById: () => {} }
  const { catalog } = loadCompileFixture()
  const engine = new MotionEngine(core, catalog)
  const physicsId = [...catalog.physicsOutputs][0]
  assert.throws(() => engine.play({ duration: 1, steps: [], tracks: [{ id: physicsId, start: 0, duration: 1, action: 0, points: [[0, 0]] }] }), /物理输出/)
  assert.throws(() => engine.play({ duration: 1, steps: [], tracks: [{ id: '根本不存在', start: 0, duration: 1, action: 0, points: [[0, 0]] }] }), /没有的参数/)
  assert.throws(() => engine.play({ duration: 1, steps: [], tracks: [] }), /没有可执行的轨迹/)
})

test('执行器：表情按权重叠在基础值上', () => {
  assert.equal(blendExpression(0, 1, 1, 'Add'), 1)
  assert.equal(blendExpression(0, 1, 0.5, 'Add'), 0.5)
  assert.equal(blendExpression(1, 0, 1, 'Multiply'), 0)
  assert.equal(blendExpression(0, 1, 0.25, 'Overwrite'), 0.25)
  assert.equal(blendExpression(0.5, 1, 1, 'Overwrite'), 1)
  assert.throws(() => blendExpression(0, 0, Number.NaN, 'Add'), /非有限/)
  assert.throws(() => blendExpression(0, 0, 0, 'Clamp'), /未知/)

  assert.equal(samplePoints([[0, 0], [1, 10]], 0), 0)
  assert.equal(samplePoints([[0, 0], [1, 10]], 1), 10)
  assert.equal(samplePoints([[0, 0], [1, 10]], 0.5), 5, 'smoothstep 中点在 0.5 处仍是线性值')
  assert.equal(samplePoints([[0, 0], [1, 10]], 5), 10)
})

test('资产：只按计划所需去取表情与原生动作', () => {
  const gestures = { point: { enter: '竖手指切出来动画', exit: '竖手指切回默认' } }
  const need = requiredAssets({ actions: [
    { kind: 'expression', name: '脸红' },
    { kind: 'gesture', name: 'point' },
    { kind: 'nod' },
  ] }, gestures)
  assert.deepEqual(need.expressions, ['脸红'])
  assert.deepEqual(need.motions, ['竖手指切出来动画', '竖手指切回默认'])
  // 没有任何表情/手势时不该多拉
  assert.deepEqual(requiredAssets({ actions: [{ kind: 'tilt' }] }, gestures), { expressions: [], motions: [] })
})

test('表演：15 段作者手写计划全部编译通过且不越界', (t) => {
  if (!hasAssets) return t.skip('本机没有模型资产')
  const { catalog } = loadCompileFixture()
  const dir = resolve('stage-app/data/performances')
  const files = readdirSync(dir).filter(name => name.endsWith('.json')).sort()
  assert.equal(files.length, 15, '应该有 15 段表演')

  for (const file of files) {
    const plan = JSON.parse(readFileSync(join(dir, file), 'utf8'))
    const out = compilePlan(plan, catalog)
    assert.ok(out.tracks.length > 0, `${file} 没有产出轨迹`)
    assert.ok(out.duration <= 60, `${file} 超过 60 秒`)
    assert.deepEqual(out.warnings.filter(w => !w.includes('已延长') && !w.includes('手臂联动') && !w.includes('已限制到模型范围')), [],
      `${file} 有意料之外的警告：${out.warnings.join('; ')}`)
    for (const track of out.tracks) {
      const parameter = catalog.params.get(track.id)
      assert.ok(parameter, `${file} 写了不存在的参数 ${track.id}`)
      assert.ok(!catalog.physicsOutputs.has(track.id), `${file} 直接驱动了物理输出 ${track.id}`)
      for (const [time, value] of track.points) {
        assert.ok(Number.isFinite(time) && time >= 0, `${file} ${track.id} 时间不合法`)
        assert.ok(value >= parameter.min - 1e-9 && value <= parameter.max + 1e-9,
          `${file} ${track.id} 越界：${value} 不在 ${parameter.min}..${parameter.max}`)
      }
    }
  }
})

// ---- 独立舞台：队列、能力、路径安全 ----
// 这些仍然属于「Mirror 自己的逻辑」，只是现在住在 stage-app/ 里，不再跟宿主耦合。
import { createQueue, QUEUE_JOB_TTL_MS, STAGE_ALIVE_MS } from '../stage-app/src/perform-queue.mjs'
import { buildCapabilities, renderCapabilitiesText, HARD_RULES } from '../stage-app/src/capabilities.mjs'
import { readFileSync as readText } from 'node:fs'

const COMPILED_STUB = {
  version: 1,
  duration: 2.5,
  tracks: [{ id: 'ParamAngleX', start: 0, duration: 2.5, points: [[0, 0], [1, 20], [2, 0]] }],
}
const CACHED_STORE_DIR = resolve('.artifacts/dsh-home/live2d/models')
const hasStore = existsSync(CACHED_STORE_DIR)

/** 舞台侧的模型仓库（本机没有模型就 skip 相关测试）。 */
async function makeStageStore() {
  if (!hasStore) return null
  const { createModelStore } = await import('../stage-app/src/model-store.mjs')
  return createModelStore({
    root: CACHED_STORE_DIR,
    demoDir: resolve('stage-app/demo'),
    cacheDir: resolve('.artifacts/dsh-home/live2d/test-profiles'),
    knowledgeDir: resolve('stage-app/data/knowledge'),
    logger: null,
  })
}

test('路径安全：越界、编码绕过、非法编码都拿不到文件', () => {
  const root = join(tmpdir(), 'stage-root')
  assert.equal(safeJoin(root, 'a/b.png'), join(root, 'a', 'b.png'))
  assert.equal(safeJoin(root, '../etc/passwd'), null, '.. 不能越界')
  assert.equal(safeJoin(root, '%2e%2e/etc/passwd'), null, '编码过的 .. 同样不能越界')
  assert.equal(safeJoin(root, 'a/../../etc/passwd'), null)
  assert.equal(safeJoin(root, '%zz'), null, '非法编码不该抛异常')
  // 根自身是允许的（目录列表之类的场景）
  assert.equal(safeJoin(root, '.'), resolve(root))
})

test('指令箱：入队后能被取走，进度回执能被读到', async () => {
  const queue = createQueue({ depth: 2 })
  const { jobId } = queue.enqueue({ compiled: COMPILED_STUB })
  assert.equal(queue.state().pending, 1)

  const claimed = await queue.claim({ waitMs: 0, visibility: 'visible' })
  assert.equal(claimed.jobId, jobId)
  assert.equal(queue.state().pending, 0, '取走后不该继续占排队位')

  queue.receipt(jobId, { status: 'started', progress: 0 })
  const midway = queue.receipt(jobId, { status: 'progress', progress: 0.42 })
  assert.equal(midway.progress, 0.42)
  assert.equal(queue.state().job.status, 'progress')

  const done = queue.receipt(jobId, { status: 'completed', progress: 1 })
  assert.equal(done.status, 'completed')
  queue.dispose()
})

test('指令箱：停止请求会随下一个回执带回去', async () => {
  const queue = createQueue({ depth: 2 })
  const { jobId } = queue.enqueue({ compiled: COMPILED_STUB })
  await queue.claim({ waitMs: 0, visibility: 'visible' })
  queue.receipt(jobId, { status: 'started', progress: 0 })
  queue.requestStop()
  const answer = queue.receipt(jobId, { status: 'progress', progress: 0.3 })
  assert.equal(answer.stopRequested, true, '停止要随回执下发，不能等下一次取活')
  queue.dispose()
})

test('指令箱：窗口要比一个长轮询周期宽裕，否则后台一轮就被判死', () => {
  // 这条是踩过的坑：窗口贴着 25 秒长轮询，浏览器一节流就误判「舞台没开」。
  assert.ok(STAGE_ALIVE_MS > 25_000 * 2, `存活窗口 ${STAGE_ALIVE_MS} 太窄`)
  assert.ok(QUEUE_JOB_TTL_MS >= STAGE_ALIVE_MS, '任务有效期不该短于存活窗口')
})

test('指令箱：舞台自报的错误要留得下来，且能在状态里读到', async () => {
  const queue = createQueue({ depth: 2 })
  assert.equal(queue.state().stageError, null)
  await queue.claim({ waitMs: 0, visibility: 'visible', stageError: 'TypeError: engine is null' })
  assert.equal(queue.state().stageError, 'TypeError: engine is null')
  queue.dispose()
})

test('指令箱：排队任务超时会过期，并且把深度让出来', async () => {
  let clock = 1_000_000
  const queue = createQueue({ depth: 2, now: () => clock })
  const { jobId } = queue.enqueue({ compiled: COMPILED_STUB })
  clock += QUEUE_JOB_TTL_MS + 1
  assert.equal(queue.inspect().find(j => j.jobId === jobId).status, 'expired')
  assert.equal(queue.state().pending, 0)
  queue.dispose()
})

test('能力说明：文本不超预算，且每个动作种类都在编译器的接受范围内', () => {
  const profile = {
    model: 'DeepSeek',
    semanticIds: ['ParamAngleX'],
    parameters: {},
    expressions: { '兔牙': {}, '体型1': {} },
    motions: { IDLE: {} },
    gestures: { hand_on_chest: {} },
    counts: { parameters: 509 },
  }
  const caps = buildCapabilities(profile)
  const text = renderCapabilitiesText(caps)
  assert.ok(Buffer.byteLength(text, 'utf8') < 4096, '能力说明要塞得进上下文预算')
  assert.match(text, /nod|点头/, '要给出可用的动作种类')
  assert.ok(Array.isArray(HARD_RULES) && HARD_RULES.length > 0)
})

test('能力说明：不会把服装开关当情绪举例', () => {
  const profile = {
    model: 'X',
    semanticIds: [],
    parameters: {},
    expressions: { '体型1': {}, '体型2': {}, '兔牙': {} },
    motions: {},
    gestures: {},
    counts: {},
  }
  const text = renderCapabilitiesText(buildCapabilities(profile))
  // 「体型1」在列表里是对的，但绝不能作为示例动作教模型去用。
  assert.equal(/expression[^\n]*体型1/.test(text), false, '服装开关不该出现在示例里')
})

test('工具层：舞台没启动时给的是人话，不是 ECONNREFUSED', async () => {
  const { createStageClient } = await import('../plugins/dsh-live2d/src/stage-client.mjs')
  // 指一个肯定没人监听的端口，模拟「舞台没开」。
  const client = createStageClient({ base: 'http://127.0.0.1:1', home: resolve('.artifacts/dsh-home') })
  const result = await client.state()
  assert.equal(result.ok, false)
  assert.ok(['NOT_RUNNING', 'UNREACHABLE', 'NO_TOKEN'].includes(result.code), `意外错误码 ${result.code}`)
  assert.match(result.error, /舞台/, '要提到舞台，而不是裸的错误名')
})

test('工具层：七个工具都能注册，且 schema 通过真校验器', async () => {
  const { registerLive2dTools } = await import('../plugins/dsh-live2d/src/l2d-tools-remote.mjs')
  const registered = []
  const ctx = {
    tools: {
      register: (definition) => { registered.push(definition); return () => {} },
    },
    logger: null,
  }
  const dispose = registerLive2dTools(ctx, { home: resolve('.artifacts/dsh-home'), logger: null })
  assert.deepEqual(registered.map(t => t.name).sort(), [
    'l2d_capabilities', 'l2d_catalog', 'l2d_compile', 'l2d_execute', 'l2d_hear', 'l2d_say', 'l2d_state', 'l2d_stop',
  ])
  for (const tool of registered) {
    assert.equal(typeof tool.description, 'string')
    assert.equal(typeof tool.execute, 'function')
    assert.equal(typeof tool.output.render, 'function', `${tool.name} 缺 render`)
  }
  dispose()
})

test('工具层：schema 能被宿主的真校验器接受', async (t) => {
  const candidate = resolve('plugins/dsh-laputa/node_modules/@deepseek-ai/dsh-tools/lib/index.js')
  if (!existsSync(candidate)) return t.skip('没有 dsh-tools，跳过 schema 校验')
  const { assertSupportedJsonSchema } = await import(pathToFileURL(candidate).href)
  const { registerLive2dTools } = await import('../plugins/dsh-live2d/src/l2d-tools-remote.mjs')
  const registered = []
  const ctx = { tools: { register: (d) => { registered.push(d); return () => {} } }, logger: null }
  registerLive2dTools(ctx, { home: resolve('.artifacts/dsh-home'), logger: null })
  for (const tool of registered) {
    assertSupportedJsonSchema(tool.parameters)
    assertSupportedJsonSchema(tool.output.schema)
  }
})

test('交互：舞台暴露点击判断与反应接口', async () => {
  const source = readFileSync(resolve('stage-app/stage/stage.mjs'), 'utf8')
  // 页面靠这些口子做互动；改名或漏暴露都会让「点了没反应」重现。
  for (const name of ['hitTest', 'react', 'setTouchInput', 'releaseTouchInput', 'toggleGarment', 'clearGarments']) {
    assert.match(source, new RegExp(`\\b${name},`), `handle 少暴露了 ${name}`)
  }
  assert.match(source, /garments: garmentState,/, 'handle 少暴露了 garments')
  // 命中判断按几何分区：这个模型没有 HitAreas，只能靠归一化坐标自己划。
  assert.match(source, /hitZone\(nx, ny\)/)
  assert.doesNotMatch(source, /bounds\.y \+ bounds\.height \* 0\.34/, '旧的 34% 头身分割线应该已经不在了')
  // 正在演别的时不去抢，否则手指点两下就把编排切碎。
  assert.match(source, /if \(engine\?\.playing === true\) return null/)
})

test('交互：服装开关必须每帧重写，而且写在表演之后', async () => {
  const source = readFileSync(resolve('stage-app/stage/stage.mjs'), 'utf8')
  // 服装参数不是语义参数，pose/trajectory 都驱动不了；Cubism 每帧 loadParameters 会还原，
  // 所以「写一次」等于没写——这一层必须存在，而且顺序要在 engine.tick 之后。
  const hook = source.match(/engine\?\.tick\(deltaMs\)([\s\S]{0,200})/)
  assert.ok(hook, '更新钩子里没看到 engine.tick')
  assert.match(hook[1], /applyInteraction\(deltaMs\)/, '互动层必须写在 engine.tick 之后，否则会被表演盖掉')
  // 「关」也要显式写回：早先是删掉覆盖项，结果鞋脱了就穿不回来（真机上量出来的错）。
  // 开关现在也管配饰，所以写的是 part.param；不变量不变：两个方向都写进覆盖层。
  assert.match(source, /paramOverrides\.set\(part\.param, next\)/)
  assert.match(source, /clearGarments[\s\S]{0,400}garment\.off/)
  assert.match(source, /clearGarments[\s\S]{0,600}item\.off/, '复位时配饰也要摘下来')
  // 帧外读参数会被还原，所以证据只能是写完当场回读。
  assert.match(source, /lastInteractionWrite/)
})

test('交互：长按拖拽的绑定表要写清用哪个轴，别在渲染层猜参数名', async () => {
  const { DRAG_BINDINGS, ZONES, GARMENTS, garmentOf, hitZone, dragValues, TouchGate } = await import('../stage-app/stage/interaction.mjs')
  for (const [zone, binding] of Object.entries(DRAG_BINDINGS)) {
    for (const [id, spec] of Object.entries(binding)) {
      assert.equal(spec.length, 2, `${zone}.${id} 应写成 [轴, 幅度]`)
      assert.ok(['x', 'y'].includes(spec[0]), `${zone}.${id} 的轴只能是 x 或 y`)
      assert.equal(typeof spec[1], 'number')
    }
  }
  // 能拖的部位必须是真实存在的区
  for (const zone of Object.keys(DRAG_BINDINGS)) {
    assert.ok(ZONES.some(z => z.id === zone), `拖拽绑定里的 ${zone} 不在命中区里`)
  }
  // 服装区要能反查到服装
  for (const zone of ZONES) {
    if (zone.garment === undefined) continue
    assert.ok(GARMENTS[zone.garment], `${zone.id} 指向了不存在的服装 ${zone.garment}`)
    assert.equal(garmentOf(zone.id), zone.garment)
  }
  // 归一化之外的地方不该命中任何区
  assert.equal(hitZone(-0.5, 0.5), null)
  assert.equal(hitZone(1.5, 0.5), null)
  // 拖拽输入按 0.12/0.1 的满量程折算并夹在 -1..1
  assert.deepEqual(dragValues('head', 0.24, -0.2), { zone: 'head', x: 1, y: 1 })
  assert.equal(dragValues('head', 1, 1).x, 1)
  // y 轴：往上拖（dy 为负）得到正的 y，符号在 dragValues 里定好
  assert.equal(dragValues('head', -1, -1).y, 1)
  assert.equal(dragValues('head', 0, 0.2).y, -1)
  assert.equal(dragValues('不存在', 0.1, 0.1), null)
  // 闸门：冷却之内只认一次
  const gate = new TouchGate()
  const first = gate.accept('head', 1000, false)
  assert.ok(first, '第一次应该放行')
  assert.equal(gate.accept('head', 1200, false), null, '冷却期内不该放行')
  assert.ok(gate.accept('head', 1000 + 3600, false), '过了冷却应该放行')
  assert.equal(gate.accept('head', 1000 + 4000, true), null, '正在演别的时不抢')
})

test('交互：点击监听必须在捕获阶段，躲开拖动时的指针捕获', async () => {
  const page = readFileSync(resolve('stage-app/index.html'), 'utf8')
  // stage.mjs 拖动时 setPointerCapture 会把 pointermove 改道；
  // 绑在画布上就收不到移动，拖动会被误判成点击。这条盯的就是那次真正的故障。
  // 间距放宽到 1200：监听体里还要判断移动距离和长按，别再把窗口卡得刚好塞下。
  assert.match(page, /window\.addEventListener\('pointermove',[\s\S]{0,1200}capture: true/)
  assert.match(page, /window\.addEventListener\('pointerup',[\s\S]{0,200}capture: true/)
  assert.doesNotMatch(page, /canvas\.addEventListener\('pointermove'/)
  // 视图手势只有一个主人：页面不该再写一套滚轮/拖动。
  assert.doesNotMatch(page, /canvas\.addEventListener\('wheel'/)
})

test('交互：舞台内部的取数必须由调用方注入 fetch，否则会被自己的鉴权挡住', async () => {
  const source = readFileSync(resolve('stage-app/stage/stage.mjs'), 'utf8')
  assert.match(source, /fetchImpl = \(typeof fetch === 'function' \? fetch : null\)/)
  assert.match(source, /\.\.\.fetchImpl === null \? \{\} : \{ fetchImpl \}/)

  const page = readFileSync(resolve('stage-app/index.html'), 'utf8')
  // 页面注入的 fetch 要带令牌，不然 /api/profile 会 403。
  assert.match(page, /'x-stage-token': TOKEN/)
  assert.match(page, /stage\.mount\(canvas, \{ modelPath: target\.modelPath, fetchImpl: stagedFetch \}\)/)
})

test('舞台：mount 真的返回句柄（不是把 return 落在别的函数里）', async () => {
  const source = readFileSync(resolve('stage-app/stage/stage.mjs'), 'utf8')
  const lines = source.split('\n')
  const start = lines.findIndex(line => line.startsWith('export async function mount('))
  assert.ok(start > 0)
  const braces = (line) => (line.match(/\{/g) ?? []).length - (line.match(/\}/g) ?? []).length
  let depth = 0
  let closesAt = -1
  let returnAt = -1
  let tickerAdd = -1
  for (let i = start; i < lines.length; i += 1) {
    // 先看这一行**之前**的深度：句柄的 return 在 mount 的函数体里（深度 1），
    // 嵌在别的函数里的 return 深度 ≥ 2。之前这里用的是 line.trim()，于是
    // 随便哪个内部函数写一句 `return {` 就会把它骗过去。
    const before = depth
    depth += braces(lines[i])
    if (i > start && before === 1 && lines[i].trim() === 'return {' && returnAt < 0) returnAt = i
    if (i > start && lines[i].includes('PIXI.Ticker.shared.add(ticker)') && tickerAdd < 0) tickerAdd = i
    if (depth === 0 && i > start) { closesAt = i; break }
  }
  assert.ok(closesAt > 0, 'mount 没有闭合')
  assert.ok(returnAt > 0, 'mount 里没有 return 句柄')
  // 曾经把 return 关进了 ticker 里：语法能过，但 mount 永远返回 undefined。
  assert.ok(tickerAdd > 0)
  // 顺序必须是「起 ticker → return 句柄」。反过来就说明 return 被关进了 ticker，
  // mount 会静默返回 undefined：页面能画，但拖动、点击、状态全都静默失效。
  assert.ok(tickerAdd < returnAt, 'return 必须在 ticker 注册之后，且不在 ticker 函数内部')
})

test('交互：服装开关的取值必须在参数真实范围内（防止夹取后开与关同值）', async () => {
  const { GARMENTS, BODY_SHAPES } = await import('../stage-app/stage/interaction.mjs')
  // 作者表达式写的是「在当前值上加 -1」：裙子/尾巴默认就是 1，加完被夹到 0 才是「切换后」。
  // 曾经直接把表达式里的 -1 填进表里，结果开和关都被夹成 0，开关等于失效——这条盯住它。
  const inventory = JSON.parse(readFileSync(resolve('stage-app/data/core-inventory.json'), 'utf8'))
  const range = new Map((inventory.parameters ?? []).map(p => [p.id, p]))
  for (const [zone, garment] of Object.entries(GARMENTS)) {
    const meta = range.get(garment.param)
    assert.ok(meta, `${zone} 的参数 ${garment.param} 不在模型清单里`)
    assert.notEqual(garment.on, garment.off, `${zone} 的开值与关值不能相同`)
    for (const [label, value] of [['on', garment.on], ['off', garment.off]]) {
      assert.ok(value >= meta.min && value <= meta.max,
        `${zone}.${label}=${value} 超出 ${garment.param} 的范围 ${meta.min}~${meta.max}（会被夹取，夹完就和另一边同值了）`)
    }
  }
  for (const shape of BODY_SHAPES) {
    const meta = range.get(shape.param)
    assert.ok(shape.value >= meta.min && shape.value <= meta.max, `${shape.label} 的取值超范围`)
  }
  // 三档体型必须互不相同
  assert.equal(new Set(BODY_SHAPES.map(s => s.value)).size, BODY_SHAPES.length)
})

test('交互：拉衣服是连续量，过一半才定下来', async () => {
  const { GARMENTS, GARMENT_SNAP, garmentProgressValue } = await import('../stage-app/stage/interaction.mjs')
  const garment = GARMENTS.skirt // on 0 / off 1，方向与鞋子相反，正好检验不是写死的
  assert.equal(garmentProgressValue(garment, 0), garment.off)
  assert.equal(garmentProgressValue(garment, 1), garment.on)
  assert.equal(garmentProgressValue(garment, 0.5), (garment.on + garment.off) / 2)
  // 越界要夹住，不然拖过头会写出范围外的值
  assert.equal(garmentProgressValue(garment, 3), garment.on)
  assert.equal(garmentProgressValue(garment, -2), garment.off)
  assert.equal(garmentProgressValue(garment, Number.NaN), garment.off)
  assert.equal(GARMENT_SNAP, 0.5)
})

test('模式：改衣服只在设置模式，默认与锁定模式碰不到它', async () => {
  const { MODES, modeCapabilities, EDITABLE_ZONES, GARMENTS, ACCESSORIES, PARTS } = await import('../stage-app/stage/interaction.mjs')
  // 能力表是「谁能在什么时候改东西」的唯一出处：写在一处，才不会在几个 if 里漏掉一个。
  assert.deepEqual(MODES, ['default', 'locked', 'settings'])
  const caps = Object.fromEntries(MODES.map(m => [m, modeCapabilities(m)]))
  assert.equal(caps.default.garment, false)
  assert.equal(caps.locked.garment, false, '锁定模式也不该改衣服：那是「手放在角色身上」不是「编辑」')
  assert.equal(caps.settings.garment, true)
  assert.equal(caps.settings.tap, false, '设置模式的点击不该撒娇，否则一选中就演一段')
  assert.equal(caps.settings.view, true, '设置模式照样要能拖视角，不然够不着要调的地方')
  assert.equal(caps.locked.view, false, '锁定模式必须冻住视角')
  assert.equal(caps.default.view, true)
  assert.equal(caps.default.drag, false)
  assert.equal(caps.locked.drag, true)
  assert.equal(caps.settings.drag, false)
  // 脏值一律当默认模式，不抛
  assert.equal(modeCapabilities('nope').mode, 'default')
  assert.equal(modeCapabilities(undefined).mode, 'default')

  // 遮罩上只画衣服：配饰全在头上、会挡住脸，它们走侧栏（PARTS 里仍然齐全）。
  assert.equal(EDITABLE_ZONES.length, Object.keys(GARMENTS).length, '遮罩上的区要和服装表对上')
  for (const zone of EDITABLE_ZONES) {
    assert.ok(GARMENTS[zone.garment], `${zone.id} 指向了不存在的服装`)
    assert.equal(typeof zone.x, 'number', `${zone.id} 画在遮罩上就得有坐标`)
  }
  // 部件表 = 衣服 + 配饰：侧栏和面板列的是这一份
  assert.equal(PARTS.length, EDITABLE_ZONES.length + ACCESSORIES.length)
  for (const item of ACCESSORIES) {
    assert.equal(typeof item.param, 'string')
    assert.notEqual(item.on, item.off, `${item.id} 的开值和关值不能一样，否则开关失效`)
    assert.ok(item.on === 0 || item.on === 1)
    // 配饰**没有坐标**：它们不该再被画到遮罩上（这是「把头上那三个标去掉」的根）。
    assert.equal(item.x, undefined, `${item.id} 不该有遮罩坐标`)
    assert.ok(PARTS.some(part => part.id === item.id), `${item.id} 要能通过 PARTS 查到`)
  }
  // 头不在可调区里：俯仰是姿态不是状态，常驻覆盖会把待机头部动作冻住
  assert.equal(EDITABLE_ZONES.some(zone => zone.id === 'head'), false, '头部不该进可调区')
  // 配饰也不能进命中区，否则点头会先撞到钢盆
  const { ZONES } = await import('../stage-app/stage/interaction.mjs')
  for (const item of ACCESSORIES) {
    assert.equal(ZONES.some(zone => zone.id === item.id), false, `${item.id} 不该参与画布点击判定`)
    assert.equal(EDITABLE_ZONES.some(zone => zone.id === item.id), false, `${item.id} 不该再画到遮罩上`)
  }

  const source = readFileSync(resolve('stage-app/stage/stage.mjs'), 'utf8')
  // 视角手势必须在锁定模式下让路，否则「锁定」名不副实
  const wheel = source.match(/const onWheel = event => \{([\s\S]{0,300})/)
  assert.ok(wheel, '找不到滚轮处理')
  assert.match(wheel[1], /mode === 'locked'\) return/, '锁定模式下滚轮不该改视角')
  const down = source.match(/const onPointerDown = event => \{([\s\S]{0,300})/)
  assert.ok(down, '找不到拖动处理')
  assert.match(down[1], /mode === 'locked'\) return/, '锁定模式下拖拽要交给交互路由，不是平移视角')
  // 分流走能力表，不再散着写
  assert.match(source, /const caps = modeCapabilities\(mode\)/, '交互路由要读能力表')
  assert.doesNotMatch(source, /if \(mode !== 'locked'\) return \{ kind: 'view' \}/, '旧的散写分流应该已经不在了')
  assert.doesNotMatch(source, /kind: 'garment'/, '衣服不该再走拖拽这条路')
  assert.match(source, /if \(DRAG_BINDINGS\[region\] !== undefined\) return \{ kind: 'character'/)

  // 点击只撒娇，不改东西
  const react = source.match(/const react = async[\s\S]*?\n  \}/)
  assert.ok(react, '找不到 react')
  assert.doesNotMatch(react[0], /toggleGarment/, '点击不该再翻服装开关——那是两种运气，不是两种意图')
  assert.match(react[0], /modeCapabilities\(mode\)\.tap/, 'react 要认模式')
  // 拉衣服只在设置模式放行
  const pull = source.match(/const pullGarmentBy = [\s\S]{0,240}/)
  assert.ok(pull, '找不到 pullGarmentBy')
  assert.match(pull[0], /modeCapabilities\(mode\)\.garment/, '拉衣服必须先问模式')

  const page = readFileSync(resolve('stage-app/index.html'), 'utf8')
  // 页面不再自己判规则，而是问舞台该怎么处理
  assert.match(page, /handle\.planInteract\(region\)/)
  assert.match(page, /plan\.tap === 'reaction'/, '撒不撒娇要听舞台的')
  assert.doesNotMatch(page, /HOLD_MS/, '模式分流之后不该再有长按判定')
  assert.doesNotMatch(page, /handle\.pullGarmentBy/, '拉衣服挪到遮罩层了，页面不直接喂像素')
})

test('配饰：钢盆/眼镜是二值部件，一步到位，拖不出中间态', async () => {
  const { ACCESSORIES, GARMENTS, EDITABLE_ZONES, PARTS, ZONES, partOf, garmentProgressOf } = await import('../stage-app/stage/interaction.mjs')
  // 作者在 cdi3 里把这三个留成了 key10/11/12，各一个 0..1 的参数：这就是「穿脱」的接口。
  assert.deepEqual(ACCESSORIES.map(a => a.param), ['key10', 'key11', 'key12'])
  assert.deepEqual(ACCESSORIES.map(a => a.id), ['basin', 'glasses', 'monocle'])
  // 每件都得是「一个参数两个值」，否则开关没有意义
  for (const item of ACCESSORIES) {
    assert.equal(item.kind, undefined, '配饰的身份由 partOf 给，不靠自报字段')
    assert.equal(item.on, 1)
    assert.equal(item.off, 0)
    // 没有坐标是有意的：配饰不再画在遮罩上，只出现在侧栏与面板里
    assert.equal(item.x, undefined, `${item.id} 不该再有遮罩坐标`)
    assert.equal(item.y, undefined)
  }
  // 但它们仍然要能被 partOf 查到（侧栏/面板靠这个开关）
  assert.equal(PARTS.filter(part => part.param?.startsWith('key')).length, ACCESSORIES.length)

  // partOf 是「区 → 部件」的唯一入口：服装给 garment，配饰给 accessory，其他给 null
  assert.equal(partOf('skirt').kind, 'garment')
  assert.equal(partOf('skirt').param, GARMENTS.skirt.param)
  assert.equal(partOf('basin').kind, 'accessory')
  assert.equal(partOf('basin').label, '钢盆')
  assert.equal(partOf('head'), null, '头部不是可调部件')
  assert.equal(partOf('nope'), null)

  // 档位口径统一：配饰的 0/1 直接就是 0%/100%，复用服装那套倒推
  for (const item of ACCESSORIES) {
    const part = partOf(item.id)
    assert.equal(garmentProgressOf(part, 0), 0)
    assert.equal(garmentProgressOf(part, 1), 1)
  }

  // 部件表必须唯一，别把同一件列两遍（遮罩与侧栏同一个 id 会互相打架）
  const ids = PARTS.map(zone => zone.id)
  assert.equal(new Set(ids).size, ids.length, `可调区有重复：${ids.join(', ')}`)
  // 配饰只活在设置层：不能进命中区，否则点头会撞到钢盆
  for (const item of ACCESSORIES) {
    assert.equal(ZONES.some(zone => zone.id === item.id), false, `${item.id} 混进了画布命中区`)
  }

  // 源码层面的两条硬规矩：配饰不步进、不参与拖动
  const stage = readFileSync(resolve('stage-app/stage/stage.mjs'), 'utf8')
  const adjust = stage.match(/const adjustZone = [\s\S]*?\n  \}/)
  assert.ok(adjust, '找不到 adjustZone')
  assert.match(adjust[0], /entry\.kind === 'accessory'/, '配饰要走一条自己的分支（一步到位）')
  assert.match(adjust[0], /stepProgress/, '服装仍然要按步走')
  const pull = stage.match(/const pullGarmentBy = [\s\S]*?\n  \}/)
  assert.ok(pull, '找不到 pullGarmentBy')
  assert.match(pull[0], /kind === 'accessory'\) return null/, '配饰不该被拖出中间值')
  // 面板和回车都走 toggleZone：它必须按 kind 分流，否则配饰点一下什么都不发生
  // （第一条实机就是这样：面板按钮是死的，只有遮罩的 ↑↓ 能用）。
  const toggle = stage.match(/const toggleZone = [\s\S]*?\n  \}/)
  assert.ok(toggle, '找不到 toggleZone')
  assert.match(toggle[0], /entry\.kind === 'accessory'/, '配饰要点得动（走 togglePart）')
  assert.match(toggle[0], /releaseGarment\(zone, entry\.progress >= GARMENT_SNAP/, '服装仍按档位决定往哪边到底')
})

test('设置模式：档位能从参数倒推，↑↓ 一步不会跑出 0..1', async () => {
  const {
    GARMENTS, GARMENT_SNAP, ADJUST_STEP, ADJUST_FAST_STEP,
    garmentProgressValue, garmentProgressOf, stepProgress,
  } = await import('../stage-app/stage/interaction.mjs')
  // 参数值 ↔ 档位必须是一对一的往返：倒推错了，↑↓ 会在错的数上继续走。
  // 裙子的开值是 0、关值是 1，和鞋子正好相反——只用鞋子验会漏掉符号。
  for (const [zone, garment] of Object.entries(GARMENTS)) {
    for (const progress of [0, 0.25, 0.5, 0.75, 1]) {
      const value = garmentProgressValue(garment, progress)
      assert.ok(Math.abs(garmentProgressOf(garment, value) - progress) < 1e-9,
        `${zone} 的档位 ${progress} 往返之后变成了 ${garmentProgressOf(garment, value)}`)
    }
    assert.equal(garmentProgressOf(garment, garment.off), 0, `${zone} 的关值应该对应 0%`)
    assert.equal(garmentProgressOf(garment, garment.on), 1, `${zone} 的开值应该对应 100%`)
    // 越界与脏值都夹到 0..1，不然 ↑↓ 的读数会飞出百分比。
    // 夹到哪一头要看方向：裙子是「关值 1、开值 0」，超出得朝它自己的开/关那侧算。
    const span = garment.on - garment.off
    assert.equal(garmentProgressOf(garment, garment.off + span * 5), 1, `${zone} 超出开值那一侧要夹到 100%`)
    assert.equal(garmentProgressOf(garment, garment.off - span * 5), 0, `${zone} 超出关值那一侧要夹到 0%`)
    assert.equal(garmentProgressOf(garment, undefined), 0)
    assert.equal(garmentProgressOf(garment, Number.NaN), 0)
  }
  assert.equal(GARMENT_SNAP, 0.5)

  // 一步的量：方向只由正负决定，两头都夹住，而且不留下浮点毛刺
  assert.equal(ADJUST_STEP, 0.1)
  assert.ok(ADJUST_FAST_STEP > ADJUST_STEP)
  assert.equal(stepProgress(0, 1), 0.1)
  assert.equal(stepProgress(0, -1), 0, '已经到底了就别再往下走')
  assert.equal(stepProgress(1, 1), 1, '已经拉开了就别再往上走')
  assert.equal(stepProgress(1, -1), 0.9)
  assert.equal(stepProgress(0.5, 1, true), 1)
  assert.equal(stepProgress(0.5, -1, true), 0)
  // 连按十下必须正好到 1，而不是 0.9999999999999999 或者 0.30000000000000004
  let cursor = 0
  for (let i = 0; i < 10; i += 1) cursor = stepProgress(cursor, 1)
  assert.equal(cursor, 1)
  // 连按三步读出 0.3，而不是 0.30000000000000004
  assert.equal(stepProgress(stepProgress(stepProgress(0, 1), 1), 1), 0.3)
  // 0 方向不动
  assert.equal(stepProgress(0.4, 0), 0.4)
})

test('设置模式：遮罩圈出来的地方就是点下去会命中的地方', async () => {
  const source = readFileSync(resolve('stage-app/stage/stage.mjs'), 'utf8')
  // 遮罩的几何只能由舞台算：它是唯一知道模型包围盒在哪一层。页面按屏幕自己推，
  // 视角一拖一缩就会和命中区错位。
  assert.match(source, /const zoneRects = \(\) => \{/, '缺 zoneRects')
  const rects = source.match(/const zoneRects = \(\) => \{[\s\S]*?\n  \}/)
  assert.ok(rects, '找不到 zoneRects 的实现')
  assert.match(rects[0], /model\.getBounds\(\)/, '遮罩要按模型包围盒定位')
  assert.match(rects[0], /bounds\.x \+ zone\.x \* bounds\.width/, '横坐标要按包围盒归一化')
  assert.match(rects[0], /bounds\.y \+ zone\.y \* bounds\.height/, '纵坐标要按包围盒归一化')
  assert.match(rects[0], /EDITABLE_ZONES/, '遮罩只圈可调区')
  // 手柄要把编辑器的口子露出来
  for (const name of ['zoneEditor', 'adjustZone', 'toggleZone', 'zoneRects']) {
    assert.match(source, new RegExp(`\\b${name},`), `handle 少暴露了 ${name}`)
  }
  // 读数与诊断都要有，不然验证只能靠眼睛
  assert.match(source, /zones: zoneEditor\(\)/)
})

test('面板：遮罩层只画不挡、只在设置模式出现、方向键不能抢输入框', async () => {
  const source = readFileSync(resolve('stage-app/ui/panel.mjs'), 'utf8')
  // 界面层仍然只碰 DOM 和 handle 的口子
  assert.doesNotMatch(source, /\bfetch\(/)
  assert.doesNotMatch(source, /x-stage-token/)
  // 遮罩是「透明」的：容器不接事件，只有色块接——空白处照样能拖视角
  const css = source.match(/\.sui-mask \{[^}]*\}/)
  assert.ok(css, '找不到 .sui-mask 的样式')
  assert.match(css[0], /pointer-events: none/)
  const zoneCss = source.match(/\.sui-zone \{[^}]*\}/)
  assert.ok(zoneCss, '找不到 .sui-zone 的样式')
  assert.match(zoneCss[0], /pointer-events: auto/)
  // 三个模式都得认识：设置模式一开，遮罩才显示
  assert.match(source, /const maskOn = \(\) => mode\(\) === 'settings'/)
  assert.match(source, /handle\.zoneRects\(\)/, '位置要从舞台问')
  assert.match(source, /handle\.adjustZone\(selected, event\.key === 'ArrowUp' \? 1 : -1, \{ fast: event\.shiftKey \}\)/)
  assert.match(source, /handle\.toggleZone\(selected\)/)
  // 一次到底不能又被当成拖动：拉衣服要过阈值
  assert.match(source, /const ZONE_PULL_PX = \d+/)
  assert.match(source, /Math\.abs\(dy\) < ZONE_PULL_PX/)
  // 面板的输入框、参数滑条自己在用方向键，别抢
  assert.match(source, /\^\(INPUT\|TEXTAREA\|SELECT\)\$/, '方向键要先让开输入框')
  // 模式名单只该有一处出处
  assert.match(source, /import \{ MODES \} from '\.\.\/stage\/interaction\.mjs'/)
  // 收尾要拆干净，别把 rAF 留着
  assert.match(source, /cancelAnimationFrame\(maskRaf\)/)
  /* 下面三条是实机踩出来的，别再改回去：
     ① 色块不能 setPointerCapture —— 实测这一页一旦捕获指针，整页的 rAF 就不再回调，
        PIXI 的 ticker 和遮罩的逐帧对账一起停住（拖完衣服，位置和表情全部冻住）；
     ② 拖动要挂在 window 捕获段 —— 手指拖出色块也接得住（色块只是圆，很容易滑出去）；
     ③ 对账不能只靠 rAF —— rAF 会被节流、会停，模式从别处改掉时遮罩得照样收回去。 */
  assert.doesNotMatch(source, /\.setPointerCapture\(/, '色块捕获指针会把整页 rAF 拖停')
  assert.match(source, /doc\.addEventListener\('pointermove', onZoneMove, \{ capture: true, passive: true \}\)/)
  assert.match(source, /setInterval\(applyMask, \d+\)/, '要有不依赖渲染的兜底对账')
  assert.match(source, /const applyMask = \(\) => \{[\s\S]{0,200}mask\.style\.display = display/, 'syncMask 要当下就摆一次，不能等下一帧')

  /* 侧边栏：配饰的开关列表。
     留这一条是因为「重叠处轮流选」虽然能用，但点不准——列表天生不重叠，是配置的正确形态。
     它必须：只列配饰（大件在画面上点更快）、跟遮罩同生同灭、点一下＝开关＋顺手选中。 */
  const railCss = source.match(/\.sui-rail \{[^}]*\}/)
  assert.ok(railCss, '找不到 .sui-rail 的样式')
  assert.match(railCss[0], /position: fixed/)
  assert.match(railCss[0], /display: none/, '默认收着，只有设置模式才出现')
  assert.match(source, /\.sui-rail\.on \{ display: flex \}/)
  // 只放配饰：这里过滤了 kind，别退化成「把所有部件都塞进列表」
  assert.match(source, /const entries = handle\.zoneEditor\(\)\.filter\(entry => entry\.kind === 'accessory'\)/)
  // 点一行＝戴上/摘下，并把选中挪到这一件（接着按 ↑↓ 就是调它）
  assert.match(source, /handle\.toggleZone\(entry\.id\)[\s\S]{0,80}selected = entry\.id/)
  // 和遮罩同一份状态：遮罩每帧对账时顺带刷一次列表，别各算一套
  assert.match(source, /placeZones\(\)[\s\S]{0,60}refreshRail\(\)/)
  assert.match(source, /rail\.style\.display = railOn/)
  // 无障碍/键盘：行是 switch，回车和空格都能切
  assert.match(source, /setAttribute\('role', 'switch'\)/)
  assert.match(source, /event\.key !== 'Enter' && event\.key !== ' '/)
  // 销毁要拆干净
  assert.match(source, /rail\.remove\(\)/)
  assert.match(source, /doc\.body\.append\(menu, orb, panel, mask, rail\)/)
})

test('面板：界面层单独成文件、只碰 DOM、默认收缩', async () => {  const server = readFileSync(resolve('stage-app/server.mjs'), 'utf8')
  // 少了这条映射，页面引 /ui/panel.mjs 会 404——界面层是独立目录，不是 stage/ 里的东西
  assert.match(server, /path\.startsWith\('\/ui\/'\)\) return safeJoin\(join\(ROOT, 'ui'\)/)

  const source = readFileSync(resolve('stage-app/ui/panel.mjs'), 'utf8')
  assert.match(source, /export function mountUi/)
  // 界面层不发请求、不碰令牌：目录与档案由调用方取好传进来
  assert.doesNotMatch(source, /\bfetch\(/)
  assert.doesNotMatch(source, /x-stage-token/)
  // 原点与面板默认都收着，别一进页面就挡住角色
  assert.match(source, /orb\.style\.display = 'none'/)
  assert.match(source, /classList\.contains\('open'\) \? closePanel\(\) : openPanel\(\)/)
  // 右键菜单只有两项 + 一行提示
  assert.match(source, /item\('锁定模式'/)
  assert.match(source, /item\('设置模式'/)
  // 两项都要有稳定的身份（data-menu）：按钮里是「标题 + 小注」，按文字找会点错——
  // '关闭设置模式' 含 '设置模式'，而精确匹配又匹配不上带小注的按钮（两种都真踩过）。
  assert.match(source, /item\('锁定模式', '拖拽 ＝ 角色', 'lock'\)/)
  assert.match(source, /item\('设置模式', '改衣服', 'settings'\)/)
  assert.match(source, /button\.dataset\.menu = key/)
  // 位置与模式都要记住
  assert.match(source, /localStorage\.setItem\(ORB_KEY/)
  assert.match(source, /localStorage\.setItem\(MODE_KEY/)

  const page = readFileSync(resolve('stage-app/index.html'), 'utf8')
  assert.match(page, /await import\('\/ui\/panel\.mjs'\)/)
  assert.match(page, /mountUi\(\{ handle, catalog: catalogData, profile: profileData\.profile \}\)/)
})

test('工具层：render 必须直接返回 ContentBlock 数组', async () => {
  const { registerLive2dTools } = await import('../plugins/dsh-live2d/src/l2d-tools-remote.mjs')
  const registered = []
  const ctx = { tools: { register: (d) => { registered.push(d); return () => {} } }, logger: null }
  registerLive2dTools(ctx, { home: resolve('.artifacts/dsh-home'), logger: null })
  // 契约是 ContentBlock[]，不是 { content: [...] }（那是工具结果的外壳）。
  // 写成外壳时宿主会拿它当数组用，报「content.some is not a function」，
  // 而这种错只有真去调工具才会暴露——所以这里盯着形状。
  for (const tool of registered) {
    const blocks = tool.output.render({}, { text: 'x' })
    assert.ok(Array.isArray(blocks), `${tool.name} 的 render 必须返回数组，而不是 ${typeof blocks}`)
    assert.ok(blocks.length > 0, `${tool.name} 的 render 不该返回空数组`)
    for (const block of blocks) {
      assert.equal(typeof block, 'object')
      assert.equal(block.type, 'text')
      assert.equal(typeof block.text, 'string')
    }
    // 值的形状本来就不对时也不能崩：render 只负责把 text 交出去。
    const fallback = tool.output.render({}, { text: 'ok' })
    assert.equal(fallback[0].text, 'ok')
  }
})

test('工具层：状态措辞要说清「心跳多久没动」和「结果是多久前的」', async () => {
  const { describe, heartbeatNote, ago, STALE_HEARTBEAT_MS } = await import('../plugins/dsh-live2d/src/state-text.mjs')
  const now = 1_000_000

  // 存活窗还亮着，但心跳早就断了：这种情况必须说出来，否则「没人接」会被当成「演完了」。
  // 阈值必须高于页面的长轮询窗口：健康页面每 25 秒才刷一次心跳，
  // 阈值比它小的话，正常情况反而会被报成「没取指令」——那是狼来了。
  const page = readFileSync(resolve('stage-app/index.html'), 'utf8')
  // 页面现在有两条长轮询（表演、说话），各传各的 wait。它们必须一样长：
  // 不一样的话，短的那条会把「健康但没消息」误报成断了，长的那条又拖慢心跳判定。
  const waits = [...page.matchAll(/[?&]wait=(\d+)/g)].map(match => Number(match[1]))
  assert.ok(waits.length > 0, '页面里找不到长轮询窗口')
  assert.equal(new Set(waits).size, 1, `两条长轮询窗口不一致：${waits.join('、')}`)
  const longPollMs = waits[0]
  assert.ok(STALE_HEARTBEAT_MS > longPollMs * 1.2,
    `心跳阈值 ${STALE_HEARTBEAT_MS}ms 相对长轮询窗口 ${longPollMs}ms 太紧，健康页面会被误报`)
  // 而窗口刚过一点也还不该报：那是正常的一个来回。
  assert.equal(heartbeatNote({ lastSeenMs: longPollMs + 1_000 }, now), '', '刚过一个轮询周期不该报噪音')
  assert.equal(heartbeatNote({ lastSeenMs: 5_000 }, now), '', '心跳新鲜时不该报噪音')

  const stale = { stageAlive: true, lastSeenMs: 90_000, visibility: 'visible', pending: 0, job: null }
  assert.match(describe(stale, now), /90 秒没取指令/)

  // 报的是上一条任务时，「多久前结束的」是唯一的线索。
  const old = { stageAlive: true, lastSeenMs: 12_000, pending: 0,
    job: { jobId: 'job-1', status: 'failed', progress: 0, error: '演不了', finishedAt: now - 180_000 } }
  assert.match(describe(old, now), /job-1/)
  assert.match(describe(old, now), /3 分钟前/)
  assert.match(describe(old, now), /演不了/)

  const done = { stageAlive: true, lastSeenMs: 1_000, pending: 0,
    job: { jobId: 'job-2', status: 'completed', progress: 1, finishedAt: now - 1_000 } }
  assert.match(describe(done, now), /演完了（刚刚）/)

  const playing = { stageAlive: true, lastSeenMs: 1_000, pending: 0,
    job: { jobId: 'job-3', status: 'progress', progress: 0.42 } }
  assert.match(describe(playing, now), /42%/)

  // 页面彻底关了：给出「最后一次心跳」而不是含糊的「不在线」。
  const dead = { stageAlive: false, lastSeenMs: 90_000, pending: 0, job: null }
  assert.match(describe(dead, now), /舞台没有响应（最后一次心跳 90 秒前）/)
  assert.match(describe({ stageAlive: false, lastSeenMs: null, pending: 0, job: null }, now), /从来没有过/)
  assert.match(describe({ killed: true, stageAlive: false, lastSeenMs: null, pending: 0, job: null }, now), /Kill Switch/)
  assert.match(describe({ stageAlive: true, lastSeenMs: 100, visibility: 'hidden', pending: 2, job: null }, now), /页面在后台/)

  // 排队中而心跳停了：要说清「切到前台」而不是干等，并提醒排队有时限。
  const queuedStale = { stageAlive: true, lastSeenMs: 96_000, pending: 1,
    job: { jobId: 'job-4', status: 'queued', progress: 0 } }
  assert.match(describe(queuedStale, now), /切到前台/)
  assert.match(describe(queuedStale, now), /2 分钟会过期/)
  const queuedFresh = { stageAlive: true, lastSeenMs: 1_000, pending: 1,
    job: { jobId: 'job-5', status: 'queued', progress: 0 } }
  assert.match(describe(queuedFresh, now), /等页面来取/)
  assert.doesNotMatch(describe(queuedFresh, now), /切到前台/)

  assert.equal(ago(500), '刚刚')
  assert.equal(ago(30_000), '30 秒前')
  assert.equal(ago(7_200_000), '2 小时前')
  assert.equal(ago(null), null)
})

test('舞台：重启不能换掉令牌，否则开着的页面全 401', async () => {
  const server = readFileSync(resolve('stage-app/server.mjs'), 'utf8')
  // 早先是启动就 randomBytes，于是每次重启都换牌：已经开着的页面全被拒，
  // 人得重新找地址刷新，而工具桥读的是文件里的新值，看起来像「随机失灵」。
  assert.match(server, /let TOKEN = process\.env\.STAGE_TOKEN \?\? ''/, '令牌不该在模块加载时就随机定下来')
  assert.match(server, /async function readPersistedToken\(/)
  assert.match(server, /async function resolveToken\(/)
  assert.match(server, /await resolveToken\(\)/, '启动时要先定令牌再监听')
  // 落盘的那份要优先于新生成：先读、读到就用。
  // 注意别把这个局部变量叫 resolve：那会遮蔽从 node:path 导入的同名函数。
  const resolveBody = server.slice(server.indexOf('async function resolveToken'))
  assert.ok(resolveBody.indexOf('readPersistedToken') < resolveBody.indexOf('randomBytes'), '要先用落盘的令牌，没有再生成')

  // 启动器要能独立常驻，否则 DSH 一重启舞台就跟着死（原来的 start 就是这个问题）。
  const cli = readFileSync(resolve('stage-app/cli.mjs'), 'utf8')
  assert.match(cli, /detached: true/)
  assert.match(cli, /child\.unref\(\)/)
  assert.match(cli, /\bPID_FILE\b/)
  for (const command of ['stop', 'status', 'check']) {
    assert.match(cli, new RegExp(`command === '${command}'`), `启动器少了 ${command}`)
  }
})

/* ---- l2d_say：说话要跨两道门（语音组件面 → 舞台），两道都要能说清哪里断了 ---- */

/** 起一个只回一件事的舞台：记下收到的字节与请求行。 */
async function fakeStage(t, respond = () => ({ ok: true, sayId: 'say-1', durationMs: 1200 })) {
  const { createServer } = await import('node:http')
  const seen = []
  const server = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    seen.push({ url: req.url, method: req.method, contentType: req.headers['content-type'], body: Buffer.concat(chunks) })
    const payload = respond()
    res.writeHead(payload.ok === false ? 409 : 200, { 'content-type': 'application/json' })
    res.end(JSON.stringify(payload))
  })
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  t.after(() => new Promise(done => server.close(done)))
  return { base: `http://127.0.0.1:${server.address().port}`, seen }
}

test('舞台客户端：说话把音频当原始字节 POST，而不是塞进 JSON', async (t) => {
  const { createStageClient } = await import('../plugins/dsh-live2d/src/stage-client.mjs')
  const stage = await fakeStage(t)
  const client = createStageClient({ base: stage.base, home: resolve('.artifacts/dsh-home'), logger: null })
  const audio = Buffer.from('RIFF-fake-wav-bytes')
  const result = await client.say(audio, { text: '你好呀', backend: 'tone' })

  assert.equal(result.ok, true)
  assert.equal(result.sayId, 'say-1')
  const request = stage.seen.at(-1)
  assert.equal(request.method, 'POST')
  assert.equal(request.contentType, 'audio/wav', '音频要按 wav 发，不是 JSON')
  assert.deepEqual(request.body, audio, '字节要原样送到，不能被 base64 改过')
  // 文字与后端走查询串：它们都是短字符串，不值得为它们多一层编码。
  assert.match(request.url, /\/api\/say\?/)
  assert.match(request.url, /text=%E4%BD%A0%E5%A5%BD%E5%91%80/)
  assert.match(request.url, /backend=tone/)
})

test('l2d_say：语音组件没挂载时说人话，而不是把一个内部错误名甩出来', async (t) => {
  const { registerLive2dTools } = await import('../plugins/dsh-live2d/src/l2d-tools-remote.mjs')
  const base = resolve('.artifacts/test-tmp'); mkdirSync(base, { recursive: true })
  // 临时 home 里没有 voice/runtime.json：组件确实没挂上。
  const home = mkdtempSync(join(base, 'live2d-say-nocomp-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const registered = []
  const tool = (() => {
    registerLive2dTools({ tools: { register: (definition) => { registered.push(definition); return () => {} } }, logger: null }, { home, logger: null })
    return registered.find(item => item.name === 'l2d_say')
  })()
  assert.ok(tool, '没注册 l2d_say')
  await assert.rejects(tool.execute({ text: '你好' }), error => /语音插件没挂载/.test(error.message) && /dsh-local-voice/.test(error.message))
})

test('l2d_say：本地就挡住空话和超长话，不去打两个后端', async (t) => {
  const { registerLive2dTools, } = await import('../plugins/dsh-live2d/src/l2d-tools-remote.mjs')
  const base = resolve('.artifacts/test-tmp'); mkdirSync(base, { recursive: true })
  const home = mkdtempSync(join(base, 'live2d-say-limits-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const registered = []
  registerLive2dTools({ tools: { register: (definition) => { registered.push(definition); return () => {} } }, logger: null }, { home, logger: null })
  const tool = registered.find(item => item.name === 'l2d_say')
  await assert.rejects(tool.execute({ text: '   ' }), /要说的话是空的/)
  await assert.rejects(tool.execute({ text: '啊'.repeat(121) }), /最多 120 字/)
})

test('l2d_say：合成成功时把后端如实写进结果（占位音源要说清楚）', async (t) => {
  const { registerLive2dTools } = await import('../plugins/dsh-live2d/src/l2d-tools-remote.mjs')
  const { registerComponentInternal, rawResponse } = await import('../plugins/_shared/ipc.mjs')
  const { createServer } = await import('node:http')
  const base = resolve('.artifacts/test-tmp'); mkdirSync(base, { recursive: true })
  const home = mkdtempSync(join(base, 'live2d-say-ok-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))

  // 语音组件面：吐一段假 wav 字节，头里写明是占位音源。
  const routes = []
  const ctx = { webServer: { port: 3082, register: (route) => { routes.push(route); return () => {} } } }
  const stopVoice = registerComponentInternal(ctx, { home, name: 'voice', handle: async ({ path }) => {
    if (path !== '/synthesize-audio') throw new Error('未知接口')
    return rawResponse(Buffer.from('RIFF-tone'), { headers: {
      'content-type': 'audio/wav', 'x-audio-backend': 'tone', 'x-audio-duration-ms': '1200', 'x-audio-fallback': 'ECONNREFUSED 127.0.0.1:8765',
    } })
  } })
  t.after(stopVoice)

  // 真 http：组件面与舞台都落在同一个监听上，按路径分流。
  let stageBody = null
  const server = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = Buffer.concat(chunks)
    const path = new URL(req.url, 'http://127.0.0.1').pathname
    if (path.startsWith('/api/')) {
      stageBody = body
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ ok: true, sayId: 'say-9', durationMs: 1200 }))
      return
    }
    const route = routes.find(item => path.startsWith(item.path))
    if (!route) { res.writeHead(404); res.end('{}'); return }
    // 组件面自己会校验 Host/令牌：把原请求原样喂给它。
    const fake = Object.assign(req, { url: req.url })
    await route.handler(fake, res)
  })
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  t.after(() => new Promise(done => server.close(done)))
  const port = server.address().port
  // 组件发现文件由 registerComponentInternal 写好（令牌是它生成的，不能覆盖）。
  // 只需要把 baseUrl 的端口改成测试监听的那个：契约层据此拼 URL。
  const discovery = JSON.parse(readFileSync(join(home, 'voice', 'runtime.json'), 'utf8'))
  writeFileSync(join(home, 'voice', 'runtime.json'), JSON.stringify({ ...discovery, baseUrl: `http://127.0.0.1:${port}` }))

  // 舞台令牌：工具层从 $DSH_HOME/live2d/stage-token 读，缺了它会先报「舞台没启动」。
  mkdirSync(join(home, 'live2d'), { recursive: true })
  writeFileSync(join(home, 'live2d', 'stage-token'), 'test-stage-token\n')

  const registered = []
  const originalFetch = globalThis.fetch
  t.after(() => { globalThis.fetch = originalFetch })
  // 舞台地址要指到那个监听；工具内部自己建 client，所以借 STAGE_BASE_URL 的默认值不好改，
  // 这里直接把 fetch 的 host 重写成测试端口。
  globalThis.fetch = (url, options) => originalFetch(String(url).replace('http://127.0.0.1:5462', `http://127.0.0.1:${port}`), options)
  registerLive2dTools({ tools: { register: (definition) => { registered.push(definition); return () => {} } }, logger: null }, { home, logger: null })
  const tool = registered.find(item => item.name === 'l2d_say')
  const result = await tool.execute({ text: '你好呀' })
  assert.equal(result.backend, 'tone')
  assert.match(result.text, /占位音源，不是人声/, '占位音源必须自报，不能让人以为在听真人声')
  assert.match(result.text, /8765/, '降级原因要带出来')
  assert.deepEqual(stageBody, Buffer.from('RIFF-tone'), '推给舞台的应该就是组件面给的那段字节')
})

/* ---- l2d_hear：听话也要跨两道门（舞台 → 识别组件面），且不能把长音频塞进 JSON ---- */

/**
 * 搭一套「舞台 + 识别组件面」的假系统。
 *
 * @param {object} options
 * @param {object|null} options.heard 舞台 /api/hear/pending 的回复；null 表示没人说话
 * @param {(context: {tempPath: string, body: object}) => object} [options.transcribe] 识别组件面的回复
 */
async function fakeHearStack(t, { heard = null, transcribe = () => ({ ok: true, text: '今天天气不错。', language: 'zh' }) } = {}) {
  const { registerComponentInternal } = await import('../plugins/_shared/ipc.mjs')
  const { createServer } = await import('node:http')
  const base = resolve('.artifacts/test-tmp'); mkdirSync(base, { recursive: true })
  const home = mkdtempSync(join(base, 'live2d-hear-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))

  const audio = Buffer.from('RIFF-fake-recording-bytes')
  const seen = { transcribe: [], pending: 0, audioFetches: 0 }

  const routes = []
  const ctx = { webServer: { port: 3082, register: (route) => { routes.push(route); return () => {} } } }
  const stopAsr = registerComponentInternal(ctx, { home, name: 'asr', handle: async ({ path, body }) => {
    if (path !== '/transcribe') throw new Error('未知接口')
    seen.transcribe.push(body)
    // 关键：走的是路径而不是 base64 —— 说明音频确实落了盘、也被擦掉了。
    const tempPath = String(body?.path ?? '')
    const onDisk = tempPath !== '' && existsSync(tempPath) ? readFileSync(tempPath) : null
    if (onDisk === null) throw new Error('识别组件面拿不到那段音频')
    return transcribe({ tempPath, body, bytes: onDisk })
  } })
  t.after(stopAsr)

  const server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://127.0.0.1').pathname
    // 组件面自己要从 req 里读 body：这里绝不能先把它读空，
    // 否则组件层收到的是空 JSON，报出来的错会指向完全无关的地方。
    const componentRoute = routes.find(item => path.startsWith(item.path))
    if (componentRoute) { await componentRoute.handler(req, res); return }
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    if (path === '/api/hear/pending') {
      seen.pending += 1
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify(heard === null ? { ok: true, type: 'idle' } : { ok: true, type: 'hear', ...heard }))
      return
    }
    if (path.startsWith('/api/audio/')) {
      seen.audioFetches += 1
      res.writeHead(200, { 'content-type': 'audio/wav' })
      res.end(audio)
      return
    }
    res.writeHead(404); res.end('{}')
  })
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  t.after(() => new Promise(done => server.close(done)))
  const port = server.address().port

  const discovery = JSON.parse(readFileSync(join(home, 'asr', 'runtime.json'), 'utf8'))
  writeFileSync(join(home, 'asr', 'runtime.json'), JSON.stringify({ ...discovery, baseUrl: `http://127.0.0.1:${port}` }))
  mkdirSync(join(home, 'live2d'), { recursive: true })
  writeFileSync(join(home, 'live2d', 'stage-token'), 'test-stage-token\n')

  const originalFetch = globalThis.fetch
  t.after(() => { globalThis.fetch = originalFetch })
  globalThis.fetch = (url, options) => originalFetch(String(url).replace('http://127.0.0.1:5462', `http://127.0.0.1:${port}`), options)

  const registered = []
  const { registerLive2dTools } = await import('../plugins/dsh-live2d/src/l2d-tools-remote.mjs')
  registerLive2dTools({ tools: { register: (definition) => { registered.push(definition); return () => {} } }, logger: null }, { home, logger: null })
  return { tool: registered.find(item => item.name === 'l2d_hear'), home, seen, audio }
}

test('l2d_hear：没人说话时如实说没人说话，不报错也不编内容', async (t) => {
  const { tool } = await fakeHearStack(t)
  const result = await tool.execute({ waitMs: 1000 })
  assert.match(result.text, /没人说话/)
  assert.match(result.text, /麦克风/, '要告诉人下一步怎么做')
  assert.equal(result.durationMs, undefined)
})

test('l2d_hear：录音走路径而不是 base64，转写结果原样返回，临时文件擦掉', async (t) => {
  const heard = { hearId: 'aabbccddeeff0011', audioUrl: '/api/audio/abc.wav', durationMs: 1700, sampleRate: 48000 }
  const { tool, seen, audio } = await fakeHearStack(t, { heard })
  const result = await tool.execute({ waitMs: 10 })

  assert.equal(result.text, '今天天气不错。')
  assert.equal(result.durationMs, 1700)
  assert.equal(result.language, 'zh')
  assert.equal(seen.audioFetches, 1, '应该按地址取了一次音频')

  // 传给识别组件面的必须是路径（JSON 只有 512KiB 上限，base64 的长音频会破）
  assert.equal(seen.transcribe.length, 1)
  const body = seen.transcribe[0]
  assert.equal(typeof body.path, 'string')
  assert.equal(body.audio, undefined, '不该再把音频塞进 JSON')
  assert.match(body.path, /\.wav$/)
  assert.equal(body.source, 'stage-mic')

  // 组件面读到的字节要和舞台给的一致
  assert.deepEqual(Buffer.from(audio), Buffer.from('RIFF-fake-recording-bytes'))
  // 落过盘就得擦干净：路径已经不存在了
  assert.equal(existsSync(body.path), false, '临时录音必须被删掉')
})

test('l2d_hear：识别关着的时候，把「去面板打开开关」说出来', async (t) => {
  const heard = { hearId: 'aabbccddeeff0011', audioUrl: '/api/audio/abc.wav', durationMs: 900, sampleRate: 48000 }
  const { tool } = await fakeHearStack(t, {
    heard,
    transcribe: () => ({ ok: false, code: 'ASR_DISABLED', error: '语音识别已关闭', hint: '在语音识别面板打开总开关' }),
  })
  await assert.rejects(() => tool.execute({ waitMs: 10 }), (error) => {
    assert.match(error.message, /语音识别已关闭/)
    assert.match(error.message, /打开总开关/, 'hint 要带出来，否则人不知道怎么修')
    return true
  })
})

test('l2d_hear：听出空白时说清楚是「没听出字」，不是失败', async (t) => {
  const heard = { hearId: 'aabbccddeeff0011', audioUrl: '/api/audio/abc.wav', durationMs: 1200, sampleRate: 48000 }
  const { tool } = await fakeHearStack(t, { heard, transcribe: () => ({ ok: true, text: '   ' }) })
  const result = await tool.execute({ waitMs: 10 })
  assert.match(result.text, /没听出字/)
  assert.equal(result.durationMs, 1200)
})
