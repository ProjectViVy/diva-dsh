# 人格按会话激活（「和她一起」）· 汇总

- 版本：v0.1.1-engage-mode
- 日期：2026-12-12 (Asia/Shanghai)
- owner：lead ｜ 性质：实施（宿主 + 客户端 + 测试），**未重启宿主**
- 上游调研：`docs/research/persona-engage-mode.md`（v0.1.0-survey）；主人 04:3x「做。计划做。」→ 按推荐 D1–D8 拍板

## 做了什么

1. **宿主存储** `plugins/dsh-laputa/src/engagement.ts`（新）：`$DSH_HOME/laputa/.state/<personaId>/engagement.json`，`0600` + 原子替换（复用既有 `writeJsonAtomic`）。只记「开/关」的会话与首次启动冻结的 `cutover`；坏文件改名留档后重建，不抛不炸。
2. **闸门** `src/adapter.ts`：两段人格 section 照常安装，未激活时 `text()` 返回 `''`（DSH 丢弃空 section，`core/system-prompt/src/index.ts:343`）；`laputa_init` 只对已激活会话挂。新增 `PersonaInjection.refresh(agent)`：切换时先释放再安装，工具面跟着走。
3. **路由** `src/http.ts`：`GET/POST /dsh-laputa/api/engagement`。复用既有三道闸（本机 Host / 同源 / `connection.requestRejection`）；`locked` 由宿主判（日志里有 `turn/start`，即 DSH `blank` 的定义），已开始 → `409 SESSION_STARTED`；只服务活着的会话（`ctx.agents.get`），否则 `404`；落盘失败 → `500 PERSIST_FAILED`（不假装成功）。
4. **接线** `src/index.ts`：Config 新增 `engagement`（默认 true；`false` = 回到处处注入，等于一键回滚）；启动时建库、打一行 `engagement: per-session (cutover …)`；切换后经 `ctx.agents` 取 Agent 再 `refresh`。
5. **客户端** `src/client.js`：
   - hero 按钮：挂在 `[class*="headline"] > [class*="titleGroup"]` 里（标题右侧），会话 id 取 `closest('[data-conversation-session]')`；MutationObserver（300ms 去抖）+ `load` 兜底重挂；四态 `idle/on/locked/busy` + `data-engaged` 区分「开」与「能不能改」。
   - 顶部 chip：注册 `conversation.session.header.actions`（id `laputa-engaged`，order -10），文案常量 `她正在做`；点按钮后经 `dsh-laputa/engagement` 自定义事件即时同步，不靠轮询。
   - 不乐观更新：只有服务端返回成功才改 UI；失败显示 `error` 态并把原因放进 `title`。
6. **文档**：`plugins/dsh-laputa/README.md` 新增「Per-Session engagement」；`docs/architecture.md` §17 不变量 4 补一句注入范围；静态预览 `docs/design/persona-engage/preview.html` + 4 张截图。

## 关键取舍

- **没走 agent preset**：preset 是替换整套组合（要复制 137 行 `standard`），而这个需求只是「人格开/关」。开关留在 laputa，组合一点没动。
- **锚点用 DOM 而不是插槽**：标题文字本来就是皮肤用 `::after` 画的，右侧没有插槽；复用同一个选择器（皮肤已经不依赖它就画不出标题），不新增耦合面。
- **锁归宿主**：客户端只说「能不能点」，`409` 才是权威。首轮前才有写入窗口，所以前缀不会在一段对话中途变化，KV 缓存不受影响。
- **记忆不动**：mempalace 房间目录与 ActMem 记忆卡是另外两个宿主级 provider，一行未改。

## 验证（详见 `verification.md`）

- `node --check src/client.js` 干净；`tsc --noEmit` 干净；`tsc -p tsconfig.build.json` 产出 `lib/types/engagement.js`。
- 插件全量：**18 文件 / 333 passed / 7 skipped**；新增 `engagement.spec.ts` **20/20**；`adapter.spec` **31/31**（+5）；`http.spec` **47/47**（+11）；`config.spec` **12/12**（+1）。
- 反向验证：把闸门改成恒真、把锁改成恒假 → **4 条红**（adapter 3 条 + http 1 条）；恢复即绿（adapter+http **78/78**）。
- 静态预览 4 态（1440 亮 idle/engaged/locked、460 窄 engaged）：按钮落在标题右侧、chip 进头部、无控制台错误、无横向溢出。
- 根仓受影响面：`tests/laputa-panel.test.mjs` **17/17**、`tests/laputa-setup.test.mjs` + `tests/vivy-tone-client.test.mjs` **18 passed / 1 skipped**、`tests/vivy-module-standard.test.mjs` 全绿。`tests/ownership-boundaries.test.mjs` 有 1 条红，指向 `plugins/memory/src/index.mjs`——本轮未动该文件，`plugins/memory` 子模块另有会话在改，属预存红，不计入本轮。
- 提交面：`git -C plugins/dsh-laputa diff --stat` = **649 insertions / 26 deletions / 8 files**（工具把几个文件写成 CRLF，已按 HEAD 归一，无空白噪音）。

## 未验证（交付前必须由真机补）

- 真实页面里 `[class*="headline"] > [class*="titleGroup"]` 与 `[data-conversation-session]` 是否如源码所示同时存在（预览是按源码复刻的 DOM；真机未点过）。
- `conversation.session.header.actions` 在真槽位里能否拿到 `sessionId` 并渲染 chip。
- 真实空会话的 `ctx.agents.get(sessionId)` 是否命中（读码成立；未真机）。
- 首轮 prompt 里确实没有人格段（验收 A 用「请求提示词」节点核对）。
- 深色皮肤下的按钮/chip 对比度（预览只做了亮色）。

## 下一步

主人 `npm run restart`（外部终端）→ Ctrl+F5 → 按 `acceptance.md` A–F 验收；过了把 TODOLIST 的 DV-IDENT-001 改 `done`，并连同 v0.1.0 调研一起结算。
