# verification · v0.2.0

> 本轮为纯文档产出，无代码改动。以下逐条给「跑了什么命令 / 预期 / 实际」，可复现。
> 环境：macOS，`/Users/mastwet-macmini/Desktop/dsh-superagent-template`，2026-11-21 00:1x–01:2x。

## 1. 组织仓库目录

```bash
curl -s "https://api.github.com/orgs/CopilotKit/repos?per_page=100&sort=updated" -o ck1.json
curl -s "https://api.github.com/orgs/CopilotKit/repos?page=2&per_page=100&sort=updated" -o ck2.json
# 合并去重后按 star 排序
```

- 预期：拿到组织全部公开仓。
- 实际：**106 个仓库**（`page1` 100 + `page2` 6），字段 `stargazers_count` / `language` / `pushed_at` / `archived` / `description` 齐全。其中 `archived: true` 约 40 个（多为 `with-*` 框架对接示例），`fork: true` 3 个（`harness-sdk`、`agno`、`llama_index`）。
- 前台五名：CopilotKit 38841 / OpenBot 13043 / OpenDots 6686 / openfuse 6544 / OpenIntelligentUI 4259。

## 2. 速率限制（中途耗尽，已记录影响面）

```bash
curl -s "https://api.github.com/rate_limit" | python3 -c "import json,sys; print(json.load(sys.stdin)['rate'])"
```

- 预期：remaining > 0。
- 实际：`{'limit': 60, 'remaining': 0, 'reset': 1795194632, 'used': 60}`。
- 处置：**改为 `raw.githubusercontent.com` 直接拉原文**（该路径不受 REST 额度限制）。此后所有机制证据均来自 raw 原文；**没有再补任何 star / 时间数字**。

## 3. OpenBot 服务端「已从 main 移除」——亲自复核

```bash
curl -s -o /dev/null -w "main: %{http_code}\n" "https://raw.githubusercontent.com/CopilotKit/OpenBot/main/server/src/routines/sweep.ts"
curl -s -o /dev/null -w "v1.0.3: %{http_code}\n" "https://raw.githubusercontent.com/CopilotKit/OpenBot/v1.0.3/server/src/routines/sweep.ts"
```

- 预期：若拆分属实，`main` 应 404、`v1.0.3` 应 200。
- 实际：**`main: 404` / `v1.0.3: 200`**。结论成立，机制取证钉 `v1.0.3`。

## 4. pathfinder 许可证——亲自复核

```bash
curl -s "https://raw.githubusercontent.com/CopilotKit/pathfinder/main/LICENSE" | head -8
```

- 预期：不是 MIT。
- 实际：`Copyright 2024-2026 CopilotKit` + `Licensor: CopilotKit` + `Additional Use Grant:` —— **Elastic License 2.0 体例**，与 API `license.spdx_id` 一致。已写入报告「只借机制、不借代码」。

## 5. Graphiti 双时间字段——亲自复核

```bash
curl -s "https://raw.githubusercontent.com/getzep/graphiti/main/graphiti_core/edges.py" | sed -n '230,262p'
```

- 预期：四个时间字段各自语义不同。
- 实际：`expired_at`（transaction time，系统标记失效）/ `valid_at`（fact 何时为真）/ `invalid_at`（fact 何时不再为真，且注明「soft deadlines are not invalid_at」）/ `reference_time`（来源 episode 时间）——四条 description 逐字在，报告引用成立。

## 6. OpenBot 关键文档逐字核对

```bash
curl -s "https://raw.githubusercontent.com/CopilotKit/OpenBot/main/docs/routines.md" | sed -n '100,211p'
curl -s "https://raw.githubusercontent.com/CopilotKit/OpenBot/main/docs/approvals.md"
curl -s "https://raw.githubusercontent.com/CopilotKit/OpenBot/main/docs/how-openbot-works.md"
curl -s "https://raw.githubusercontent.com/CopilotKit/OpenBot/main/docs/architecture.md"
curl -s "https://raw.githubusercontent.com/CopilotKit/OpenBot/main/docs/automatic-learning.md"
curl -s "https://raw.githubusercontent.com/CopilotKit/OpenBot/main/docs/personal-edition.md"
```

- 实际核对到原文（报告 §1.3 的引用均可在此复现）：
  - 15 分钟下限与 20 条上限：「A routine may fire at most every 15 minutes…A person may have at most 20 routines switched on at once.」
  - 错过跳过：「Missed windows are skipped, not replayed」，且「drains that backlog by advancing the stamp forward without firing anything for it」。
  - 疲劳规则：「Ten consecutive failures switch the routine off…Turning it back on starts the count again」。
  - 以创建者身份运行：「A routine runs as the person who created it, not as the Bot and not as an administrator.」
  - 审批四层与「允许不外溢」：「An allow reaches a kind of action only when it was given on that kind's card.」
  - 识别不了清单：「They are recognized by what the action is called, never by what it carries.」
  - 个人版无记忆：「The personal edition has no memory at all」。
  - 启动硬门槛：「The server refuses to start unless it can verify one」（license token 或 Intelligence project key）。

## 7. channels-sdk 的「可零 Intelligence 自建」

```bash
# 通过 raw 读 channels/README.md 第 6-9 行
```

- 实际原文：「You can also build and operate your own channel runner on the lower-level SDK primitives, with no Intelligence dependency — a supported path where your team owns state, persistence, concurrency, locking, retries, and race-condition handling.」→ 报告「按可独立复用」列它成立。

## 8. 本仓侧行号

```bash
# 定时壳（AutoDream 范式）
sed -n '500,525p' plugins/dsh-evolution/src/dream.mjs
# 触发与递归 grep
grep -n "setInterval\|appReady" plugins/dsh-evolution/src/dream.mjs
```

- 实际：`startDreamSchedule` 在 500–521 行区间，`ctx.effect?.(() => { const timer = setInterval(tick, DREAM_CHECK_INTERVAL_MS); ... })` 位于 517 行，`appReady.onReady(launch)` 位于 520–522。报告 §3 引用成立。
- `grep -n "setInterval\|appReady\|schedule" plugins/dsh-daily/index.js` → **无输出**，即 `dsh-daily` 自己没有任何定时器/就绪钩子，与「Today 的内容产生方还没接」一致。

## 9. `.workspace/` 与 `reference/` 的忽略状态

```bash
git check-ignore -v reference reference/ .workspace .workspace/
git ls-files reference .workspace
git log --all --oneline -- reference .workspace
```

- 实际：前两条命令分别命中 `.gitignore:4:reference/` 与 `.gitignore:5:.workspace/`；`ls-files` 与 `log` **均为空** → 两个目录从未被跟踪、历史上也从未进库；`.workspace/` 在本机**不存在**。

## 跑不了的验证（写明原因）

| 想验证 | 为什么没做 |
| --- | --- |
| 任何一方的运行期行为 | 全部需要 Docker / 闭源 Intelligence key / 大依赖安装，与「只读预研」的性质冲突，且用户未授权安装 |
| OpenBot `main` 服务端实现 | 已从仓库移除，只能读 `v1.0.3`；无法确认之后的策略变化 |
| 微信四形态、channels-sdk 一次性 action id、LangGraph interrupt 幂等 | 需要真实渠道与审批链路，属实施阶段验收 |
| 感知层任何实测 | 本机零采集器，且屏幕采集涉及隐私与平台权限，未立项 |
| 本仓 `plugins/` 行号的稳定性 | 工作树有 15 个 plugin 指针未提交改动，行号可能已漂移 |
