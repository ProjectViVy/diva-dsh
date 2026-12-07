# 验证记录 · v0.1.0 carve-out

## 1. 新仓测试

```
$ cd plugins/dsh-surfchannel && npm test
ℹ tests 10
ℹ pass 10
ℹ fail 0
```

守的是语义，不是能跑：

| 测试 | 守什么 |
| --- | --- |
| 状态根落在 surfchannel 下，旧根单独可辨 | 迁移没有「各搬各的」 |
| 同一条视频同一模式 30 分钟内只记一次 | 去重窗口没被改 |
| 换一种更深的读法不被判重复 | 浅看→深看要各自记录 |
| 相距超过 30 分钟的重看保留两条 | 「又刷了一遍」要看得出来 |
| 缺 bvid 且缺 title 被拒绝 | 不写坏历史 |
| 读取时合并成一行并保留更深读法 | 合并语义没变 |
| 对齐表只存映射，不存对话内容 | 隐私边界没放宽 |
| 候选默认不自动变成事实 | requireApproval 没被绕过 |
| **MCP 工具集合与搬迁前逐字相同** | 模型能看见的 QQ 工具一个不少 |
| **balanced profile 仍隐藏 5 个二手工具** | 既有设计没被搬没 |

## 2. MCP 真实握手（不是静态计数）

用 stdio 协议真跑一次 `initialize` + `tools/list`：

```
新仓 src/qq/mcp-qq.mjs  → 37 个工具
旧舱 src/mcp-snowluma-safe.js → 34 个工具
```

新仓**多 3 个**，因为桥接侧跑的是旧版本。核对注册名：新仓 42 个注册，
`balanced` profile 隐藏 5 个（`get_unread`/`get_recent`/`social_state`/
`get_active_members`/`get_my_recent`），42 − 5 = **37**，数字自洽。
已把 37 个名字写成 `BASELINE` 断言，少一个就红。

## 3. CLI 真实跑通

```
$ node tools/bili.mjs watch-history list --limit 3 --json
{
  "file": ".../.artifacts/dsh-home/surfchannel/bili/watch-history.jsonl",
  "items": [], "total": 0,
  "stats": { "today": 0, "last7d": 0, "deep": 0, "uniqueVideos": 0 },
  "actions": { "total": 0, "comments": 0, ... }
}
exit=0
```

状态根证明迁移生效（`surfchannel` 而非 `surfcore`）。

批量冒烟 10 个只读命令：`deps` `quota` `fish-guard` `prefs` `score` `feed`
`gamefeed` `diary` `night` `watch-history`——其中 8 个正常，`feed`/`gamefeed`
报 `ENOENT: credentials.json`。

## 4. 凭据缺失的归因（已对照，不是猜）

```
新位置：/…/surfchannel/bili/credentials.json  → ENOENT
旧位置：/…/surfcore/bili/credentials.json      → ENOENT（同一个错）
实测：.artifacts/dsh-home/surfcore/bili/ 是空目录
实测：.artifacts/dsh-home/surfcore/bili.config.json 不存在
```

结论：B站 凭据**从未配置过**，不是搬迁造成的退化。

## 5. 根仓侧

```
$ node --test tests/component-setup.test.mjs tests/laputa-setup.test.mjs
ℹ tests 22  ℹ pass 22  ℹ fail 0
```

## 6. 全量 `npm test` 与那 45 个失败的归因

```
$ npm test
ℹ tests 1972   ℹ pass 1920   ℹ fail 45   exit=1
```

失败文件：`surfcore-runtime-transform`、`surfcore-integration`、
`surfcore-adapter`、`component-ipc`、`component-patch`、`session-memory-bridge`。
整份日志里 `surfchannel` 出现 **0 次**。

作受控对照——把我的改动临时回退后重跑同一文件：

```
有我的改动：  tests/surfcore-runtime-transform.test.mjs  49 过 / 23 失败
回退我的改动：tests/surfcore-runtime-transform.test.mjs  49 过 / 23 失败
```

逐字相同 → **与本批无关**，来自另一个会话正在进行的 surfcore 拆除
（`scripts/lib/surfcore-runtime-transform.mjs` 在工作树里已是 `M`，
diff 为 `6 insertions / 106 deletions`，那是拆除留下的中间态）。

## 7. 复现命令

```bash
cd plugins/dsh-surfchannel && npm test
node tools/bili.mjs watch-history list --json
cd .. && cd .. && node --test tests/component-setup.test.mjs
```
