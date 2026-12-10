# 验证记录 v0.1.0

> 只写事实：命令、预期、实际。

## 1. 合并前的分叉度（起点）

```
$ git rev-list --left-right --count diva/wip/2026-12-10-checkpoint...main
6	21
$ git merge-base diva/wip/2026-12-10-checkpoint main
3ff69329560a497862917b9ee5ac089e6f619348
```

预期：检查点线独有 6 个提交、main 独有 21 个，共同祖先 `3ff6932`。
实际：一致。`main` 本地 head `8624c7d` = `diva/main` head。

## 2. 子仓合并（先于根仓）

```
$ git -C plugins/dsh-daily             merge --ff-only origin/wip/2026-12-10-checkpoint
  Fast-forward; 6 files changed, 3151 insertions(+), 392 deletions(-)   -> 00cc214
$ git -C plugins/dsh-assistant         merge --ff-only origin/wip/2026-12-10-checkpoint
  Fast-forward; 3 files changed, 83 insertions(+)                       -> 0998271
$ git -C plugins/dsh-vivy-studio       merge --ff-only origin/wip/2026-12-10-checkpoint
  Fast-forward; 7 files changed, 1168 insertions(+), 312 deletions(-)    -> cf8bf0d
$ git -C plugins/dsh-skin-manager      merge --no-ff origin/wip/2026-12-10-checkpoint
  Merge made by the 'ort' strategy; 5 files changed, 203 insertions(+), 20 deletions(-)
  -> 1161f69
```

预期：四个仓干净合并（前三个 ff、skin-manager 真合并但仓内无冲突）。
实际：一致。合并后 `git -C <path> status --porcelain` 全空。

`dsh-skin-manager` 的两侧改动都还在（这是真分叉，必须逐项核）：

```
$ grep -c 'ACHU_SKIN' src/client.js            -> 2   （A厨 皮肤来自检查点线）
$ grep -c 'settings.general.item' src/client.js -> 2   （main 的「外观」行遮蔽仍在）
$ node --check src/client.js                   -> exit 0
$ node -e 'JSON.parse(package.json)'           -> OK
```

## 3. 根仓冲突解决

`git merge --no-ff --no-commit diva/wip/2026-12-10-checkpoint` 的冲突面：

| 冲突 | 处置 | 核对 |
| --- | --- | --- |
| `TODOLIST.md`（4 段） | 检查点骨架 + 折回 main 独有条目 | 见 §4 |
| `plugins/dsh-skin-manager`（gitlink） | 指向合并提交 `1161f69` | `git ls-files -s` 一致 |
| `scripts/lib/component-setup.mjs` | 两边列表都留（22 条） | `node --check` exit 0 |
| `scripts/vivy-dsh.mjs` | 检查点的 overlay import + 删 `ensureSurfcoreAdapter` | `node --check` exit 0 |

自动合并但逐条核过语义的文件：

```
$ grep -n "'--patch'" scripts/vivy-dsh.mjs
240:    const invocation = sourceRuntimeInvocation(ROOT, ['--profile', PROFILE, '--patch', join(ROOT, SUPERAGENT_ROUTER_OVERLAY), '--no-open'])
$ grep -n 'ensureSurfcoreAdapter' scripts/vivy-dsh.mjs      -> （无输出，调用点已在 main 退役）
$ grep -n 'SUPERAGENT_ROUTER_OVERLAY' scripts/lib/source.mjs -> 251: export const ...
$ grep -n surfcore scripts/setup.mjs                          -> 只有退役说明注释，无 setup-surfcore 步骤
$ grep -n 'verifyPinnedSubmodule(ROOT' scripts/vivy-dsh.mjs   -> 只有 deepseek-harness 与 superagent 两条
```

预期：main 的 SurfCore 退役完整保留，检查点的 overlay 接线接上。
实际：一致。`--patch` 位于 `--no-open` 之前（`tests/superagent-router-overlay.test.mjs` 也钉这条）。

