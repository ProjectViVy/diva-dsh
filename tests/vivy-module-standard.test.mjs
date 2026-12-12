/* VIVY 模块开发规范的门禁（执行面：skills/vivy-module-dev/SKILL.md）。
 *
 * 只读仓库、不 spawn 子进程、不写文件：所有检查都是把源码文本读进来做断言。
 * 注意在 Windows ACL 沙箱里 `node --test` 会 spawn EPERM，只能直接执行本文件：
 *   node tests/vivy-module-standard.test.mjs
 *
 * 三组检查：
 *   1. 左栏注册必须登记分组 —— 源码里每一条 `sidebar.panellist` 都要在 REGISTRY 里，
 *      group 要跟 `sidebar-core.js` 的 KEEP/HEART/TOOL 白名单和 order 区间对得上。
 *   2. 面板骨架门禁 —— 只对新面板（不在这份 LEGACY 冻结清单里的客户端文件）。
 *   3. 失败信息本身要能读 —— 每条断言都说清「哪个文件、缺什么、按规范哪一节改」，
 *      因为这条门禁以后拦的是模型自己；最后一组测试直接对失败文案做自检。
 *
 * 为什么要 REGISTRY 而不是全自动判分组：`sidebar.panellist` 的注册项本身没有 group 字段，
 * 分组是 `sidebar-core.js` 在 DOM 上按「图标声明 → 该组白名单」事后判的。这是两份事实，
 * 所以要有一张表把意图写下来、再让测试拿源码和白名单去对——两边任何一边动了，这里就红。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const SKILL = 'skills/vivy-module-dev/SKILL.md'
const HINT = 'skills/vivy-module-dev'
const at = (file) => join(root, file)
const read = (file) => readFileSync(at(file), 'utf8')

/* ---------------------------------------------------------------- 源码扫描 */

/* 会注册左栏入口的客户端源码。plugins/ 下两种落点都真实存在（老插件是
   `plugins/<name>/client.js`，新插件是 `plugins/<name>/src/client.js`），
   生成 SurfCore 面板的 `scripts/lib/surfcore-panel.mjs` 也要算进来——它的 bundle
   写进只读子模块，仓里能看到注册写法的只有这个生成器。 */
