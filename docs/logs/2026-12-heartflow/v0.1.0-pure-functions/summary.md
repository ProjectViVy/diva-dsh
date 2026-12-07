# v0.1.0 阶段 A：四个纯函数 + 新仓挂载

- 状态：**代码完成，测试全绿，宿主未改动**
- 范围：新建 `vivy-dsh/dsh-heartflow` 公开仓 → `plugins/dsh-heartflow` submodule；根仓 4 个测试文件；`docs/heartflow/design.md` 与 `README.md` 的数字更正；`AGENTS.md` §0 的 submodule 计数更正；`TODOLIST.md` DV-FLOW-001
- 验证：`node --test tests/heartflow-*.test.mjs` **69/69**；`npm test` **1888 用例 / 1881 通过 / 0 失败 / 7 跳过**
- 回滚：`git rm --cached plugins/dsh-heartflow && rm -rf plugins/dsh-heartflow`，删 `.gitmodules` 里那一节，删 4 个测试文件；远端仓单独删

## 做了什么

按 `design.md` §7 与复审 §13 阶段 A 的退出条件（「空池、过期、坏记录、预算、`who`/`atMe`、未知键均可控；不新增依赖」）：

| 文件 | 行数 | 职责 |
| --- | --- | --- |
| `plugins/dsh-heartflow/src/world/entry.mjs` | 152 | 一条事实 → 一条合法条目；`kind` / `result` / `at` / `who` / `atMe` 的校验与归一 |
| `plugins/dsh-heartflow/src/world/ledger.mjs` | 137 | `acts.jsonl` 尾部读 + 按 `id` 去重追加（§3.3 的实现） |
| `plugins/dsh-heartflow/src/world/pool.mjs` | 335 | 世界池追加 / TTL / 渲染 / 清理 |
| `plugins/dsh-heartflow/src/flow/decide.mjs` | 127 | `parseDecisionReply`（题面组装留到接线批次） |

测试：4 个文件，69 个用例（entry 15 / ledger 13 / pool 25 / decide 16）。

## 最简方案与备选（多·快·好·省）

**最简方案（采用）**：新建独立仓 + 四个纯模块 + 根仓测试，**不写 `index.js`、不写 `cordis.patch.yml`、
不带 `dsh` 字段**。本批结束时宿主行为与改动前逐字节相同。

**备选**：连 `index.js` + 时钟 + 闸门一起写进第一批。

**不取备选的依据**：那样一次改动同时引入「无消费者抽象」和「可运行副作用」，出问题时无法二分——
到底是契约错了还是接线错了？而且复审 §13 的阶段 A 明确把「纯逻辑离线验证」单独列为一个阶段。

**「挂着但不注册」为什么是零风险态**（这条据实核过，不是想当然）：
`tests/component-setup.test.mjs:13-21` 遍历 `plugins/*` 时，只对 `package.json` 里**有 `dsh.bundle`**
的目录断言「必须被 `componentPackages()` 注册」。新插件没有 `dsh` 字段，所以该断言自动跳过它；
`scripts/lib/component-setup.mjs:176` 的 `componentPackages()` 也确实不含它。实测跑过这两个测试文件，
10/10 通过。

## 三处刻意的设计取舍

### 1. `ttlMs` 与 `staleAfterMs` 是两件事，不能合并

第一版我把 `staleAfterMs` 当成了「过期就该淘汰」的窗口，测试直接把这个问题打出来了：
`documented` 里的意思是「渲染时标 stale **并写进题面**」，不是「删掉」。

**为什么必须分开**：删掉三分钟前的画面不是诚实，是失忆。她应该看到
「三分钟前有杯咖啡，现在可能凉了」，而不是什么都没看到。所以：

- `ttlMs` 决定「还留不留在池子里」（存储成本，硬边界）；
- `staleAfterMs` 决定「渲染时要不要标它已经过期」（诚实性）。

只有声明了 `staleAfterMs` 的条目才会 stale——没声明就是「这个源不区分新旧」（群消息没有时效，
摄像头帧有）。这一条现在是 `pool.mjs` 里两个独立导出（`isExpired` / `isStale`）+ 两个测试。

### 2. 数组不剥壳