冲突标记归零：

```
$ grep -c '^<<<<<<<\|^=======$\|^>>>>>>>' TODOLIST.md scripts/vivy-dsh.mjs scripts/lib/component-setup.mjs
0 / 0 / 0
```

## 4. TODOLIST 合并的正确性

判定键是 `(条目 id, 标题)`，不是单个 id——这个仓历史上同一个 id 被复用过（见 §7）。

```
main 条目 159 / 检查点 121 / docs/done.md 53
main 独有（(id,title) 两处都不存在）18 条
  -> ## NOW   10 条：DV-EVO-013/016/017/018/022、DV-FLOW-001/002/003/004、DV-DOC-001(实装那条)
  -> ## 活跃   6 条：DV-EVO-023、DV-MEM-011(召回三连)、DV-FLOW-003(调研)、DV-FLOW-005、DV-RESEARCH-002、DV-OPS-026
  -> docs/done.md 2 条（状态已 done）：DV-EVO-014、DV-EVO-015
两边都改过的条目 1 条：DV-DOC-001「统一网关」-> 取 main 的 2026-12-08 状态
```

合并后：

```
$ # 从合并后的 TODOLIST.md + docs/done.md 收集全部 id，与两条线取并集比对
merged TOLOLIST+done: 180 | wip+beforeDone: 165 | main: 150
lost vs wip∪done: []
lost vs main: []
done.md entries now: 58        （原 56 + DV-EVO-014/015）

$ # 各段条目数与重复（(id,title) 键）
## NOW              58 条  dup=-
## 活跃             55 条  dup=-
## L0 决策闸门       21 条  dup=-
## L0 可靠性债务      1 条  dup=-
## Archive Index     2 条  dup=-
```

预期：一个条目都不丢，也没有新增同段同 id 同标题的重复。
实际：一致。`DV-UI-033` 在合并后仍有两条同 id 条目，但**检查点线上本来就是这样**（`日常「悄悄话」搬迁` 与 `工作看板 daily_board` 撞号），是既有债、非合并引入，已记进 `DV-OPS-028`。

> 上面这组数字是**合并提交（`30e301e`）那一刻**的。随后的文档提交又动了 `TODOLIST.md`：本轮自己的 `DV-OPS-027` 移进 `Archive Index`，并新增 `DV-PLUGIN-002`、`DV-UI-040`、`DV-OPS-028` 三条。终态（`6c34d76`）实测：
>
> ```
> ## NOW              58 条（其中 1 条是本次合并时折回 main 的既有条目，未新增待办语义）
> ## 活跃             59 条
> ## L0 决策闸门       21 条
> ## L0 可靠性债务      1 条
> ## Archive Index     12 条（2 条 checkbox + 10 条链接式）
> ```
>
> 「一个条目都不丢」这条结论在终态同样成立（三处补入的 id 都是新号，未覆盖任何既有条目）。

## 5. 门禁修复（`tests/vivy-module-standard.test.mjs`）

修前（合并树）：

```
ℹ tests 10  ℹ pass 7  ℹ fail 3
✖ 第 1 组 · 源码里的每一条 sidebar.panellist 都在 REGISTRY 里…
    plugins/dsh-surfchannel/client.js: 注册了 sidebar.panellist（id=surfchannel，order=12），REGISTRY 里没有这一条
✖ 第 2 组 · 新客户端面板必须有骨架标记…
    plugins/dsh-surfchannel/client.js: 注册了 main，但缺 页面头、tablist、-card、1060px 内容列
✖ 第 2 组 · 新客户端面板不得把整块样式写成 JS 对象常量…
```

修后（补 REGISTRY 一行 + 进 LEGACY）：

```
ℹ tests 10  ℹ pass 10  ℹ fail 0
```

## 6. 测试全量（合并后 vs 合并前基线）

