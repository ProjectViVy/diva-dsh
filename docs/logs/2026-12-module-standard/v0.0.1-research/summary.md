# v0.0.1-research：VIVY 模块开发规范（UI SOP + 侧栏分组）调研

- 状态：done（只读调研，交付报告 + 决策清单；**未动任何代码/配置**）
- 范围：`docs/research/vivy-module-ui-and-sidebar-standard.md`、本目录四件套、`TODOLIST.md`
- 结论：能做，且不需要发明——三份参考面板已是同一套骨架的 8 次复制；侧栏判据需从「标签」升级为「位置边界 + 结构判定 + 图标声明」
- 待拍板：D1–D8（见报告 §5），其中 **D5（侧栏判据升级）** 与 **D8（MSP 是否收编重写）** 决定后续工作量

## 现象（主人 2026-12-03 02:0x）

「我们能否在仓库里面加一个开发规范，指导如何开发 vivy 的模块。我提出一个标准：1、要参考记忆卡片、记忆宫殿、人格等模块的排版来设计 UI，且最好形成一个标准化前端 SOP。例如说现在的 MSP 就是乱的。2、侧边栏怎么设计，怎么分组，全部要区分好，给一个示例，不能再由模型自己写。帮我洞察一下这些事情。」

## 查到了什么

1. **骨架已存在但没成文**：`memory` / `dsh-mempalace` / `dsh-laputa` 的容器、页面头（kicker+h1 19px+sub）、标签页、卡片、字号阶梯、760px 断点逐项一致，只差类名前缀；同一套 12 变量 token 映射块被 **8 个插件**复制（另有 `dsh-evolution` 复用容器与 h1）。→ SOP 是「把既成事实写下来」。
2. **MSP 为什么乱**：纯 inline style 对象（皮肤/门禁都抓不到）、无页面头、无标签页、不限宽、分区套卡片双层盒子、控件无统一规格、`focus/outline` 命中 0。→ 10 条偏差已逐条对到行号。
3. **侧栏分组的判据是三条独立信息**：标签白名单 + 插件 order + 注册顺序；脚本读不到 order，只能看行位置。今天 MSP（order 40、标签不在白名单）就是这三者打架。
4. **同一类 bug 还没修完**：`KEEP`/`TOOL` 只写 zh/en，而 shell 有 8 种界面语言、`dsh-context` 带 8 种标签翻译；非中英界面下「工具行被判心核」「`插件`/`更多` 被折进组」会原样复现（机制确定，未实测——语言是 Host 级设置）。
5. **现有门禁的缺口**：没有任何检查阻止「新面板没登记分组」或「新面板不按骨架写」；`verify-skin.mjs` 是唯一活体不变量但从不在 `npm test` 里；`tests/component-setup.test.mjs` 是「从 package.json 派生登记」的现成范式。
6. **共享前端的现实约束**：`plugins/_shared` 是 host 侧 Node 契约层；各插件 client 是手写 ModuleLoader bundle、无 bundler → 跨仓共享 React 组件不现实，**文档 + 复制 + 门禁**是唯一省事路径。

## 建议（详见报告 §3、§5）

- 规范一篇：`docs/design/vivy-module-standard.md`（UI 章 + 侧栏章），`AGENTS.md` 加一行链接；不改 §1 落点规则。
- UI：文档 SOP + 脚手架 `scripts/new-panel.mjs` + 文本门禁（豁免清单）；否决「皮肤注入骨架 CSS」与「新 ui-kit 包」。
- 侧栏：`C1 位置边界定组`（结构性故障→语义错组）+ `C2 结构判定常驻行`（语言无关）+ `C3 图标声明`（仓内声明面）+ 保留白名单表做语义说明 + 新增注册门禁。
- MSP：要么只保侧栏（记入已知偏差），要么收编为子模块并按 SOP 重写面板（1–2 天）。

## 影响面

- 只读：本轮没有代码/配置改动，因此端内行为零变化。
- 若拍板实施：`sidebar-core.js`（约 40 行）、新 `tests/vivy-sidebar-registry.test.mjs`、新 `scripts/new-panel.mjs`、新 `docs/design/vivy-module-standard.md`、`AGENTS.md` 一行、（可选）MSP 收编。

## 未验证

- 非中英界面下的分组故障（未切语言，避免动主人全局偏好）。
- `verify-skin.mjs` 全量活体（缺 Playwright chromium）。
- 三份参考面板的规格来自源码 + 真机截图，但没有逐像素量测（间距/字号以 CSS 源为准）。
- 子代理报告里「`Slots.listSubTree` 超时」一说已由本会话 01:2x 的实表覆盖，以报告 §2.3 为准。

## 备注

- 按 `AGENTS.md` §6 未提交。
- 截图在 `evidence/`（3082 真机，2026-12-03 02:0x）。
- 一次性取证脚本在 `.artifacts/sidebar-probe/`（cookie 桥 + fixture 生成器，不入库）。
