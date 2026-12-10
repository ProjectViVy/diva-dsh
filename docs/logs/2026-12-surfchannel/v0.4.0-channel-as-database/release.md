# 发布 · v0.4.0 频道收窄为「数据库 + 召回接口」

## 一句话

surfchannel 从「有状态的通道」降为「一个 append-only 日志 + 一个纯读的区间召回」；
「读到哪」这份进度归心流的 `state.json`。同时修掉两处会让整条 QQ 链路**静默全灭**的 bug。

## 动到的仓

| 仓 | 改动 | commit |
| --- | --- | --- |
| `plugins/dsh-surfchannel`（submodule） | 新增 `src/channel/log.mjs`；删状态层；修 `createReceiver` 两个 bug；`index.js` 接线；依赖声明；测试 +23 | 未提交（等主人发话） |
| `plugins/dsh-heartflow`（submodule） | `lastSeenAt`；新增 `src/world/channel.mjs`；`run()` 先召回再渲染；`channelLimit` | 未提交 |
| 根仓 | 新增 `tests/heartflow-channel.test.mjs`、`tests/heartflow-state.test.mjs` +3；`docs/heartflow/surfchannel.md` v0.3；`README.md` D5；本目录四件套；`TODOLIST.md` | 未提交 |

## 使用方法

装上即用，没有新增配置项。唯一的开关是 `receive: false`（默认开）——想只落盘不接收时用。

```yaml
# cordis.patch.yml，一般不需要改
- insert:
    - id: dsh-surfchannel
      name: dsh-surfchannel
      config: {}          # receive: false 可关掉入站接收
```

心流一侧同样没有新增必填项，`channelLimit`（默认 200）只是单拍取多少条的上限。

## 行为变化（对使用者可见的）

1. **`/dsh-surfchannel/api/qq` 的返回形状变了**：从「会话状态计数」变成「房间日志计数」。
   `{ key, count, lastIncomingAt, firstRecvAt, bytes }`，`paused` 字段消失（频道不再有暂停概念——
   那是心流的事）。面板同步改了。
2. **`social-v2.json` 不再被读也不再被写**。想回滚到旧行为，见下。
3. **QQ 消息现在会真的写进 `$DSH_HOME/surfchannel/rooms/*.jsonl`**（此前 `createReceiver` 因为事件名写错，
   一条都收不到，所以这个文件从来没被创建过）。

## 回滚

三处独立，按需要挑：

```bash
# 1) 整个子模块回到上一版（最彻底）
git -C plugins/dsh-surfchannel reset --hard 9b9bdca
git -C plugins/dsh-heartflow  reset --hard dca44d4

# 2) 只关掉入站接收，保留日志与面板（软回滚，不用重启子模块）
#    在 profile 的插件 config 里加 receive: false

# 3) 只让心流不再消费频道（回到「消息进库但没人读」）
#    把 profile 里 heartflow 的 enabled 保持 false 即可，本来就是默认值
```

**注意**：`rooms/*.jsonl` 是 append-only 的，回滚不会删除它。旧代码（`createStateStore`）
读的是 `qq/state/social-v2.json`，两份数据不会互相干扰——但它们也不会互相迁移。

## 未部署

改动没有在运行中的宿主里生效。重启由主人执行（`npm run stop && npm start`），
原因见 `summary.md`「已知缺口 5」：会话内 stop 会杀掉会话自身。