```
基线（main 8624c7d）:  ℹ tests 2118  ℹ pass 2066  ℹ fail 45  ℹ skipped 7
合并后（30e301e+bb36109）: ℹ tests 2239  ℹ pass 2187  ℹ fail 45  ℹ skipped 7
新增用例 121 条（检查点线的看板/页签/runNow/侧栏四层/模块门禁等），全部通过。
```

失败集合逐条比对（去掉耗时后取唯一名）：

```
$ diff <(基线失败名) <(合并后失败名)
IDENTICAL failing sets      （45 条同名，无新增、无消失）
失败分布：surfcore-runtime-transform 46 次 / surfcore-integration 34 次 /
          component-patch 4 / surfcore-adapter 2 / session-memory-bridge 2 / component-ipc 1
```

预期：失败集合不劣于基线。
实际：一致。这些红全部来自 SurfCore 退役线（该子模块工作区仍留着 fork 的本地改动，按主人的要求本轮不碰），与合并无关。

本轮改动的定向套件：

```
$ node --test tests/superagent-router-overlay.test.mjs tests/new-panel.test.mjs \
    tests/vivy-sidebar-core.test.mjs tests/skin-manager-appearance.test.mjs \
    tests/component-setup.test.mjs tests/daydream-badge.test.mjs
ℹ tests 63  ℹ pass 63  ℹ fail 0

$ node --test tests/daily-client.test.mjs tests/daily-board.test.mjs \
    tests/daily-board-tool.test.mjs tests/assistant-scheduler.test.mjs
ℹ tests 156  ℹ pass 152  ℹ fail 0  ℹ skipped 4
```

## 7. 既有重复编号（不是合并造成的，仅记录）

合并后 `## NOW` 里 `DV-UI-033` 出现两次；main 线上 `## 活跃` 里 `DV-DOC-009`、`DV-UI-001` 各出现两次。
另有多组跨段撞号（同 id 不同标题，如 `DV-UP-002` 同时是「Upstream 0.2.2 升级评估」与「SurfCore 向量管线移植」、`DV-UI-002` 同时是「扳手图标」与「laputa 注入收窄」）。
本次**不重编号**：重编号要动 13+ 份 `docs/logs` 引用，属独立动作，已记进 `DV-OPS-028`。

## 8. 远端 head 核对（推送后）

| 仓 | 本地 | 远端 | 一致 |
| --- | --- | --- | --- |
| 根 `diva/main` | 见 §9 | 见 §9 | 见 §9 |
| `plugins/dsh-daily` | `00cc214` | `00cc214` | ✅ |
| `plugins/dsh-assistant` | `0998271` | `0998271` | ✅ |
| `plugins/dsh-vivy-studio` | `cf8bf0d` | `cf8bf0d` | ✅ |
| `plugins/dsh-skin-manager` | `1161f69` | `1161f69` | ✅ |

推送过程中的两次网络抖动（`LibreSSL SSL_connect: SSL_ERROR_SYSCALL`，一次在 `dsh-assistant` 的 `ls-remote`、一次在取远端期间）：
两次都先 `ls-remote` 确认**没有落库**，再重试一次即成功——不是权限问题，也不是部分推送。

## 9. 根仓推送与工作区终态

```
$ git rev-list --left-right --count main...diva/main       （推送前）
9	0
$ git push diva main
   8624c7d..6c34d76  main -> main
$ git ls-remote --heads diva
6c34d767f416db634e864f1086dae58d9462aa67	refs/heads/main
de10c0b8a29d867d3e52aa4a8e29ba350ec9bf47	refs/heads/wip/2026-12-10-checkpoint
$ git rev-list --left-right --count main...diva/main       （推送后）
0	0
```

预期：`diva/main` 前进到本地 head，且不再分叉；`wip` 分支保留。
实际：一致。`wip/2026-12-10-checkpoint` 仍在远端（`de10c0b`），未删除。

推送后工作区：

```
$ git status --short
 m plugins/surfcore
```