function pluginClientFiles() {
  const files = []
  for (const entry of readdirSync(at('plugins'), { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    for (const sub of ['src/client.js', 'client.js']) {
      const file = `plugins/${entry.name}/${sub}`
      if (existsSync(at(file))) files.push(file)
    }
  }
  return files.sort()
}

const CLIENT_FILES = pluginClientFiles()
const SCAN_FILES = [...CLIENT_FILES, 'scripts/lib/surfcore-panel.mjs']

/* 注册写法按 SKILL 第 4 节的规范顺序解析：name → id → order → label。id 可能是
   字面量，也可能是生成器里的常量（SurfCore 的 `NS`），第二种靠 REGISTRY 的
   `sourceId` 对上。label 只认字面量；`t('…')` 或变量一律解析成 null，交给 LOCALIZED。 */
const PANEL_REGISTRATION = new RegExp(
  'name:\\s*[\'"]sidebar\\.panellist[\'"]' +
  '[\\s\\S]{0,240}?id:\\s*(?:[\'"]([\\w.@/-]+)[\'"]|([A-Za-z_$][\\w$]*))' +
  '[\\s\\S]{0,160}?order:\\s*(-?\\d+)' +
  '[\\s\\S]{0,200}?label:\\s*(?:\\(\\s*\\)\\s*=>\\s*)?(?:[\'"`]([^\'"`]*)[\'"`])?',
  'g',
)

function panelRegistrationsIn(file) {
  const source = read(file)
  const found = []
  for (const match of source.matchAll(PANEL_REGISTRATION)) {
    found.push({
      file,
      idToken: match[1] ?? match[2],
      order: Number(match[3]),
      label: match[4] ?? null,
    })
  }
  return found
}

const SOURCE_REGISTRATIONS = SCAN_FILES.flatMap(panelRegistrationsIn)

/* --------------------------------------------------------------- REGISTRY */

/* 左栏注册表：源码里每一条 `sidebar.panellist` 一行。
   - file：注册所在的仓内文件（与 SCAN_FILES 对账）
   - id：面板 id（`main` 的 key 与它相同）；生成器里 id 是常量时用 sourceId 写原样 token
   - order：注册的 order，改动它会挪动行位置
   - label：运行时可见标签；`t()`/变量取不到字面量时为 null，并必须进 LOCALIZED
   - group：heart = VIVY心核（10–16）｜tools = VIVY工具（17–29）｜resident = 不进组的常驻行
   分组不是装饰：`sidebar-core.js` 用「图标声明 → 该组白名单」决定一行折进哪个组，
   两边都不命中就是**野生行**——不带头、不折叠、也不搬动。2026-12-11 起心核也不再是兜底。 */
const REGISTRY = [
  // VIVY心核：产品面板
  { file: 'scripts/lib/surfcore-panel.mjs', id: 'surfcore', sourceId: 'NS', order: 10, label: null, group: 'heart' },
  { file: 'plugins/memory/src/client.js', id: 'memory', order: 12, label: '记忆卡片', group: 'heart' },
  { file: 'plugins/dsh-mempalace/src/client.js', id: 'mempalace', order: 13, label: '记忆宫殿', group: 'heart' },
  { file: 'plugins/dsh-laputa/src/client.js', id: 'laputa', order: 14, label: '人格', group: 'heart' },
  { file: 'plugins/dsh-evolution/src/client.js', id: 'evolution', order: 15, label: '进化', group: 'heart' },

  { file: 'plugins/dsh-see-now/client.js', id: 'see-now', order: 16, label: '我看到了', group: 'heart' },
  // 常驻行：在两组之上，不进组
  { file: 'plugins/dsh-daily/client.js', id: 'daily', order: -5, label: '日常', group: 'resident' },
  // VIVY工具：工具面板
  { file: 'plugins/dsh-daily/client.js', id: 'assistant', order: 17, label: '个人助手', group: 'tools' },
  { file: 'plugins/dsh-connectors/client.js', id: 'connectors', order: 18, label: null, group: 'tools' },
  /* 汐频道：2026-12-08 建的仓、2026-12-10 合并进 main 时补登记。order 12 与「记忆卡片」同号，
     但两者都落在心核区间，同号只影响运行时先后，不改分组。2026-12-12 面板已按本规范重写，
     它不再在 LEGACY 里，下面第 2 组的骨架门禁会真正检查它。 */
  { file: 'plugins/dsh-surfchannel/client.js', id: 'surfchannel', order: 12, label: 'surfchannel', group: 'heart' },
]

/* 标签是本地化/间接字符串的注册项：跳过 label 白名单对账（静态取不到运行时的字面量），
   但**仍然必须**出现在 REGISTRY 里，group 与 order 一样要判。 */
const LOCALIZED = new Map([
  ['surfcore', 'label 是 `() => NAMES.nav`：SurfCore 面板名由生成器常量给出，静态取不到字面量；运行时是固定产品名「SurfCore」，不是会变的翻译串'],
  ['connectors', 'label 是 `() => t(\'nav\')`：随界面语言换成「技能与连接器」/「Skills & Connectors」，TOOL 白名单两个语言都登记了'],
])

/* group 的 order 区间（SKILL 第 4 节）。resident 不进组，没有区间。 */
const RANGES = { heart: [10, 16], tools: [17, 29] }

/* 历史上已经发生、且由放置规则兜底的例外。写在这里等于留一份决策记录：
   它不在区间里，但既不能悄悄改 order（会挪动行位置），也不能悄悄挪组。 */
const ORDER_EXEMPT = [
  {
    id: 'msp',
    label: 'MSP',
    order: 40,
    group: 'tools',
    outside: 'npm 第三方 dsh-msp，不在本仓 plugins/ 扫描集内',
    reason:
      '2026-12-03 由位置边界兜底：order 40 渲染在工具块之后，标签「MSP」在 TOOL 白名单里被收进 VIVY工具，' +
      '于是行位置与成员资格在收组时打架（收工具留孤行、收心核行无故消失）。它按 tools 归组是决策，' +
      '再挪 order 会改变主人看到的行位置，见 docs/research/vivy-module-ui-and-sidebar-standard.md 第 4 节',
  },
]

const rowFor = (registration, registry = REGISTRY) => registry.find(
  (row) => row.file === registration.file && (row.id === registration.idToken || row.sourceId === registration.idToken),
)

/* ---------------------------------------------- sidebar-core.js 的白名单真身 */

const SIDEBAR_CORE = 'plugins/dsh-vivy-studio/sidebar-core.js'
const coreSource = read(SIDEBAR_CORE)

/* 从源码里抠出 `/^…$/i` 的 source 和 flags，再 `new RegExp` 真跑一遍。
   不抄一份副本：白名单改了，这里必须跟着红。
   逐字符读而不是用一条正则去套：`/` 在字符类里不需要转义、`\s` 里的反斜杠是合法转义，
   一条正则分不清这两件事（TOOL 里就同时有 `\s` 和 `&`）。 */
function whitelist(name) {
  const head = new RegExp('const ' + name + ' = /').exec(coreSource)
  assert.ok(head, `${SIDEBAR_CORE} 里找不到 ${name} 正则 → 分组判据没了，按 ${HINT} 第 4 节补回来`)
  let index = head.index + head[0].length
  let source = ''
  let inClass = false
  for (; index < coreSource.length; index += 1) {
    const char = coreSource[index]
    if (char === '\\') {
      source += char + coreSource[index + 1]
      index += 1
      continue
    }
    if (char === '[') inClass = true
    else if (char === ']') inClass = false
    else if (char === '\n') assert.fail(`${SIDEBAR_CORE}: ${name} 正则跨行了，门禁读不出字面量 → 按 ${HINT} 第 4 节把它写回单行`)
    else if (char === '/' && !inClass) break
    source += char
  }
  assert.ok(source !== '', `${SIDEBAR_CORE}: ${name} 正则取到空串 → 解析器出错，检查本文件的 whitelist()`)
  const flags = /^[a-z]*/.exec(coreSource.slice(index + 1))[0]
  return new RegExp(source, flags.includes('i') ? flags : `${flags}i`)
}

const KEEP = whitelist('KEEP')
const TOOL = whitelist('TOOL')
const HEART = whitelist('HEART')

/* 图标上的声明（`data-vivy-group="tools"`）是运行时最高优先级的判据，
   所以门禁也认它：有声明就按声明对账，没有才回落到标签白名单。
   两种写法都认：JS 属性对象 `'data-vivy-group': 'tools'` 与 HTML 属性 `data-vivy-group="tools"`。 */
function declaredIn(source) {
  const match = /data-vivy-group["']?\s*[:=]\s*['"](heart|tools)['"]/.exec(source)
  return match === null ? null : match[1]
}

function declaredGroup(file) {
  return file === '' ? null : declaredIn(read(file))
}

test('第 1 组 · 图标声明能被读出来，非法值当没写', () => {
  assert.equal(declaredIn(`h('svg', { 'data-vivy-group': 'tools' })`), 'tools', 'JS 属性对象的声明读不出来')
  assert.equal(declaredIn('<svg data-vivy-group="heart">'), 'heart', 'HTML 属性的声明读不出来')
  assert.equal(declaredIn(`h('svg', { 'data-vivy-group': 'vibes' })`), null, '非法组名被当成声明，运行时会忽略它')
  assert.equal(declaredIn('h(\'div\')'), null, '没有声明却读出了组')
})

/* ========================================================= 第 1 组：左栏注册 */

function coverageProblems(registrations, registry = REGISTRY) {
  const problems = []
  for (const registration of registrations) {
    if (rowFor(registration, registry) === undefined) {
      problems.push(
        `${registration.file}: 源码里注册了 sidebar.panellist（id=${registration.idToken}，order=${registration.order}，` +
        `label=${registration.label === null ? '非字面量' : `「${registration.label}」`}），REGISTRY 里没有这一条。\n` +
        `  → 在 REGISTRY 里补一行（file / id / order / label / group），并按 ${HINT} 的第 5 节确认 order 区间` +
        `（心核 10–16 / 工具 17–29 / 常驻行不进组）；group 按第 4 节定，别凭观感。`,
      )
    }
  }
  const scanned = new Set(registrations.map((registration) => registration.file))
  for (const row of registry) {
    if (!scanned.has(row.file)) continue
    if (registrations.some((registration) => rowFor(registration, [row]) !== undefined)) continue
    problems.push(
      `${row.file}: REGISTRY 里登记了面板 ${row.id}（order=${row.order}），但源码里已经没有这条注册。\n` +
      `  → 面板删了就从 REGISTRY 删掉这一行，还在就核对 id/order 是否改了（${HINT} 第 4 节）。`,
    )
  }
  return problems
}

test('第 1 组 · 源码里的每一条 sidebar.panellist 都在 REGISTRY 里，且 id/order/label 对得上', () => {
  const problems = coverageProblems(SOURCE_REGISTRATIONS)
  for (const registration of SOURCE_REGISTRATIONS) {
    const row = rowFor(registration)
    if (row === undefined) continue // 已在 problems 里，不必重复报
    if (row.order !== registration.order) {
      problems.push(
        `${registration.file}: 面板 ${row.id} 的 order 与源码不一致（REGISTRY ${row.order} / 源码 ${registration.order}）。\n` +
        `  → 以源码为准改 REGISTRY；如果确实要挪位置，先按 ${HINT} 第 4 节确认新 order 仍在该组区间内。`,
      )
    }
    if (!LOCALIZED.has(row.id) && registration.label !== null && row.label !== registration.label) {
      problems.push(
        `${registration.file}: 面板 ${row.id} 的 label 与源码不一致（REGISTRY「${row.label}」/ 源码「${registration.label}」）。\n` +
        `  → 标签是可见文案，改名要同步 REGISTRY；同名再回 ${HINT} 第 4 节核一次它还在不在原来那一组。`,
      )
    }
    if (!LOCALIZED.has(row.id) && registration.label === null && row.label === null) {
      problems.push(
        `${registration.file}: 面板 ${row.id} 的 label 解析不出字面量（用了 t() 或变量）。\n` +
        `  → 在 LOCALIZED 里加一条并写清为什么不用对账（${HINT} 第 4 节：新面板请用固定的产品名做标签）。`,
      )
    }
  }
  assert.deepEqual(problems, [], `左栏注册没有全部登记分组：\n${problems.join('\n')}`)
})

test('第 1 组 · order 落在所属组的区间里，区间外必须有 ORDER_EXEMPT 记录', () => {
  const problems = []
  for (const row of REGISTRY) {
    const range = RANGES[row.group]
    if (range === undefined) continue // resident 不进组
    if (row.order >= range[0] && row.order <= range[1]) continue
    if (ORDER_EXEMPT.some((exempt) => exempt.id === row.id)) continue
    problems.push(
      `${row.file}: 面板 ${row.id}（label「${row.label}」）被登记为 ${row.group}，order=${row.order} 却在 ` +
      `${range[0]}–${range[1]} 之外。\n` +
      `  → ${row.group === 'tools' ? '工具面板的 order 必须落 17–29' : '心核面板的 order 必须落 10–16'}，` +
      `否则行位置与成员资格会把收组撕开（${HINT} 第 4 节）；确实要破例就写进 ORDER_EXEMPT 并附理由。`,
    )
  }
  assert.deepEqual(problems, [], `order 区间不对账：\n${problems.join('\n')}`)
})

test('第 1 组 · label 与 sidebar-core.js 的 KEEP / HEART / TOOL 白名单一致', () => {
  const problems = []
  for (const row of REGISTRY) {
    if (LOCALIZED.has(row.id)) continue
    assert.ok(row.label !== null, `${row.file}: REGISTRY 里 ${row.id} 没有 label，也不是 LOCALIZED → 补上运行时标签`)
    const inKeep = KEEP.test(row.label)
    const inTool = TOOL.test(row.label)
    const inHeart = HEART.test(row.label)
    if (row.group === 'resident') {
      if (!inKeep) {
        problems.push(
          `${row.file}: 面板 ${row.id}（label「${row.label}」）被登记为常驻行，但没命中 KEEP 白名单。\n` +
          `  → 常驻行要在 ${SIDEBAR_CORE} 的 KEEP 里登记，否则它会变成野生行、不再跟着列表走（${HINT} 第 4 节）。`,
        )
      }
      continue
    }
    /* A panel may declare its group on its icon, and the script reads that
       declaration before any label. When it does, the declaration is the source
       of truth and the label may legitimately sit on the other side of the
       whitelist — check the runtime answer instead of guessing from the name. */
    const declared = declaredGroup(row.file)
    if (declared !== null) {
      if (declared !== row.group) {
        problems.push(
          `${row.file}: 面板 ${row.id} 的图标声明了 data-vivy-group="${declared}"，REGISTRY 却写 ${row.group}。\n` +
          `  → 运行时按声明归组，两边只能有一个说法：改 REGISTRY 的 group，或改图标上的声明（${HINT} 第 4 节）。`,
        )
      }
      continue
    }
    /* 心核自 2026-12-11 起也是白名单制：没进 HEART 就没有组，行会变成野生行。 */
    if (row.group === 'heart') {
      if (!inHeart) {
        problems.push(
          `${row.file}: 面板 ${row.id}（label「${row.label}」）被登记为 heart，但没命中 HEART 白名单。\n` +
          `  → 在 ${SIDEBAR_CORE} 的 HEART 里登记它的标签；否则运行时它是野生行：不带头、不折叠、也不跟组收起（${HINT} 第 4 节）。`,
        )
      }
      if (inKeep || inTool) {
        problems.push(
          `${row.file}: 面板 ${row.id}（label「${row.label}」）被登记为 heart，却命中 ${inKeep ? 'KEEP' : 'TOOL'} 白名单。\n` +
          `  → 运行时它会被分到别处：改 REGISTRY 的 group，或按 ${HINT} 第 4 节改标签/白名单，两边只能有一个说法。`,
        )
      }
    }
    if (row.group === 'tools' && !inTool) {
      problems.push(
        `${row.file}: 面板 ${row.id}（label「${row.label}」）被登记为 tools，但没命中 TOOL 白名单。\n` +
        `  → 在 ${SIDEBAR_CORE} 的 TOOL 里登记它的标签（中英文都要），或把它改回 heart；` +
        `否则它会渲染在工具区却被判成心核成员（${HINT} 第 4 节）。`,
      )
    }
  }
  assert.deepEqual(problems, [], `分组与源码白名单打架：\n${problems.join('\n')}`)
})

test('第 1 组 · LOCALIZED / ORDER_EXEMPT 自己也要有据可查', () => {
  const problems = []
  const ids = new Set(REGISTRY.map((row) => row.id))
  for (const [id, reason] of LOCALIZED) {
    if (!ids.has(id)) {
      problems.push(`LOCALIZED 的 ${id} 不在 REGISTRY 里 → 没有注册项，这一行只会掩盖问题，删掉它`)
    }
    if (typeof reason !== 'string' || reason.trim().length < 20) {
      problems.push(`LOCALIZED 的 ${id} 没有写清为什么跳过 label 对账 → 补一行理由（${HINT} 第 4 节）`)
    }
  }
  for (const exempt of ORDER_EXEMPT) {
    const range = RANGES[exempt.group]
    if (range === undefined) {
      problems.push(`ORDER_EXEMPT 的 ${exempt.id} 写了区间外的例外，却没说明 group（core 或 tools）`)
      continue
    }
    if (exempt.order >= range[0] && exempt.order <= range[1]) {
      problems.push(`ORDER_EXEMPT 的 ${exempt.id}（order ${exempt.order}）本来就在 ${exempt.group} 区间内 → 它不需要例外，从表里删掉`)
    }
    if (exempt.order < 30) {
      problems.push(`ORDER_EXEMPT 的 ${exempt.id}（order ${exempt.order}）没到 30 → ${HINT} 第 4 节的「≥30 必须进 TOOL」不适用，别用例外兜`)
    }
    if (!TOOL.test(exempt.label) && declaredGroup(REGISTRY.find((row) => row.id === exempt.id)?.file ?? '') !== 'tools') {
      problems.push(
        `ORDER_EXEMPT 的 ${exempt.id}（label「${exempt.label}」）没命中 TOOL 白名单，图标上也没有 data-vivy-group="tools"。\n` +
        `  → order ≥ 30 的面板必须能被认成工具（标签进 TOOL 或图标声明），否则它会渲染在工具区却按心核做收组（${HINT} 第 4 节）；` +
        `白名单或这条例外必须有一个是错的。`,
      )
    }
    if (typeof exempt.reason !== 'string' || exempt.reason.trim().length < 30 || !/第 4 节|docs\//.test(exempt.reason)) {
      problems.push(`ORDER_EXEMPT 的 ${exempt.id} 理由太薄 → 写清日期、为什么破例、依据哪份文档/哪一节`)
    }
    if (typeof exempt.outside !== 'string' || exempt.outside.trim() === '') {
      problems.push(`ORDER_EXEMPT 的 ${exempt.id} 没写源码在哪（npm 第三方 / 其他仓）→ 补 outside，否则扫描不到就等于无人核对`)
    }
    const row = REGISTRY.find((candidate) => candidate.id === exempt.id)
    if (row !== undefined && row.group !== exempt.group) {
      problems.push(`ORDER_EXEMPT 的 ${exempt.id} 说它是 ${exempt.group}，REGISTRY 说是 ${row.group} → 两边统一`)
    }
  }
  assert.deepEqual(problems, [], `例外表不自洽：\n${problems.join('\n')}`)
})

/* ========================================================= 第 2 组：骨架门禁 */

/* 冻结清单：门禁上线时已经存在的面板（注册了 `main` + `sidebar.panellist`），
   它们按老版式写成，豁免骨架检查——但**冻结不是垃圾桶**：路径必须还在、注册必须还在，
   否则豁免就会顺手把下一个新文件判成老文件。新面板请按 SKILL 第 1 节写骨架，别加到这里。 */
const LEGACY = [
  'plugins/dsh-daily/client.js',
  'plugins/dsh-see-now/client.js',
  'plugins/dsh-connectors/client.js',
  'plugins/dsh-evolution/src/client.js',
  'plugins/dsh-laputa/src/client.js',
  'plugins/dsh-mempalace/src/client.js',
  'plugins/memory/src/client.js',
  /* 汐频道 2026-12-12 按本规范重写（页头 / tablist / 卡片 / 1060px / token），
     已从豁免清单移除；它现在由第 2 组骨架门禁真正管着。 */
]

const registersMain = (source) => /name:\s*['"]main['"]/.test(source)
const registersSidebar = (source) => /name:\s*['"]sidebar\.panellist['"]/.test(source)

/* 骨架标记（SKILL 第 1 节的骨架图 + 第 2 节的 token 块）。只查"在不在"，不查像素。 */
const SKELETON = [
  {
    key: '页面头',
    section: '第 1 节骨架：header 里要有 kicker + h1 + sub',
    pattern: /(?:<h1[\s>]|['"`]h1['"`])/,
  },
  {
    key: '标签页 tablist',
    section: '第 1 节骨架：div role="tablist" + button role="tab"',
    pattern: /tablist/,
  },
  {
    key: '卡片类名 -card',
    section: '第 1 节骨架：section.<prefix>-card，padding 13/15/15、radius 12',
    pattern: /['"`][^'"`\n]*?-card\b/,
  },
  {
    key: '内容列 max-width:1060px',
    section: '第 1 节规格表：内容栈 max-width:1060px; margin:0 auto',
    pattern: /max-width\s*:\s*1060px/,
  },
  {
    key: 'token 使用 --dsw-alias-',
    section: '第 2 节 token 映射块（只读 --dsw-*，不重定义）',
    pattern: /--dsw-alias-/,
  },
]

/* 整块样式写成 JS 对象常量：`const S = {…}` 之后又 `style={S.card}` / `style: S.row`。
   这是 MSP 的第 1 条反例——皮肤盖不上、主题抓不到，评审也看不出层级。 */
const OBJECT_CONST = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*\{/g
const usedAsStyle = (source, name) => {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`style\\s*[=:]\\s*\\{?\\s*(?:\\.\\.\\.)?${escaped}\\s*(?:\\.|\\[|\\}|,)`).test(source)
}

test('第 2 组 · LEGACY 冻结清单里的文件都还在，且仍然注册 main + sidebar.panellist', () => {
  const problems = []
  for (const file of LEGACY) {
    if (!existsSync(at(file))) {
      problems.push(`${file}: LEGACY 里挂着，但文件已经不存在 → 从 LEGACY 删掉这一行，否则它会把同位置的新文件一直豁免掉`)
      continue
    }
    const source = read(file)
    if (!registersMain(source) || !registersSidebar(source)) {
      problems.push(
        `${file}: 在 LEGACY 里，但已经不再同时注册 main + sidebar.panellist（面板搬走了？）。\n` +
        `  → 文件还在做面板就补回注册；不再做面板就从 LEGACY 删掉这一行（${HINT} 第 5 节 checklist：两处注册缺一不可）。`,
      )
    }
  }
  assert.deepEqual(problems, [], `LEGACY 冻结清单陈旧：\n${problems.join('\n')}`)
})

test('第 2 组 · 新客户端面板必须有骨架标记（页面头 / tablist / 卡片 / 1060px / token）', () => {
  const problems = []
  for (const file of CLIENT_FILES) {
    if (LEGACY.includes(file)) continue
    if (file === 'scripts/lib/surfcore-panel.mjs') continue
    const source = read(file)
    if (!registersMain(source)) continue // 不是面板，只是侧栏/设置入口
    const missing = SKELETON.filter((marker) => !marker.pattern.test(source))
    if (missing.length === 0) continue
    problems.push(
      `${file}: 注册了 main，但缺 ${missing.map((marker) => `${marker.key}（${marker.section}）`).join('、')}。\n` +
      `  → 按 ${HINT} 第 1 节的骨架图和规格表把页面头 / 标签页 / 卡片 / 1060px 内容列 / --dsw-alias- token 补上；` +
      `这是新面板的准入门槛，不是可选装饰。\n` +
      `  → 若它确实是门禁上线前就存在的面板，才把它加进 LEGACY，并在旁边写清沿用原因。`,
    )
  }
  assert.deepEqual(problems, [], `新面板骨架不完整：\n${problems.join('\n')}`)
})

test('第 2 组 · 新客户端面板不得把整块样式写成 JS 对象常量', () => {
  const problems = []
  for (const file of CLIENT_FILES) {
    if (LEGACY.includes(file)) continue
    const source = read(file)
    if (!registersMain(source)) continue
    for (const match of source.matchAll(OBJECT_CONST)) {
      const name = match[1]
      if (!usedAsStyle(source, name)) continue
      problems.push(
        `${file}: 样式对象常量 ${name} 被直接塞进 style。\n` +
        `  → 按 ${HINT} 第 1 节把版式落到类名上（状态、间距、颜色都走 CSS 类 + --dsw-* token），` +
        `第 1 条硬规矩：皮肤要盖得上、主题要抓得到、评审要能看出层级。`,
      )
    }
  }
  assert.deepEqual(problems, [], `版式没有落在类名上：\n${problems.join('\n')}`)
})

/* ================================================= 第 3 组：失败信息可读 */

/* 门禁以后拦的是模型：一句「expected true to be false」救不了它，得说清改哪个文件、
   缺什么、按哪一节改。这里把失败文案当成被测对象——拿一条假注册喂给纯函数，
   断言文案里同时出现文件、id、补救动作和规范章节。 */
test('第 3 组 · 漏登记时的失败文案能直接照做（文件 + id + REGISTRY + 第 4/5 节）', () => {
  const fake = [{ file: 'plugins/some-new-panel/src/client.js', idToken: 'some-new', order: 21, label: '示例面板' }]
  const problems = coverageProblems(fake, [])
  assert.equal(problems.length, 1, '漏登记必须被报出来，而且只报这一条')
  const message = problems[0]
  assert.match(message, /plugins\/some-new-panel\/src\/client\.js/, '失败文案没说是哪个文件')
  assert.match(message, /some-new/, '失败文案没说是哪一条注册')
  assert.match(message, /REGISTRY/, '失败文案没说改哪里')
  assert.match(message, /第 4 节/, '失败文案没指向分组规范')
  assert.match(message, /第 5 节/, '失败文案没指向 order 区间/checklist')
  assert.match(message, new RegExp(HINT.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), '失败文案没给规范路径')
})

/* 扫描集自检：扫描集空了或被改窄，上面三组测试会"全绿"而毫无意义。 */
test('第 3 组 · 扫描集本身不能空（否则门禁变绿是假象）', () => {
  assert.ok(CLIENT_FILES.length >= 9, `只扫到 ${CLIENT_FILES.length} 个客户端文件，扫描集被改窄了：${CLIENT_FILES.join(', ')}`)
  assert.ok(SCAN_FILES.includes('scripts/lib/surfcore-panel.mjs'), 'SurfCore 生成器不在扫描集里，它的注册就没人管了')
  assert.ok(SOURCE_REGISTRATIONS.length >= REGISTRY.length,
    `源码里只解析到 ${SOURCE_REGISTRATIONS.length} 条注册，少于 REGISTRY 的 ${REGISTRY.length} 条 → 解析器可能已经跟注册写法脱节`)
  for (const file of SCAN_FILES) assert.ok(existsSync(at(file)), `${file}: 扫描集里的文件不存在`)
  assert.ok(existsSync(at(SKILL)), `${SKILL} 不在了：规范没有执行面，这条门禁失去依据`)
})
