# 进化链路从未跑通：stale build、Dream 污染临时记忆卡，以及一个自己污染生产数据的测试

- 状态：已交付（代码与测试；**需要重启 3082 才载入**）
- 范围：`plugins/dsh-continual-harness/`（lib 重建 + `tests/plugin.spec.ts`）、`plugins/dsh-laputa/`（lib 重建 + 两个测试的假 webServer）、`plugins/dsh-actmem-recap/src/{temp,index}.mjs`、`scripts/lib/source.mjs`、`scripts/setup-{continual-harness,laputa}.mjs`、`tests/{source-runtime,actmem-recap}.test.mjs`
- 验证：根仓 1770 项 **1763 过 0 失败 7 跳过**；continual-harness 690/690；laputa 287/287 且 0 unhandled error；evolution 33/33；actmem-recap 37/37。修复前后对比：continual-harness 曾 685/689（4 红）、laputa 曾带 7 个 unhandled rejection。
- 未验证：3082 重启后的真机 Dream 跑通一次端到端（本轮只做到「候选能被接收」的层内验证，见下）；人格候选在真面板上的审批流。
- 下一步：主人重启后观察下一次 AutoDream；`DV-TEST-013` 可关闭为「误判，真因是测试环境泄漏」。
- 回滚：`git revert` 根仓 `940ef5e` 与三个子仓对应提交；`lib/` 备份在 `/tmp/{ch,laputa}-lib-backup-*`（临时目录，重启机器即失，需要时用 `npm run setup --force` 重建）。

## 改了什么

### 1. 进化链路：编译产物比源码旧 11 天（**这是「完全没生效过」的真因**）

`scripts/setup-continual-harness.mjs` 与 `scripts/setup-laputa.mjs` 的原逻辑是「`lib/types/index.js` 存在就跳过构建」。于是：

| 时间 | 事件 |
| --- | --- |
| 11-17 09:16 | `f3bf638` 把候选契约从 `ticketId` 改名成 `requestId`（源码） |
| 11-18 02:27 | `lib/` 最后一次构建 —— **改名之后**，但下游还有别的改动 |
| 11-18 07:58 | `src/skill-owner.ts` 继续被改 |
| 11-29 09:52 | `f75fba7` 再改一次 |

实测 `src/` 与 `lib/` 有 **99 个产物不一致**（44 个 JS 中 11 个实质不同）。旧 `lib` 的 `stageCandidate` 仍在要求 `ticketId`：

```js
// lib/types/skill-owner.js（旧）
if (!input.subjectId || !input.ticketId || ...) fail('Candidate requires subject, ticket, idempotency and original evidence references')
```

而 `dream.mjs:439` 送的是 `requestId`。于是每一次 Dream 走到 staging 都必然失败，run 记成 `blocked`。Dream 会话日志 `dream-f45a3946` 的 `seq=67` 就是这条错误。

同一处漂移在 `dsh-laputa` 也存在（`candidates.js` 里 `ticketId` 4 处），**人格 staging 会以同样方式被拒**——所以「人格演化」和「技能进化」是同一个 bug，不是一个乐观一个悲观。

修法分两层：
- 立即：两个插件的 `lib/` 从当前 `src/` 重建。
- 根治：`buildOutputIsStale()` 比较 `src/` 最新 mtime 与构建产物，两个 setup 脚本改为「源码更新就重建」。编辑器临时文件（`~`、`.#`）不计入，否则会永远重建。

### 2. Dream 的提示词被当成「主人刚说的话」投给所有会话

`actmem-recap` 的临时记忆卡判据是「非 subagent 会话」。但 **Dream 是根会话**（`header.origin` 不是 `subagent`），所以它挡不住。于是 AutoDream 的第一条 user 消息——

> Use the diva-dream skill. Refine source evidence request dream_…

——被渲染成「主人：Use the diva-dream skill…」投递给每个新装配的会话。两个后果：污染无关上下文；挤掉全文档里真实的一轮对话。

修法：以会话 id 前缀为判据（`dream-` / `worker-` / `orchestrator-`），写侧与读侧都挡——读侧必须挡，因为**修复前写进去的行已经在盘上**。追加时顺带清掉这些历史行，免得它们躺在账本里看着像还在生效。

### 3. `DV-TEST-013` 是误判：那个测试会连上生产 Evolution

上一轮把它记成「`coordinator.ts` 该报缺控制面却报 skipped」的产品语义问题。不是。

`apply()` 通过 `process.env.DSH_HOME` 判断 Evolution 通道是否存在。在面板自己的 shell 里跑测试时，这个变量指向真实 home，`callComponent` 找到正在运行的 Evolution 的 `runtime.json`，于是「没有控制面」的用例**真的提交了一条 Dream 请求并启动了一个 Dream Session**。

这是本轮自己撞出来的：我用 `DSH_HOME=<live>` 跑那 4 个用例，生产 journal 里多出 `dream_3178cd6f-…`（`sessionId: manual-gate`）与 `sessions/…/dream-784d534e-…`。**副作用已清理**（见 verification.md）。

修法：用例在断言期间删除 `DSH_HOME`；另加一条覆盖另一半——`DSH_HOME` 存在但没有进程在监听时，必须 fail-closed、点名原因、且什么都不创建。

### 4. 附带：laputa 两个测试里的假 `webServer` 缺 `port`

`registerComponentInternal` 会读 `ctx.webServer.port`，假对象没有，于是每个用例都抛一个 unhandled rejection；而 287 条断言照样全过——这种噪音恰好会盖住真正的 staging 失败。补上端口后 0 error。

## 影响面

- **需要重启 3082**：`lib/` 与插件源码都是启动时载入。
- 用户可见：技能候选与人格候选会真正出现在面板待批区（此前永远为空）；新会话不再看到「主人：Use the diva-dream skill…」这类做梦内容。
- 数据：清掉了 3 条 Dream 污染行与 1 条 stray 请求（明细见 verification.md），其余生产数据未动。
- 依赖方：无新增依赖；`buildOutputIsStale` 只在 setup 脚本里用。

## 未验证

- **端到端真机**：我没有让一次真实 Dream 从 launch 跑到 panel 出现候选。理由是不想在自己正在用的会话里再触发一次生产精炼（上一轮那条 stray 就是教训）。层内验证做到了：用 `dream.mjs:439` 逐字节相同的 payload 喂 `stageCandidate`，接受、绑定 requestId、幂等重投均通过 —— 见 verification.md §3。
- 人格候选的真审批流（需要人在面板上点）。
- 重启后 `lib` 是否真被载入（代码路径已确认 `package.json` main 指向 `lib/types/index.js`，但没有重启就无法观测）。
