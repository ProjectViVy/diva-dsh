# 验证（lead 亲自跑，2026-12-04 09:0x）

## 命令与结果

| 命令 | 结果 |
| --- | --- |
| `node --check` 于 `dream.mjs` / `dream-prompt.mjs` / `index.mjs` / `http.mjs` / `client.js` / `internal.mjs` | 全部 0 |
| `cd plugins/dsh-evolution && node --test tests/*.test.mjs` | **35 pass / 0 fail**（新增 `dream.test.mjs` 32 例 + `compact-manifest` 3 例） |
| `node --test tests/evolution*.test.mjs`（根） | **116 pass / 0 fail**（`evolution-daydream-panel` 由 4 例扩到 9 例） |
| `cd plugins/dsh-laputa && npx tsc -p tsconfig.build.json` | 0 |
| `cd plugins/dsh-laputa && npx vitest run` | **279 pass / 7 skipped**，0 失败 |
| `node --test tests/*.test.mjs`（根全量） | 1849 tests / **1837 pass / 4 fail / 8 skipped** |
| `node --test --test-name-pattern "does not block unrelated memory writes" tests/memory-plugin.test.mjs` | 单条复跑 **通过**（136 ms） |

## 根全量那 4 条失败

| 测试 | 状态 |
| --- | --- |
| `dev-startup` ×2（首次 Vite 构建后才启动 / 关闭后落地的构建不启动） | 已知问题（LF 锚点 vs CRLF），与本次无关 |
| `ownership-boundaries`：memory names MemPalace only in the single component call | 已知问题（路径分隔符），与本次无关 |
| `memory-plugin`：Bilibili network refresh does not block unrelated memory writes | **不是本次改动引入**：该文件与 `plugins/memory` 工作树均无改动（`git status` 干净）；单条复跑通过；整文件跑时它排在 22 个 Bilibili 用例之后，200 ms 的竞态窗口在磁盘压力下会被吃掉。属于既有测试的时间敏感写法 |

## 新增用例覆盖的行为

**gate（4 例）**：disabled / cooldown / 2h 空冷却 / 失败退避（12h→24h，封顶一周）/ 三条门槛 / 早检不评判它没测量过的东西。

**材料（5 例）**：只收 `source.kind==='user'`；跳过注入块、助手回答、工具调用、fork 继承前缀、游标之前的；单条截断；三重上限与 `truncated` 计数；经 persistence 读取并跳过内部会话；信号分类。

**回复校验（6 例）**：四字段各一；`MISSION`/`REDLINE` 被拒；quote 不逐字 / 过短 / `rewrite` 无变化 / 缺 `dream` 全被拒；围栏与夹在散文里的 JSON 能恢复；只读标注与按会话渲染。

**一次梦（11 例）**：冷却内不扫描不调用；正常一次调用 → stage 一个字段 → 游标推进 → `runs` 落盘；空梦不产生候选且走短冷却；模型失败不推进游标；quote 编造被拒；人格不可用 / 无模型 → skipped；手动跳过冷却但仍需材料；同一内容两次得到同一 `requestId`；`status` 形状；`config` 白名单；账本默认值回填与原子写。

**静态不变量（1 例）**：`dream.mjs` + `dream-prompt.mjs` 里出现的 laputa 路由只有 `/baseline` 与 `/candidates/stage`，且不含 `publishCandidate` / `decideAndPublish` / `/candidate/decide`。

**客户端（5 例，VM 渲染）**：出了提案的梦（叙述、计数、`人格 · 字段`、「已进审批」）；空梦（「什么都没改」+ 短冷却文案）；失败的梦（原因 + 按钮可重试）；「现在做一次梦」POST `/dream/run` 并回报结果；提示词卡保存、缺占位符被拒并显示服务端原因。

**Laputa（+4 例）**：stage 转交并返回 candidateId；owner 错误码加 `PERSONA_` 前缀；`/candidate/decide` 返回 `LAPUTA_APPROVAL_PANEL_ONLY`；四字段可 stage 且 stage 后人格文件与 revision 不变；`MISSION`/`REDLINE` 被 `proposal_field_forbidden` 拒且候选池为空。

## 未验证（必须真机）

- 真实模型在这段提示词下的输出分布（会不会几乎总说「不改」，或反过来几乎总提案）；
- 真机一次完整链路：手动/自动触发 → 面板出现梦 → 候选进审批 → 人批 → 文件变更 + revision +1；
- `sessionPersistence` / `workspaceRegistry` 在真宿主的实际返回形状（单测用的是假件）；
- 「最近的梦」与提示词卡在真实浏览器里的观感；
- 15 分钟节拍在真宿主里确实起来（只有 `appReady` 就绪后才注册，验收时要看 `lastCheck.at`）。
