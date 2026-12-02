# 验收：DV-MEM-011

前置：`npm run stop && npm start`；记忆面板 **Cmd+Shift+R 硬刷新**（client.js 跟进程一起换了，但浏览器可能还拿着旧的）。

## A1 面板「最近记忆」是最近的

打开记忆插件 → 概览 → 「最近记忆」。

期望：首条是 `记忆 · 2026-12-02 18:39 · 第 4 轮` 这一类最新记录，5 条按时间倒序；
不再是 `09:31 · 第 3 轮` 打头。

## A2 temp 账本压实

```bash
wc -l .artifacts/dsh-home/actmem-recap/temp.jsonl
```

期望：一次新的 `turn/end` 之后，从 113 行降到 **40 行上下**（已覆盖的 70 条被删，未覆盖的保留）。
若仍旧是 113 行：说明新代码没加载，先查 `npm run status`。

## A3 空闲补简报

挑一个已经结束、且还有未覆盖轮次的会话，让它空闲 30 分钟以上，然后：

```bash
tail -n 3 .artifacts/dsh-home/actmem-recap/recaps.jsonl | grep -o '"trigger":"[a-z]*"'
```

期望：出现一条此前没有的 `"trigger":"auto"`，且 `cardStored: true`。
这条不好等，也可以用 `sweepIntervalMs` 调小 + `delayMs` 调小临时验证，验完改回。

## A4 内部会话不再写卡

```bash
grep -c '"sessionId":"orchestrator-' .artifacts/dsh-home/actmem-recap/recaps.jsonl
```

期望：数字停在重启前的值不再增长（历史 6 条保留）。
下一次 AutoDream 跑完后复查一次即可。

## 判定

A1、A2、A4 可在重启后立刻验；A3 转为观察项（30 分钟窗口）。
任何一项不过：先确认进程真的换了（`npm run status` 的启动时间），再按 `release.md` 第 1 层回滚 `sweepIntervalMs: 0`。
