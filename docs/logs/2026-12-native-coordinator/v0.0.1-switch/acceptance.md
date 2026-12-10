# 验收（重启后由主人执行）

前置：`npm run stop && npm start`（重启由主人执行），刷新面板。

## A. 默认态没有回归

| # | 步骤 | 期望 |
| --- | --- | --- |
| A1 | 不改任何配置，重启 | 进化面板、白日梦窗口一切照旧；`harness_refine` 仍走 Dream |
| A2 | 观察日志 | 没有 `continual-harness` 自动 gate 的 `reviews.jsonl` 新增（`dream` 不注册 driver） |

## B. 体验原版策略（`coordinator: native`）

改 `plugins/dsh-continual-harness/cordis.patch.yml` 的 config 为：

```yaml
coordinator: native
defaultGlobal: false          # 只写本会话
protectedKinds: []            # 放开技能（默认 ['skill'] 会让体验看起来"没干活"）
requireGlobalApproval: true   # 写前先问
autoRefine:
  enabled: false              # 先只手动
```

重启后，**新开一个空白会话**做点真实小活，然后手动触发一次（在会话里说「精炼一下这次会话」或 `/refine`）。

| # | 观察点 | 期望 |
| --- | --- | --- |
| B1 | 能不能跑通 | 返回 `status/scope/refinement/applied/rejected/summary`，不报错 |
| B2 | 成本 | 记录耗时与该轮 token（重点看 `cacheReadTokens` 是否 > 0，验证 Route A 真的吃到缓存） |
| B3 | 产出 | edits 是否"类级"、`reason` 是否沾证据；`protectedKinds` 放开后是否出现 skill 编辑 |
| B4 | 注入生效 | 下一轮上下文里出现 `[harness digest]` 块；问它「你刚学到了什么」能答出来 |
| B5 | 审批 | `requireGlobalApproval: true` 时全局写前会询问，拒绝则不入库 |
| B6 | 数据落点 | 条目写进**会话本地** store（`defaultGlobal: false`），全局 store 不变 |

## C. 回退

把 `coordinator` 改回 `dream` 并重启即可；本次改动不删除任何 Dream 代码，回退零风险。

## 已知不在本次范围

- 技能编辑的证据引用尚未盖章（planner 目前只有 `reason`，`skill-owner` 要求 `evidenceRefs`）——若 B3 出现技能编辑失败并提示缺 evidence，属预期缺口，见 `docs/evolution-one-line.md` §3。
- 自动 gate 的行为完全未验证；B 阶段请保持 `autoRefine.enabled: false`。