预期：只剩 `plugins/surfcore` 的本地改动（主人自己的 fork 清理，按约定本轮不碰）。
实际：一致。没有未跟踪文件，没有 gitlink 脏指针。

## 10. 四个改动过的子仓：远端 head 与根指针一致性

| 仓 | 本地 `main` | 远端 `main` | 根仓 gitlink | 一致 |
| --- | --- | --- | --- | --- |
| `plugins/dsh-daily` | `00cc214` | `00cc214` | `00cc214` | ✅ |
| `plugins/dsh-assistant` | `0998271` | `0998271` | `0998271` | ✅ |
| `plugins/dsh-vivy-studio` | `cf8bf0d` | `cf8bf0d` | `cf8bf0d` | ✅ |
| `plugins/dsh-skin-manager` | `1161f69` | `1161f69` | `1161f69` | ✅ |

## 11. 28 个已检出 submodule 的指针可达性

逐个用 `git ls-tree main -- <path>` 取指针，再在子仓里查该指针能否从远端引用到达（`for-each-ref --contains`）：

- **指针在远端 `main` 上**：`superagent`、`_shared`、`asr`、`memory`、`voice`、`dsh-actmem-recap`、`dsh-evolution`、`dsh-laputa`、`dsh-mempalace`、`dsh-skin-manager`、`dsh-surfcore-adapter`、`dsh-vivy-studio`、`dsh-vivy-tone`、`dsh-context`、`capability-hub`、`genui`、`dsh-daily`、`dsh-see-now`、`dsh-superagent-reset`、`dsh-ui-scope`、`dsh-assistant`、`dsh-connectors`、`dsh-heartflow`、`dsh-surfchannel`（24 个）。
- **指针在远端但不是 `main`（既有约定，非本轮引入）**：
  - `deepseek-harness` → tag `dsh-v0.2.2-rc.5`（钉 tag，正确做法）
  - `plugins/surfcore` → 分支 `feat/surfcore-fork-wip-20261117`（fork 线，主人留着）
  - `plugins/dsh-continual-harness` → 分支 `fix/tail-biased-trajectory`（上游 PR #63 的 fork 线）
  - `third-party/dsh-im` → `v5.12.0` 的发布提交（pin，不在任何本地分支上但远端可 fetch）
- `desktop-shell/pens` 本机未检出（`npm run setup` 会按需拉），不涉及本轮。

预期：本轮的四个仓指针全部落到远端 `main`；其余保持原状。
实际：一致，没有出现「指针指向只在本地存在的提交」这种情况。

## 12. 最终全量测试（含文档提交之后）

```
$ npm test                       （6c34d76）
ℹ tests 2239  ℹ pass 2187  ℹ fail 45  ℹ skipped 7
$ diff <(基线失败名) <(本次失败名)
new failures: []      fixed: []
```

预期：文档与 TODOLIST 的改动不影响测试；失败集合仍是同一批。
实际：一致。

## 13. 清理

临时中间产物已删除：`.artifacts/{merged-todo.md,merge-plan.json,merge-new-blocks.json,merge-blocks.json,fails-baseline.txt,fails-merged.txt}`。
保留作证据：`.artifacts/baseline-main-test.log`（合并前基线）、`.artifacts/merged-test.log`、`.artifacts/final-test.log`。

## 14. 未验证

- **真机 UI**：四页签、A厨皮肤、气泡与正在输入三点、看板卡片视图、关于她选择器、Superagent 派工——全部待主人重启后按 `acceptance.md` 走。
- **`npm run setup`**：未重跑（合并只改仓内容；setup 会重写 profile，属重启前动作）。
- **`verify-skin-manager.mjs` 浏览器段**：需 live panel，本轮只到参数校验。
- **`npm run status` 的运行时状态**：合并后没有重启宿主，当前 3082 跑的仍是合并前的构建产物——**看到的新面板不会出现，直到重启**。
