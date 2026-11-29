# 验证 — v0.13.1 任务安排加「删除」

> 两段：**静态（本轮已跑）** 与 **真机（等重启后补）**。静态全绿不等于功能可用——`client.js` 与 `plugins/dsh-assistant/` 都要宿主重启才进浏览器。

## 一、静态门禁（2026-11-27 11:0x，全部本轮实跑）

| # | 命令 | 结果 |
| --- | --- | --- |
| 1 | `node --check plugins/dsh-daily/client.js` | 0（416606B `21e3edaa23b5ae6f`） |
| 2 | `node --check plugins/dsh-assistant/index.js` | 0（18893B `d9965a7b8f2febab`） |
| 3 | `node --check plugins/dsh-assistant/scheduler/scheduler.js` | 0（36898B `9cbe5bf987724afb`） |
| 4 | `node --test tests/daily-client.test.mjs` | **195 / 195 / 0 / 0**（跳过 0） |
| 5 | `node --test tests/assistant-contract.test.mjs` | **30 / 30 / 0**（+4，两个适配器各 2 条） |
| 6 | `node --test tests/assistant-scheduler.test.mjs` | **16 / 16 / 0**（+2，门面与降级门面） |
| 7 | `node docs/design/diva-daily-ui/scope-css.mjs --check` | 385 条 / 55639 字节 / 内联一致（皮肤零 diff） |
| 8 | `node docs/design/diva-daily-ui/preview.mjs --check` | 3 页一致 / 105220 字节 |
| 9 | `node --test tests/*.test.mjs`（全仓） | **1891 / 1885 / 0 / 6 跳过**，exit 0 |

**关于那条老红**：上一轮全仓跑出 `tests/memory-actmem.test.mjs:175` 失败（`backup === undefined`），本轮同一条**没复现**，而该文件 mtime 是 11-09、本 Epic 从未碰过。所以它是**时序型的 flaky**，不是被谁修好了——写在这里是为了避免下次有人拿「现在是 0 fail」当成「那条被修过」。

## 二、变异自查（R41/R58：自己跑，不看被审者的报告）

| 侧 | 变异 | 期望 | 实测 |
| --- | --- | --- | --- |
| 宿主 | 忽略 `disarm` 失败（不管底层删没删都摘记录） | 红 | **2 红** |
| 宿主 | 去掉 `expectedVersion` 校验 | 红 | **2 红** |
| 宿主 | 只卸底层、不摘记录 | 红 | **2 红** |
| 客户端 | 拿掉「取消/完成/错过/未知 → 删除」这一支 | 红 | **6 红** |

每次跑完都还原并核 sha：宿主回 `9cbe5bf987724afb`，客户端回 `21e3edaa23b5ae6f`（备份 `.artifacts/sdd/daily-full-switch/S12/client-lead-mut.bak`，变异脚本 `S12/lead-mutate.mjs`，输出 `S12/lead-mutation-applied.txt`）。

## 三、真机（待重启后填，现在一律写「未验证」）

| # | 判据 | 结果 |
| --- | --- | --- |
| R1 | 页面重新加载后任务页出现「删除」键 | 未验证（未重启） |
| R2 | 点一次只变文案、**不发请求**；第二次才发 | 未验证 |
| R3 | 真删一条：`GET /dsh-assistant/api/schedules` 里真没了，列表刷新后那条消失 | 未验证 |
| R4 | 深色下红底「确认删除」看得清、不刺眼 | 未验证 |

**重启是必须的**，且这一步会打断当前会话——由 owner 亲手执行 `npm run stop && npm start`，或者明确说「你重启」我再动。
