# 手动精炼按钮复用死请求（failed/timed_out 被去重命中）

## 现象

2026-12-03 09:2x 主人报「最近一轮手动精炼运行失败。手动点击没反应；精炼会话里报：必需工具 dream_refine 未暴露」。

诊断（同日上午，证据见 `.artifacts/tmp-diag/dream-failed.jsonl` 与 evolution dream manifest）分三层：

1. **首跑失败**：09:20 `dream_3cf43863` 创建成功、工具面正确（dream_refine/laputa_init/skill），但当时默认模型 `opendesign/deepseek-v4.1-flash` 连续 6 次 TRANSPORT「Connection error.」（0 token），watcher 如实结算 failed。外部供应端因素。
2. **GUI 续跑丢工具**：09:24 主人在该会话切 qwen4-max 发「继续」→ 通用 resume 重建 agent。**preset 没有丢**（`session_projcache` 的 `agentPreset` 投影 = `dsh-autodream`，由 header 初始化，resume 正常挂载），丢的是只在 launcher `setup` 闭包里存在的两件运行时状态：`dream_refine` 的 agent 作用域注册、`tools.restrict({ allow: ['skill'] })`（scope effect，disposer 跟着旧 fiber 一起消失，不写日志、不可重放）。新 agent = preset 行 + `laputa_init`（`agent/created` 时逐 agent 安装）+ 宿主全部全局工具，共 23 件、没有任何隔离。模型按 diva-dream 技能如实报阻塞。**本轮不修**（方案 C：把隔离改成 preset 里的组合声明，待另行拍板）。
3. **按钮没反应**：同窗口证据未消费 → snapshotDigest+instructionsDigest 不变 → `request()` 去重只排除 `filtered`，把 failed 旧请求原样返回（`reused: true`），不新建；client.js 不看 reused/status，照样提示「已创建精炼会话：<旧id>」。**本轮修这一层（方案 A）**。

## 根因（本轮修复面）

`plugins/dsh-evolution/src/dream.mjs` `request()` 的去重谓词是排除式（`status !== 'filtered'`），把 `failed`、`timed_out` 这类死请求也当成「这份工作已存在」。去重的语义应当是「活着的或已完成的工作才值得复用」，死请求必须允许重建，否则每次重试点击都返回同一具尸体。

## 修复

排除式改白名单：只有 `launching / running / completed / completed_empty / completed_rejected / completed_no_execute` 可被复用；`failed / timed_out / filtered` 及任何未知状态一律新建。一处改动，无新配置、无 UI 改动。

- 备选（未选）：把 `!== 'filtered'` 改成 `!['filtered','failed','timed_out'].includes(...)`——更短，但未来新增死状态会再次悄悄落入复用面；白名单让「什么算活着」显式化，维护成本更低。
- 自动精炼不受影响：失败退避由 `dreamGate` 的 cooldown/backoff 挡在去重之前，行为不变。
- `completed_no_execute` 保留复用：plan 已冻结、候选可能已 staged，重建会重复 staging；它不是本轮症状。

## 未验证 / 遗留

- 真机按钮行为需重启后验证（当前 3082 进程仍加载旧代码）。
- 方案 B（client.js 对 reused+failed 显示真实状态）与方案 C（dream 会话可恢复性）未做，见 TODOLIST DV-EVO-007。
- 首跑连接错误属 flash 供应端，现默认模型已是 qwen4-max，重启后重试即可验证。
