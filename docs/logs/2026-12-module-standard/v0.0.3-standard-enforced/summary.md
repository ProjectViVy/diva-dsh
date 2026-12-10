# v0.0.3-standard-enforced：规范升级到「规范级」——判据、脚手架、门禁、AGENTS 规则

- 状态：done（代码、测试、取证完成；**侧栏判据需重启 3082 才在端内生效**，`index.js` 在启动时缓存脚本）
- 范围：`plugins/dsh-vivy-studio/sidebar-core.js`（子模块）、`scripts/new-panel.mjs`（新）、`tests/vivy-module-standard.test.mjs`（新）、`tests/new-panel.test.mjs`（新）、`tests/vivy-sidebar-core.test.mjs`、`AGENTS.md`、`skills/vivy-module-dev/SKILL.md`、`docs/research/vivy-module-ui-and-sidebar-standard.md`
- 拍板：主人 2026-12-03 02:3x「好，这些你都处理一下，加一下规范级」→ D2–D7 按推荐实施；D8（MSP 收编重写）另立条目待拍板

## 这一轮到底做了什么

### 1. 侧栏判据升级（D5，`sidebar-core.js`）

判据从「标签白名单」变成**四级优先级**，并保证「一个组的行永远连成一块」：

| 优先级 | 判据 | 解决什么 |
| --- | --- | --- |
| 1 | **图标声明** `data-vivy-group="core|tools"` | 插件自己说属于哪组，**与界面语言无关**；非法值当没写 |
| 2 | **结构**：行按钮带 `aria-haspopup="menu"` → `更多`；宽栏下整行没有取消固定按钮 → 固定面板行（`插件`） | 换语言后 `Más`/`Complementos` 也是常驻行；窄栏没有取消固定按钮，自动退回标签（不会把每行都当固定行） |
| 3 | **标签白名单**（`KEEP`/`TOOL`） | 兜底 `日常`/`自动化任务` 这类没有结构标记的行 |
| 4 | **位置边界**：从第一个工具成员起，其后所有成员都算工具 | 未来的未知面板即使 order 排在工具之后，也只会「归错组」，**不会再出现孤行、也不会被另一组的折叠带走** |

验证见 `verification.md` §2：fixture 里加了一个既不在白名单、order 又排在 MSP 之后的 `新面板`，
收 `VIVY工具` 时它跟着一起折叠（`evidence/sidebar-tools-collapsed.png`），不再独立一行。

### 2. 脚手架（D3，`scripts/new-panel.mjs`）

```
node scripts/new-panel.mjs <kebab-name> --title "中文名" [--id] [--order] [--group core|tools] [--dir]
```

生成六个文件（`package.json` / `cordis.patch.yml` / `index.js` / `src/client.js` / `README.md` / 冒烟测试），
`src/client.js` 直接带：页面头（kicker+h1 19px+sub）、`role=tablist` 两个标签页、两张卡片、三态、
12 变量 token 块、19–10.5 字号阶梯、31px 控件、1060px 内容列、760px 断点、`main` + `sidebar.panellist` 两处注册、
**图标上带 `data-vivy-group`**。order 越界直接拒绝（core 10–16、tools 17–29），并打印剩余接线步骤。

### 3. 门禁（D4/D7，`tests/vivy-module-standard.test.mjs`，10 例）

- **第 1 组**：扫 `plugins/*` 与 `scripts/lib/surfcore-panel.mjs` 的 `sidebar.panellist` 注册，与 REGISTRY 双向对账；
  order 区间、标签与 `KEEP`/`TOOL`（从 `sidebar-core.js` 源码抠出来真跑）、图标声明、例外表自洽。
  漏登记会直接报「哪个文件、id、怎么补、看规范第几节」。
- **第 2 组**：`LEGACY` 冻结现有 7 个面板；不在清单里的新面板必须有骨架标记，且不得把整块样式写成 JS 对象常量。
- **第 3 组**：失败文案自检 + 扫描集非空（防止门禁因为「什么都没扫到」而假绿）。

### 4. 规范级（AGENTS.md + 技能）

- `AGENTS.md` §1 新增一行「模块 UI / 左栏分组」落点表；§7 新增规则 **module-standard**（开工前先加载 `vivy-module-dev`，
  反例直接写 MSP 的 inline-style 写法；执行面指向门禁）。
- `skills/vivy-module-dev/SKILL.md`：§4 重写为四级判据 + 声明写法 + order 区间 + 「每加面板必做三件事」；
  §5 checklist 加脚手架与门禁；开头补「四条落地手段」。

## 设计取舍（多·快·好·省）

- **最简方案**：判据升级只动 `sidebar-core.js` 一个文件，不碰上游、不改第三方包；脚手架与门禁都是新增文件，不改现有插件。
- **备选**：给上游 `ui-slots`/`ui-sidebar` 打补丁，让行 DOM 暴露 `panel-id`（最干净的声明面），但升级即需重校补丁，
  且第三方 npm 包仍需兜底 → 记为后续项，不作为本轮止血手段。
- **否决**：皮肤注入全局骨架 CSS（皮肤与面板耦合）、新建 `dsh-ui-kit` 包（手写 ModuleLoader bundle、无 bundler）。
- 声明面走「图标属性」而不是「slot 元数据」：注册元数据会被上游静默丢弃（`StoredEntry` 字段白名单），属性是插件能自己控制的最近一层。

## 影响面

- 用户可见（重启后）：分组折叠不再产生孤行；窄栏/宽栏、语言、第三方新面板的错位都降级为「归错组」。
- 开发面：新面板必须走脚手架 + 登记 REGISTRY，否则门禁红；现有 7 个面板进 LEGACY 免检，不返工。
- 不改：DSH 本体、Superagent、SurfCore、`patches/`、任何 `cordis.patch.yml`。
- 重启要求：**是**（侧栏脚本在 `index.js` import 时读入内存）。技能与 AGENTS 规则不需要重启。

## 未验证

1. **端内真实像素**：3082 跑的是启动时缓存的旧脚本；本轮用真实 Chrome 跑**当前源码 + 真实 theme.css** 的 fixture 取证，
   没有在运行中的 3082 里看新行为（重启会终止本会话）。
2. **非中英界面**：宽栏靠结构判定已覆盖 `更多`/`插件`，但**窄栏 + 非中英标签**下 `插件` 仍会被折进心核（没有结构信号）；
   `日常`/`自动化任务` 仍依赖中英标签。已记入技能 §4 与本节。
3. **声明面在真实图标上的落点**：只有单测与 fixture，没有拿真实插件改成声明式验证；建议下一个新面板先用脚手架（自带声明）。
4. `npm test` 全量未跑（Windows 沙箱拒绝 `node --test` 的 spawn），只跑与本轮相关的 5 个测试文件。

## 回滚

```
git -C plugins/dsh-vivy-studio checkout -- sidebar-core.js
git checkout -- tests/vivy-sidebar-core.test.mjs AGENTS.md docs/research/vivy-module-ui-and-sidebar-standard.md
rm scripts/new-panel.mjs tests/new-panel.test.mjs tests/vivy-module-standard.test.mjs
npm run stop && npm start
```

技能删掉 `skills/vivy-module-dev/` 并从 `scripts/lib/skills.mjs` 的 `PROJECT_SKILLS` 移除、删除 `$DSH_HOME/skills/vivy-module-dev` 即回到没有规范的状态。
