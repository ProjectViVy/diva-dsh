# 验证

2026-11-25 · 全部在本机工作树真跑，未重启 3082、未提交 git。

## 1. 开工基线（未改动任何文件时）

```
node --test tests/daily-briefing-worker.test.mjs tests/daily-job.test.mjs tests/daily-sources.test.mjs \
  tests/daily-today.test.mjs tests/daily-client.test.mjs tests/user-insight.test.mjs tests/user-insight-tool.test.mjs
```

**134 项 / 130 过 / 0 挂 / 4 跳过 / exit 0**（2.8s）。lead 同期全量基线：**1577 / 1567 过 / 0 挂 / 10 跳过 / exit 0**。

## 2. 本轮批次（交付锚点）

```
node --test tests/daily-briefing-worker.test.mjs tests/daily-preference.test.mjs tests/daily-job.test.mjs \
  tests/daily-sources.test.mjs tests/daily-today.test.mjs tests/daily-client.test.mjs \
  tests/user-insight.test.mjs tests/user-insight-tool.test.mjs
```

**149 项 / 145 过 / 0 挂 / 4 跳过 / exit 0**（4.2s）。相对基线 +15 项（偏好投影 9 + 简报 Worker 6），既有 134 项全绿、跳过数不变。

语法检查：`node --check` 四个改动文件（preference / briefing-worker / user-insight / index）全过。

## 3. 变异检查（去掉修复必红，恢复必绿）

脚本 `.artifacts/assist-epic/e2-mutation.ps1`：每次只改一处、跑 `daily-preference` + `daily-briefing-worker`、然后恢复原文。

| 变异 | 结果 | 变红的用例 |
| --- | --- | --- |
| M1 去掉 `dismissed` 过滤（被否定的观察重新参与选题） | exit 1，**15/18**，挂 3 | 被否定的观察不参与选题…；作业层：写盘产物…；被否定（dismiss）的观察… |
| M2 忽略显式纠正（`corrections` 恒空） | exit 1，**12/18**，挂 6 | 显式纠正压过显式兴趣与洞察…；exclude 是长期偏好…；冲突以最新显式表达为准…；显式纠正排在…；长期排除写进 excluded…；纯函数… |
| M3 Worker 不用投影、直接吃 `config.topics` | exit 1，**14/18**，挂 4 | 有洞察时按投影选题…；被否定的观察…；显式纠正压过…；作业层… |
| M4 推荐卡丢掉依据引用（`why` 只留模型词） | exit 1，**13/18**，挂 5 | 无洞察时依据是显式兴趣（既有用例）…；有洞察时…；显式纠正…；作业层…；洞察读不到时… |
| M5 洞察读取失败不再兜底（直接抛异常） | exit 1，**17/18**，挂 1 | 洞察读不到时不拖垮简报… |
| 全部恢复后 | **18/18，exit 0** | — |

## 4. 证据样例（隔离临时 `DSH_HOME` 真跑写盘产物）

脚本 `.artifacts/assist-epic/e2-sample.mjs`，夹具数据（不含主人真实观察）。原样输出：

```
== A 无洞察：按 config.topics（不回归） ==
run.ok=true  queries=["Rust 最新动态","界面 最新动态","发布 最新动态"]
digest=[{"title":"Result","summary":"新版本摘要","why":"与你在做的事相关 · 来自你关注的主题：Rust","url":"https://example.com/1","source":{"label":"example.com"},"basis":{"kind":"interest"}}]
warnings=[{"source":"Gmail","reason":"读取失败"},{"source":"Google Calendar","reason":"读取失败"}]

== B 无显式兴趣 + 一条有效洞察 + 一条被否定观察 ==
run.ok=true  queries=["维护一个 DSH 插件项目 最新动态"]
digest=[{"title":"Result","summary":"新版本摘要","why":"与你在做的事相关 · 依据对你的观察：维护一个 DSH 插件项目","url":"https://example.com/1","source":{"label":"example.com"},"basis":{"kind":"insight","id":"aaaa…","source":"gmail"}}]
warnings=[{"source":"Gmail","reason":"读取失败"},{"source":"Google Calendar","reason":"读取失败"}]

== C 显式纠正压过显式兴趣 ==
run.ok=true  queries=["数据平台 最新动态","Rust 最新动态","界面 最新动态"]
digest=[{"title":"Result","summary":"新版本摘要","why":"与你在做的事相关 · 依据你的纠正「我其实在做数据平台」","url":"https://example.com/1","source":{"label":"example.com"},"basis":{"kind":"correction","at":"2026-11-24T20:00:00.000Z","text":"我其实在做数据平台"}}]
```

读法：A 证明无洞察时与改动前一致（3 条主题、逐字同样的查询）；B 证明被否定的「招聘」观察既不在查询里、也不在产物里，而有效洞察自己就能选题；C 证明纠正排在兴趣前、依据可追。

## 5. 未验证 / 已知边界

- 真宿主 3082 未重启：面板里的「今日简报」观感、真实定时触发未验（按约定不重启、不端到端）。
- 真实 Google 授权、真实公开搜索未触发。
- 「显式纠正」的写入方不存在（无 UI / 无工具）；本轮只验证消费者侧协议，E7 用 `dismiss` + 兴趣主题编辑走真实路径。
- 全量 `npm test` 未跑；`memory-plugin.test.mjs:2408`（Bilibili 网络用例）是 lead 标记的 flaky，与本轮无关，未触碰。
