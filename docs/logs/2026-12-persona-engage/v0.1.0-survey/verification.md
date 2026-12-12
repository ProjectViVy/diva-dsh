# 人格按会话激活 · 验证

只读轮：未改代码、配置、profile、依赖；未跑构建/测试；未重启宿主。运行态信息来自 `cordis_inspect_*` 探针与源码/运行态文件。

## 命令与输出（实际）

| # | 命令 / 操作 | 预期 | 实际 |
| --- | --- | --- | --- |
| 1 | `grep 寻找真心之旅`（仓内） | 找到品牌标识落点 | 12 处：`plugins/dsh-vivy-studio/theme.css:485,908`、`brand.js:36`、`verify-skin.mjs:179,728,868`、`fonts/brand-chars.txt:1`、`README.md:117` 等；**无 DOM 文本**，是 CSS `::after` |
| 2 | 读 `theme.css:430-500` | 确认标题由 CSS 画出 | `[class*="headline"] > [class*="titleGroup"] > span:not([class*="previewBadge"])::after { content:"寻找真心之旅" }` |
| 3 | 读 `EmptyHero.tsx:100-166` | 确认 hero DOM 与 `brand.mark` 位置 | `headline > [fishHitbox(brand.mark), titleGroup > (标题 span, previewBadge)]`；`brand.mark` 在标题**左** |
| 4 | 读 `ConversationContent.tsx:95-205` | 确认 hero 行顺序 | `composerStack = [HeroShell, heroWorkspaceRow(工作区+preset+options), input.dock, composer.bar]`；`hero.options` 仅在有 session 时渲染 |
| 5 | `cordis_inspect_query` client `Slots.listSubTree`（无 root） | 拿到全部插槽与占用 | 列出全部 `conversation.*`；`conversation.hero.options` 空、`session.header.actions` 空、`session.header.utilities` 1 个（`schedule-catalog`, order -5） |
| 6 | 同探针，`root: conversation.hero.options` | 看 ownerProps/standardProps | `standardProps` 含 `sessionId`、`useSession`、`useSessions`、`useSessionAccess`…；`occupants: []`；`replaceRisk: none` |
| 7 | 同探针，`root: conversation.session.header.utilities` | 同上 | 同样含 `sessionId`/`useSession`；唯一占用者 `schedule-catalog` |
| 8 | `cordis_inspect_query` host `Service.listService` | 找 preset / prompt / session 服务 | 命中 `agentPresets`、`systemPrompt`（`section/context/variable/assemble`）、`agents`、`sessionController`、`sessions`、`sessionProjections`、`webServer` 等 |
| 9 | 同探针，`service: agentPresets` | 确认「首轮前才能选」 | `select(agent, preset)`：*Select a preset before a session starts its first turn*；`recompose`：*Rebind a blank Agent; the caller owns the blank-session check*；`presetForSession(session)` |
| 10 | 读 `plugins/dsh-laputa/src/adapter.ts` | 注入是每 Agent + 每轮重算 | `:78-82` `agent.ctx.inject(['systemPrompt'])`；`:29-39` `text: () => cache.promptText()`；`:115-116` 监听 `agent/created` / `agent/disposed` |
| 11 | 读 `core/system-prompt/src/index.ts` 的 section 拼装 | 空文本是否丢弃 | `:343` `.filter(section => section.text.length > 0)` → 丢弃，无空壳 |
| 12 | 读 `top-level.ts` / `index.ts` / `cache.ts` | 谁拿到人格、开关在哪 | 只 top-level 且非 `dsh-superagent-worker`；`enabled` 默认 false；未初始化改注入引导段 |
| 13 | 读 `mempalace/src/index.mjs:60-132`、`memory/src/card-prompt.mjs:163-188` | 记忆与人格是否同一开关 | 否：两者都是宿主级 `inject(['systemPrompt'])` 的独立 provider |
| 14 | 读 `.artifacts/dsh-home/profiles/superagent-local/cordis.patch.yml:62-66` | 本机已启用 laputa | `- id: laputa / name: dsh-laputa / config.enabled: true / personaId: default` |
| 15 | 读 `session-list-blank.host.spec.ts:1-90` | 「已开始」的权威判据 | 头注释：blank = 没有 turn 跑过；命令/计划/标题类事件不清 blank，`turn/start` 清 |
| 16 | 读 `ui-workspace/src/client/navigation.ts:225-294` | 客户端是否已有 blank 与建/开会话 | `summary.blank` 用于复用空会话；`createNamed` → `sessions.create`；`openSession` |
| 17 | 读 `bundle/web-app/presets/standard.patch.yml` | 备选方案 A 的代价 | 137 行显式组合（persona / 指令 / 时间 / shell / fs / jobs / skills / 计划 / 压缩 / 委派 / ask/todo/web/present/office/插件管理） |
| 18 | 读 `web-app/cordis.patch.yml:617-620`、`composition-inventory.ts:43` | 默认 preset 与「没指名」的语义 | 注册表 `default: standard`；注释：「没有指名 preset 的会话组合的是这一个」 |
| 19 | 读 `superagent/src/app/sessions.ts:122-131` | preset 会不会被 superagent 抢回 | 只在 `sessionId === masterId` 或工单 ticket 会话时改回自己的 preset |
| 20 | 读 `plugins/dsh-laputa/tests/*.spec.ts`（19 个文件） | 改动要动哪些测试 | `adapter/http/index/config/cache` 四个 spec 是本次改动面 |

## 未跑（及原因）

- `npm test` / `cd plugins/dsh-laputa && npm test`：本轮零改动，跑测试没有可验证对象。
- 真机截图与真机验收：要重启宿主 + Ctrl+F5，且改动尚未实施。
- 一次全仓 `-Include *.yml` 递归 grep（找 preset 声明）120 秒超时，已取消并改为定向检索（`packages/bundle/**` + `grep` 工具），不影响结论。
