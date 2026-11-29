# acceptance · v0.3.0

> 本轮有代码改动。分两部分：**现在可验的**（不需要重启）与**重启后可验的**。
> 判据都是「看哪里、看到什么」，不复述 summary。

## A. 现在就能验（不用构建、不用重启）

| # | 验收项 | 判据 | 状态 |
| --- | --- | --- | --- |
| A1 | 补丁链完整 | `patches/superagent-patches.json` 有 15 项，末项是 `superagent-schedule-failure.patch`；15 个补丁按序全部 `git apply` 成功 | ✅ 已验 |
| A2 | 上游未被污染 | `git -C superagent status --porcelain` 为空 | ✅ 已验 |
| A3 | 根全量测试 | `npm test` → 1659 项 / 1650 过 / 0 失败 | ✅ 已验 |
| A4 | 失败不连坐有回归测试守 | `tests/passes.spec.ts` 里 `still runs the due evaluations when a Schedule rule throws` 通过 | ✅ 已验 |
| A5 | 失败可追有测试守 | `tests/schedule.spec.ts` 里 `records a failing rule... after three consecutive failures` 通过 | ✅ 已验 |
| A6 | AutoDream 失败落盘有测试守 | `tests/dream.test.mjs` 里 `a scheduled check that throws is journaled...` 通过 | ✅ 已验 |
| A7 | `client.js` 语法正确 | `node --check plugins/dsh-evolution/src/client.js` 无输出 | ✅ 已验 |

## B. 重启后才可验（需要你执行 `npm run build:bundle && npm run restart`）

| # | 验收项 | 怎么点、看什么 | 状态 |
| --- | --- | --- | --- |
| B1 | 补丁进了构建产物 | `grep -c "schedule-failures" superagent/lib/index.js` ≥ 1（构建前是 0） | ⏳ 待验 |
| B2 | AutoDream 失败行出现 | 让一次检查失败（断网 / 模型端点不可用）→ 等一次 tick 或点「创建手动精炼」→ 「进化 → AutoDream → 启动检查」卡应多出一行红字「自动检查已连续失败 N 次（最近一次 …）：<原因>」 | ⏳ 待验 |
| B3 | 连续 3 次后多一句提示 | 同上，失败达 3 次后红字下应多一行灰字「连续失败 3 次以上：检查模型、会话挂载和技能库是否正常…」 | ⏳ 待验 |
| B4 | 修好后自动消失 | 恢复正常后等一次成功检查 → 那两行应消失，卡片回到原来的 4 行时间戳 | ⏳ 待验 |
| B5 | 健康时不占空间 | 一切正常时，「启动检查」卡外观与本轮之前**完全一致**（没有空白、没有空行） | ⏳ 待验 |
| B6 | 深色皮肤 / 窄窗 | 切到深色皮肤、把窗口收窄到 <1080px，B2 的红字不应溢出或与时间戳重叠 | ⏳ 待验 |
| B7 | Schedule 规则能建 | 「Superagent 面板 → 设置 → 定时」加一条规则、保存 → `kv` 里应出现 `schedule-rule:` 行（本轮之前 `settings-revision` 为 0，从未保存过设置） | ⏳ 待验 |
| B8 | Schedule 失败上墙 | 这条真机不好造（要让 `inputs.submit` 失败）。**替代判据**：规则建好后把 profile 的 `paused` 打开再关，确认面板顶部问题列表没有误报 | ⏳ 待验 |

## C. 明确不在本轮验收范围

| 不做 | 原因 |
| --- | --- |
| 一条 Schedule 规则真跑到 slot 翻转并产生 trigger | 需等最短 1 分钟且依赖前台会话，属端到端实测，留作 B7 之后单独验 |
| Schedule 失败在面板上的真实呈现 | 造失败需要侵入式改动（改代码或断 DB），本轮只用单测证明语义 |
| AutoDream 连续失败 3 次以上的真实累积 | 一次 tick 15 分钟，累积 3 次要 45 分钟以上，不适合当场验收 |

## D. 我最希望你重点看的两条

1. **B5**：健康时面板必须和以前一模一样。这是「只显示需要人的东西」的直接检验——如果我做的这行在健康时也占位，那这个改动就违背了 `000-philosophy.md`。
2. **B4**：修好之后能自己消失。只能报错不能复原的告警，最后会变成所有人都不看的背景噪音。
