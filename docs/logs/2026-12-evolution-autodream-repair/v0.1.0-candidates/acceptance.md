# 真机验收（需要主人执行）

本机已于 2026-12-02 执行以下部署命令。手动精炼和候选验收待执行。

```bash
npm run stop
node plugins/dsh-evolution/scripts/compact-manifest.mjs --home .artifacts/dsh-home --apply
node scripts/setup-continual-harness.mjs
npm run setup:components
npm start
```

随后在面板里跑一次**手动精炼**（材料最小、最容易跑通）：

1. 「进化 → AutoDream」；
2. 「手动精炼」填一个真实会话 ID，**不勾**「跨会话」；
3. 等会话跑完（预期 1–3 分钟）。

## 判定

| # | 看什么 | 通过标准 |
| --- | --- | --- |
| A1 | journal 大小 | `manifest.json` 从 ~35 MB 降到 KB 级；新请求结算后不再增长 2–4 MB |
| A2 | 计划提交次数 | 「精炼运行」里该 run 的 `steps` 明显低于 87；`plan` 被拒的次数不再以"属于别的会话"为主 |
| A3 | 产出 | run 的 `candidates` ≥ 1，且 `$DSH_HOME/harness/skill-owner/candidates/` 出现目录 |
| A4 | 观测行 | run 展开显示 `会话 1 · 读 N/264 条 · 覆盖 … · 候选 … · 步数 · tokens · 秒` |
| A5 | 审批 | 「进化 → 审批」能看到候选，批准并发布成功；发布后再看「条目」里技能可见 |
| A6 | 空跑语义 | 若确实没有可改，run 结算为 `completed_empty`，且 2 小时内不会因同一批材料再跑 |

## 失败时的定位顺序

1. 先看 `run.metrics`：`refsRead/refs` 低说明读不动；`steps` 高说明在反复试错；
2. 再看 `run.lastError`：`Empty plan must account for …` 是 R3 在生效，属预期拒绝；
3. 若 plan 仍被拒且文案含 `is not a ref id`，说明模型没按短别名写——检查 `$DSH_HOME/skills/diva-dream/SKILL.md` 是否已被 `setup:components` 更新。

## 已知风险

- 手动精炼不看冷却，但**同一时刻只允许一个请求**；自动检查在它跑着时记 `in_progress`，属正常。
- 面板新标签是纯文本映射，若某处出现未翻译的英文 phase 名，按 `DREAM_LABELS` 补一条即可。
