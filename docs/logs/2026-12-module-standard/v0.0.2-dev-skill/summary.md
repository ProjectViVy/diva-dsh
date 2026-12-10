# v0.0.2-dev-skill：把模块规范落成技能 `vivy-module-dev`

- 状态：done（技能已落地并装进 `$DSH_HOME`，会话目录已刷新出该技能；**未重启**）
- 范围：`skills/vivy-module-dev/SKILL.md`（新）、`scripts/lib/skills.mjs`（`PROJECT_SKILLS` 一行）、`tests/dream-skill-install.test.mjs`（+1 例门禁）、`docs/research/vivy-module-ui-and-sidebar-standard.md`（D1 拍板记录）
- 拍板：主人 2026-12-03「可以放在 skills 下面放个 dev 吗？」→ **D1 定为技能载体**，不放 `docs/design/`

## 为什么是技能而不是 docs

- 技能 `description` 进每个会话的能力目录，等于**触发词**：模型碰到「加面板 / 改面板 / 侧栏入口 / 评审面板」时会被要求先读；`docs/` 里的规范没人强制读。
- 技能可随 `PROJECT_SKILLS` 由 `npm run setup:components` 装进 `$DSH_HOME/skills/`，每个会话自动可见，不依赖主人记得提。
- 代价（已接受）：安装器只拷贝 `SKILL.md` 一个文件，所以规范先做**单文件自包含**版本；`docs/` 保留缘由与决策，不复制执行面数字（一份事实一个家）。

## 技能里写了什么

1. 四条硬规矩：版式落类名（禁 inline style 对象）、三态共用类名、不重定义 `--dsw-*`、主面板必须同时有左栏入口。
2. 面板骨架图 + 12 项规格表（容器 / 内容列 / 页面头 / 标签页 / 滚动体 / 卡片 / 控件 31px / 按钮 / 状态点 / 徽章 / 空态 / 760px 断点），数值全部来自 `memory` / `dsh-mempalace` / `dsh-laputa` 三份面板的实测源码。
3. 12 变量 token 映射块（可整段复制，前缀可换）。
4. 三态写法与文案口径。
5. **左栏分组**：三段结构（常驻行 / 心核 / 工具 / 末尾更多）、**order 区间**（心核 10–16、工具 17–29、≥30 必须进 `TOOL`）、注册写法示例、每加面板必做的两件事（登记白名单 + 同步 fixture）。
6. 新模块 checklist（9 项，含 `componentPackages()`、`scripts/setup-<name>.mjs`、测试桩、真机验收）。
7. MSP 的 10 条反例（「不要这样写」清单）。

**没写进技能的**（仍待拍板，属 DV-STD-001 的 D2–D8）：脚手架 `scripts/new-panel.mjs`、文本门禁与豁免清单、侧栏判据升级（位置边界 + 结构判定 + 图标声明）、MSP 收编重写。

## 顺带加的门禁

`tests/dream-skill-install.test.mjs` 新增一例：`PROJECT_SKILLS` 里每一项都必须在 `skills/<name>/SKILL.md` 存在、frontmatter `name` 与目录一致、有 `description`、带 `author: diva-dsh` 标记。
作用：防止「清单里有、盘上没有」这类只在 setup 中途才炸的问题；也是技能载体的一条最小契约检查（不含内容正确性）。

## 影响面

- 数据/代码面：新增一个技能目录；`PROJECT_SKILLS` 多一项；`npm run setup:components` 会多装一个技能。
- 端内：会话技能目录已刷新出 `vivy-module-dev`（本轮会话可见）；**无需重启 3082**，下次新会话也在。
- 不涉及 DSH 本体、Superagent、SurfCore、`patches/`、任何 `cordis.patch.yml`。

## 未验证

- 技能是否真的在「新增面板」类任务上被模型加载：目录可见已确认，触发行为要等真实任务。
- 安装器对 `references/` 的支持：本轮不需要；将来技能要带参考文件时必须扩 `installProjectSkill`（并补测试）。
- 规范数字与现有 8 个面板的一致性只做了抽查（三份参考面板），其余插件未逐个核对。
