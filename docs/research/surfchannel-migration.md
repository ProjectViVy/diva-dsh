# SurfCore → surfchannel 迁移清单

**2026-12-07 · 第一批（能力搬运，不含接线）**

> 配套文档：[`docs/heartflow/surfchannel.md`](../heartflow/surfchannel.md)（边界与职责）、
> [`plugins/dsh-surfchannel/PROVENANCE.md`](../../plugins/dsh-surfchannel/PROVENANCE.md)（逐文件改写记录）。
> 本文件回答的是「**什么搬了、什么没搬、为什么**」，不重复边界判据。

---

## 0. 一句话

SurfCore 要被不断拆，最后只剩一个进 DIVA 的通道。这一批把「通道那部分」搬进
`plugins/dsh-surfchannel`（新 submodule），上游一行未动。

**它现在不能跑**——不是坏了，是刻意没接线。桥接进程（`bridge.js`）仍住在 surfcore，
连不上 DSH 的 launch token（见 §4）。所以这一批交付的是**形状与语义**，不是可运行链路。

---

## 1. 搬了什么

| 能力 | 行数 | 新位置 | 原位置 |
| --- | --- | --- | --- |
| B站 CLI 工具链（35 命令） | 10,800 | `tools/` | `surfcore/plugins/surfcore/tools/` |
| 观看历史 | 268 | `tools/lib/watch-history.mjs` | 同路径 |
| 观看向动作 | 210 | `tools/lib/watch-actions.mjs` | 同路径 |
| 状态路径 | 66 | `tools/lib/state-paths.mjs` | 同路径 |
| 身份对齐 | 506 | `src/align/align.mjs` | `lib/align.js` |
| 对齐用的 5 个 store 函数 | 129 | `src/align/store.mjs` | **新建**（从 `lib/store.js` 摘） |
| 隐私闸门 | 224 | `src/align/privacy.mjs` | `lib/privacy.js` |
| QQ 访问工具（42 注册 / 37 暴露） | 1,538 | `src/qq/mcp-qq.mjs` | `src/mcp-snowluma-safe.js` |
| 桥接地址与令牌 | 105 | `src/channel/qq-paths.mjs` | **新建**（替代 `lib/paths.js` 的层级探测） |

## 2. 刻意没搬

| 留下 | 行数 | 为什么不搬 |
| --- | --- | --- |
| `bridge.js` | 17,220 | 里面 5,202 行是本地 Web 控制台、1,258 行唤醒调度、416 行对话收尾判断——全是「替模型决定」，按判据属于要删的，不是要搬的 |
| `lib/index.js` | 4,040 | 插件宿主装配（设置页、额度、语音、扩展）——surfchannel 不做宿主 |
| `lib/client.js` | 7,722 | 设置窗口 UI |
| `lib/scheduler.js` | 1,373 | 自主生物钟（B站 醒来）。它的「定时醒来」归心流；`night plan` 这类纯计算工具留在 `tools/` |
| `lib/store.js` | 694 | 反向依赖 8 处 `src/`（fish-guard / admin-identity / memory-card / vector-memory…）。只摘 align 用到的 5 个函数 |
| `lib/pet*.js`、`platforms/`、`extensions/` | — | 其他会话已删（目的机制、扩展宿主） |

## 3. 三个必须记住的实测事实

**① MCP 工具面没有缩水。**
新仓注册 42 个名字，`balanced` profile 隐藏 5 个二手取数工具
（`get_unread` / `get_recent` / `social_state` / `get_active_members` / `get_my_recent`），
实际暴露 37 个——**与搬迁前逐字相同**。这 5 个的能力由 `qq_read` 与
`qq_get_context_snapshot` 覆盖，是既有设计，不是搬迁丢的。
`tests/qq-tools.test.mjs` 把这条基线钉住了：少一个就红。

**② 旧根里从来没有任何 B站 数据。**
`.artifacts/dsh-home/surfcore/bili/` 是空的，角色目录 `characters/char-mwl6haj4/bili/` 也是空的。
`feed` / `gamefeed` / `likes` / `comment-await` 报 `ENOENT: credentials.json`，
**在旧位置报的是同一个错**（已实测对照）。这不是搬迁造成的退化，是 B站 凭据从未配置。

**③ 桥接进程活着，但认证断了。**
PID 2746 仍在监听 `127.0.0.1:3100`，`bridge.lock` 是它；`bridge.log` 每 30 秒转一圈：

```
连接 DSH 事件流…
事件流中断: DSH 鉴权不可用：没有可用的 launch token
（config.json 的 dsh.authToken 为空，日志里也没发现）
```

这条决定了本批的定位：**surfcore 在本体系从未真正生效过**，所以「留线」要留的是
「它曾经能工作过的形状」，不是让它现在跑起来。

## 4. 状态根迁移

```
旧：$DSH_HOME/surfcore/
新：$DSH_HOME/surfchannel/
```

**一起搬，不各搬各的**：半迁移会出现「对齐表在新根、凭据在旧根」这种更难查的状态。
`tools/lib/state-paths.mjs` 与 `src/align/paths.mjs` 都导出：

- `SURFCHANNEL_DIR` —— 新根（写入）
- `LEGACY_SURFCORE_DIR` —— 旧根（只读，仅供一次性导入）

`SURFCORE_DIR` 作为兼容名保留，指向新根。改这个名会牵连 100+ 处引用，
收益只是「名字好看一点」，不值。

## 5. 遗留项（下一批必须处理）

| # | 事项 | 为什么现在不做 |
| --- | --- | --- |
| 1 | 桥接 `bridge.js` 的去留 | 它既是 QQ 入口也是 B站 调度器，拆它要先有心流接手调度 |
| 2 | 修 launch token 断线 | 用户已定「只记录不动手」：即将被替换的进程不值得花时间修 |
| 3 | 出站适配器支持 B站 **评论** | `dsh-surfcore-adapter` 的 `web_im/send_msg` 只能发私信；评论走 `x/v2/reply/add`，是另一条出口 |
| 4 | `dsh-surfcore-adapter` 是否并入本仓 | 它已经是「surfchannel 出口」的正确实现（账本/三态/对账齐全），但名字还挂着 surfcore |
| 5 | 接进宿主 profile | 本批刻意不挂 `cordis.patch.yml`，避免没被用上的能力混进运行中的 3082 |
| 6 | B站 凭据配置流程 | 从未配置过；需要决定凭据放哪、怎么导入 |
| 7 | 上游 bug 的回灌 | 上游修了 `tools/` 的 bug，本仓不会自动获得，需要人工判断 |

## 6. 验证方式

```bash
cd plugins/dsh-surfchannel
npm test                                        # 10/10
node tools/bili.mjs watch-history list --json   # CLI 真实跑通
```

根仓侧：`componentPackages()` 已登记，`npm test` 全量需要单独跑（见交付日志）。
