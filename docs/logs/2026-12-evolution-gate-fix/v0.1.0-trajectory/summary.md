# 技能进化 gate 的轨迹窗口修复：保留最近的轮次

> 2026-12-08。设计依据：[skill-evolution-gate-diagnosis.md](../../../research/skill-evolution-gate-diagnosis.md)
> 上游 PR：[jasen215/dsh-continual-harness#63](https://github.com/jasen215/dsh-continual-harness/pull/63)

## 一句话

自动 gate 一直在读会话的**开头**而不是最近的活，所以长会话每次都 `declined`——喂错了，
拒绝是对的。修的是「喂什么」，不是「判得严不严」。

## 根因（`git blame` 全部指向导入快照 `d270109`）

| # | 位置 | 缺陷 |
| --- | --- | --- |
| 1 | `store.ts` 逐字层 | 超长消息 `break` 而非截断继续 → 最新一轮是长助手正文（实测 19k–32k 字）时**逐字层 0 行** |
| 2 | `store.ts` 摘要层 | `slice(0, body)` 取头部，与包内自述的 "tail-biased truncation" 矛盾 |
| 3 | `store.ts` 成分 | 注入上下文（`runtime-context`/`time-context`/`agent-instructions`/`skill-catalog`）与「无正文无工具」的轮次都占预算 |
| 4 | `store.ts` checkpoint | compaction 后 checkpoint 是**唯一**历史记录，却按 300 字用户上限切；其样板开头正好 300 字，把 8.8k 摘要正文全切掉 |
| 5 | `driver.ts` | 带 `error` 的 `compaction/end` 也起 gate（58 次里 4 次失败） |

## 改动

| 文件 | 改动 |
| --- | --- |
| `src/store.ts` | 截断继续而非 break；摘要按**行**从尾部截断；跳过注入上下文与空轮次；checkpoint 单独 4,000 字上限并剥掉样板；统一 `trajectoryLine()` 渲染 |
| `src/driver.ts` | 失败的 compaction 不起 gate |
| `src/audit.ts` + `src/driver.ts`（**fork 专属，未进 PR**） | 技能候选成功暂存返回 `human-approval-required`/`pending`，新增 outcome `staged`，不再误记 `failed` |

**为什么 staged 那两处没进 PR**：上游没有 `SkillOwner`，也没有 `pending` 这个 approval 值——
`human-approval-required` 是 fork 加的能力。上游 `ExecutionPhase`/`approval` 联合类型里没有 `pending`，
带上去会直接编译不过（实测 `TS2367`）。

## 实测对比（真实会话日志回放 + 真实构建产物）

| 会话 | 修复前 | 修复后 |
| --- | --- | --- |
| `session-6e58a761`（21 轮） | 6,000 字，逐字层 **0 行**，注入噪声 39% | **11,997 字**，逐字层 **71 行**，无注入噪声 |
| `session-0a4a6004`（27 轮，compaction 触发） | **522 字**（一条助手 + checkpoint 样板） | **4,239 字**（含 8.8k 摘要正文的主体） |

修复后 gate 看到的最后三行就是「bridge.js 确实还在…我把它说清楚」——真正的工作，不再是 15:33 的开头。

## 上游验证

在 `jasen215/dsh-continual-harness@0432de6` 的真实历史上应用同一补丁：

- `vitest run` **672/672 通过**（上游原有 667 + 新增 5 例）
- `tsc -p tsconfig.json --noEmit` 干净；`oxlint src tests` 干净
- **反向对照**：只回退 `src/{store,driver}.ts` → `tests/store.spec.ts` **5 条红**

## fork 侧验证

- `vitest run` **682/682 通过**（原 680 + 新增 6 例：4 轨迹 + 1 checkpoint + 2 driver 新增中净增 2）
- **反向对照**：只回退三个源文件 → 两个 spec **7 条红**
- 根仓 `tests/{evolution,evolution-daydream-panel,harness-*}` **28/28**

## 为什么原有测试一直是绿的

`tests/store.spec.ts:736` 那条用例把**超长消息放最前、短消息放最近**——恰好是 `break` 永不触发的顺序。
它正确测了摘要层，却从未在真实顺序下测过逐字层。新用例补的正是真实顺序。

## 未验证

- 真机：补丁尚未部署到本机 profile（`lib/` 已重建，但宿主未重启），**没有**观察过修复后的真实 gate 是否 approve。
- 逐字层从 0 行恢复到 71 行后，单次 gate 输入会从 6,000 涨到上限 12,000，真实模型延迟未测。
- 上游是否接受此 PR 未知。
