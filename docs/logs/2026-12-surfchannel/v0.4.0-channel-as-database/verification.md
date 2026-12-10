# 验证 · v0.4.0

## 命令与输出

### 1. surfchannel 自身

```
$ cd plugins/dsh-surfchannel && npm test
ℹ tests 84
ℹ pass 84
ℹ fail 0
```

改动前是 61。增量 = 新增 `channel-log.test.mjs` 20 条 + `qq-core.test.mjs` 由 21 变 22
（删 3 条状态测试、加 4 条：导出表、不导出状态、事件名、重连） + `panel-api.test.mjs` 由 11 变 13（+2）。

### 2. 心流

```
$ node --test tests/heartflow-*.test.mjs
ℹ tests 177
ℹ pass 177
ℹ fail 0
```

改动前 157。增量 = 新增 `heartflow-channel.test.mjs` 17 条 + `heartflow-state.test.mjs` +3 条。

### 3. 端到端联调（真实 log + 真实 pool，不是 mock）

```
拍1: added 2 more true  cursor 1796694197170
  世界:
    【群里】阿强 在「group:88123456」说：第一句
    【群里】阿强 在「group:88123456」说：第二句
拍2: added 1 more false cursor 1796694197171
  世界:
    【群里】阿强 在「group:88123456」说：第一句
    【群里】阿强 在「group:88123456」说：第二句
    【群里】阿强 在「group:88123456」说：第三句
拍3: added 0 more false cursor 1796694197171
三次合计入池: 3 （应为 3，无重复无遗漏）
```

这一条覆盖了三件单测各自看不到的事：真实文件、真实 `recvAt` 递增、真实池子渲染。

### 4. 根仓全量

```
$ npm test
ℹ tests 1995
ℹ pass 1943
ℹ fail 45
```

### 5. 受控对照（这 45 个失败与本轮无关）

先确认失败文件不引用本轮代码：

```
$ for f in tests/surfcore-runtime-transform.test.mjs tests/surfcore-integration.test.mjs \
           tests/component-patch.test.mjs tests/surfcore-adapter.test.mjs \
           tests/session-memory-bridge.test.mjs tests/component-ipc.test.mjs; do
    echo "--- $f"; grep -cE "surfchannel|heartflow" "$f"; done
--- tests/surfcore-runtime-transform.test.mjs
0
--- tests/surfcore-integration.test.mjs
0
--- tests/component-patch.test.mjs
0
--- tests/surfcore-adapter.test.mjs
0
--- tests/session-memory-bridge.test.mjs
0
--- tests/component-ipc.test.mjs
0
```

有改动时：

```
$ node --test <上面六个文件>
ℹ tests 146
ℹ pass 101
ℹ fail 45
```

`git stash push -u` 两个子模块后重跑同一命令：

```
$ node --test <上面六个文件>
ℹ tests 146
ℹ pass 101
ℹ fail 45
```

**两次逐字相同。** `git stash pop` 之后复验：surfchannel 84/84、heartflow 177/177，恢复无损。

## 期间踩到并修掉的两个实现 bug（都在 `log.mjs` 里，写下来是因为它们都很隐蔽）

### bug 1：`recvAt` 按房间计数 → 跨房间撞值

最初 `append` 写的是 `recvAt = max(now, 本文件尾 + 1)`。两个房间在同一毫秒各写一条时，
两者都得到同一个值。`limit` 溢出只装下其中一条时，游标推到那个值之后，另一条被
`recvAt <= since` 滤掉——**永久丢失**。

发现方式：冒烟脚本里写 3 条（group/private/group），`factsSince(0)` 返回 2 条。
修法：`recvAt` 改为**全局**单增，进程内缓存 + 首次从所有房间尾行取最大值（不要额外计数文件）。

### bug 2：`until` 默认 `now()` → 同毫秒写入的最后一条被滤掉

修完 bug 1 之后仍偶发少一条。原因是 `recvAt` 靠 `+1` 消歧，会**领先墙钟**；
而 `until` 默认取 `now()`，于是 `recvAt > until` 把刚写的那条滤掉了。

发现方式：同样的冒烟脚本，5 条只回 4 条。
修法：`until` 默认改 `Infinity`（「已落盘的全部」）。需要时间窗的调用方显式传。

**这两个 bug 单测都抓不到**，因为它们只在「同毫秒多房间」或「同毫秒写入后立即读」时出现——
而这正是真实 QQ 群聊的常态。所以它们现在都有专门的用例钉着。

## 顺带修掉的测试污染（有前后对照）

`tests/watch-and-align.test.mjs` 会把 `state/alignment-brief.md` 写进仓库根目录。

修前（跑完 `ls state`）：

```
$ ls state
alignment-brief.md
```

修后：

```
$ rm -rf state && npm test          # 84/84
$ ls state
（不存在）
$ git status --short | grep "^?? state"
（空）
```

根因与修法见 `summary.md` §5.5。

## 未验证

见 `summary.md` 「未验证 / 已知缺口」五条。最关键的一条：**QQ 端到端从未跑过**，
本机没有任何生效的网关配置（`snowluma` 段只存在于只读的 `plugins/surfcore/config.json`）。