模型可能返回 `[{"choice":"idle"}]`。第一版解析器把数组当成「透明包装」剥掉，测试没拦住，
是我写完用例后自己发现的。

**结论**：判 `bad-shape`，不剥。理由是剥一层就有第二次，而且「协议允许数组」这件事没有任何地方
写着——那是我临时发明的格式。宁可让它按格式重来。

### 3. `who` 的文字字段接受数字

QQ 群号在协议里常是数字。第一版只收字符串，测试里 `room: 88123456` 被静默丢掉——
丢掉的正是「哪个群」这个最关键的信息。

现在 `normalizeWho` 对数字走 `String()`，其余仍要求是字符串或数字、其余键一律丢弃。
布尔字段（`isOwner` / `isSelf`）严格 `=== true`，字符串 `"true"` 不算——协议事实不能靠猜。

## 为什么 `senses/schema.js` 推迟

`design.md` v0.2 原计划搬 `src/world/contract.mjs ← senses/schema.js`（47 行）。本批**没搬**，
并把设计文档改成「等摄像头适配器真正接入时再按需取」。

依据：那 47 行里约 40 行是媒体与帧请求校验（`senseInput` 的 `mediaIds` / `frames` / 视频来源，
`validJob` 的任务状态机，`matchesSenseSelection` 的模型选择比对），只有 `senseKey` 一类形状校验
与我们有交集，而心流当前**没有任何消费者**调用它。提前搬一个没人调用的校验层，等于给自己加一个
将来要改的东西。

## 顺带更正的三处旧数字

写 `PROVENANCE.md` 时逐条重算，发现仓库里三处记录是估计值或错的：

| 位置 | 旧说法 | 实测 |
| --- | --- | --- |
| `design.md` §8.1 | `kernel/purpose/index.js` **305 行** | **221 行**（`git show e0c591e:... \| wc -l`） |
| `design.md` §7 | 吸收**约 800 行** | 六个文件合计 **725 行** |
| `README.md`/`TODOLIST.md` | 上游 LICENSE 与 `plugins/memory/LICENSE` **正文逐字相同** | **正文一致但行尾不同**：上游 CRLF 13,085 字节，本地 LF 12,934 字节；`tr -d '\r'` 后 151 行完全相同 |

第三条是有实质影响的：如果将来真要以「逐字节相同」为由复用，那个说法会被打回来。现在
`plugins/dsh-heartflow/PROVENANCE.md` §2.2 是这条事实的权威记录，附了复核命令。

`AGENTS.md` §0 的两处计数也一并更正：26 → **27** 个 submodule，20 → **21** 个自有仓
（脚本核过：3 上游 + 21 自有 + 2 第三方 + 1 桌面外壳 = 27）。同时删掉了
`third-party/dsh-oil-ui` 仍算 submodule 的旧说法——`git ls-files third-party/` 只有
`dsh-context` 与 `genui` 两个 gitlink，`dsh-oil-ui` 只是被 gitignore 的本地检出。

## 未验证（不得当作已验证）

1. **真实模型的 JSON 合法率完全未知。** 本批只证明了「解析器对已知坏输入的行为」——
   模型能不能稳定产出合法 JSON，一次都没测过。这是阶段 B 的事，且它决定接线是否可行。
2. **`capability-hub` 的 `decision` 插槽仍是声明态**：无 adapter、无 `/decision` 路由、无调用方。
   首版实际走降级路径（当前默认模型）。
3. **独立 session 的真机可见性**未验（本批没有会话相关代码）。
4. **架构不变量 5 的文字冲突未裁决**（见下节）。
5. `pool.prune` 的 `maxEntries` 分支只在临时目录里测过，生产目录规模未观察。

## 记录在案但不处理的设计债

`docs/architecture.md` §17 不变量 5：

> 每个自主行为都有 Superagent Ticket 和可追踪的准入依据。

心流的契约是「模型直接选择，不经 Ticket」（D1）。文字上明确冲突。

**本批不裁决**，因为这是产品契约层面的决定，不是代码问题。接线批次（阶段 C）必须先请主人定：

- 改架构文档措辞（承认存在不经 Ticket 的自主行为），或
- 心流改成产 Trigger 走 Superagent Policy 准入。

已写进 `TODOLIST.md` DV-FLOW-001 的「设计债」一行。
