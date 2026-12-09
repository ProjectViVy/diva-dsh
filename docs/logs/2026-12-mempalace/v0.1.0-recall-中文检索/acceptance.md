# 验收清单 — v0.1.0 召回三连修

需要重启 3082 才能在真机验证。**会话内不要执行 `npm run stop`**（会杀掉本会话）。

## 前置

```sh
npm run stop && npm start
```

启动日志里应无 `failed to import`，且不应再出现
`dsh-mempalace: trigram FTS unavailable`。

## A. 索引真的建成了（P0）

1. 面板 → 记忆宫殿 → 概览：**关键字索引**一行应显示 `enabled (trigram: Chinese substring search)`。
   若显示 `trigram unavailable`，说明该 SQLite 构建不带 trigram tokenizer，中文检索仍会退化。
2. `/mempalace status`（斜杠命令）应显示「关键字索引：启用」。
3. 直接查库（只读）：

   ```sh
   node -e "const D=require('./plugins/dsh-mempalace/node_modules/better-sqlite3');const d=new D('.artifacts/dsh-home/mempalace/memories.db',{readonly:true});console.log(d.prepare('select count(*) c from memories_fts_tri_docsize').get(), d.prepare('select count(*) c from memories').get())"
   ```

   **两个数字必须相等**。修前前者是 0、后者是 68，而 `COUNT(*) FROM memories_fts_tri` 会谎报 68。

## B. 中文召回（P0，核心验收）

面板 → 搜索，逐个输入，**每条都应出结果**：

| 查询 | 期望 |
| --- | --- |
| 记忆卡加了哪四个工具 | ≥1 条，且首条是「目标是给记忆卡加 4 个工具及一个提案通道」 |
| 三元组和 facts 的主体分工 | ≥1 条，首条含「facts 只写人、三元组只写物」 |
| 归队简报在私聊里看不见 | ≥1 条，首条含「归队简报被 qq 板块误滤」 |
| Live2D 舞台怎么解耦成独立应用 | ≥1 条，首条含「把 Live2D 舞台从 DSH 面板解耦」 |

修前这四条全部返回空。

## C. 离题不注入（P0，防止修过头）

面板 → 搜索（或让模型在真会话里说这几句），**应为空或明显不相干**：

- `今天几号`
- `你觉得喜欢什么`
- `帮我看看这个报错`

`重启一下服务` / `这是什么意思` 这类**短功能句**不应召回旧事。
唯一允许的例外是 `爆了 http 400 了`——它确实在求援，召回相关内容是对的。

## D. 自动注入（P1，需要真会话）

开一个新会话，发一句能对上旧事的自然中文，例如：

> 记忆卡那边加的四个工具是哪四个？

下一轮应能看到 `【想起的旧事】` 块，且内容对得上。修前这条注入率是 5%。

## E. 工具输出（P0）

让模型调用 `memory_browse action:"status"`。

- 期望：返回 `## Memory Status` 正文 + `data`。
- 修前：整个结果被 DSH 判成 `invalid output`（`data.models.cacheDir` 是 `undefined`）。

同样应正常返回的：`memory_fact action:"status"`、`memory_search action:"recall"`。

## F. 设置面板（P2）

面板 → 设置 → 行为设置：

- 应能看到 **「命中最少重合（0–1）」**，默认 `0.35`。
- 应能看到 **「召回超时（毫秒）」**，默认 `1200`。
- 把「命中最少重合」调到 0.9 → 保存 → 再跑 B 组查询，应几乎全部为空（证明这个旋钮真的生效），
  然后调回 0.35。

## 回滚

代码回滚：`git -C plugins/dsh-mempalace checkout -- src/` 后重启。
数据回滚（若索引重建出问题）：备份在 `.artifacts/tmp/mp/backup/memories.db.1796709875`，
停服后覆盖回 `.artifacts/dsh-home/mempalace/memories.db`。

**注意**：索引是本地派生数据，删 `memories_fts_tri_*` 表只会让中文检索退回修前状态，
不影响任何记忆正文。
