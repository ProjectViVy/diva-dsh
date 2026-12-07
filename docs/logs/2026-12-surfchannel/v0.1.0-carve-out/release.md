# 发布说明 · v0.1.0 carve-out

## 新仓

`vivy-dsh/dsh-surfchannel` · submodule 挂载点 `plugins/dsh-surfchannel` · commit `5e9e94b`

## 需要重启吗

**不需要。** 本批没有新增宿主插件、没有改 profile、没有碰运行中的进程。
3082 的行为与搬迁前逐字节相同。

## 需要跑 setup 吗

**可选。** `componentPackages()` 已登记新仓，跑 `npm run setup:components` 会让 setup
认到它并装依赖。不跑也不影响任何现有功能——本包当前只有可 import 的纯能力与 CLI。

## 给下一位的话

三件最容易踩的事，按顺序：

1. **别以为它现在能收 QQ 消息。** `tools/` 和 MCP 工具都能加载，但没有任何东西
   把它们接进宿主：没有 `cordis.patch.yml`、没有 profile 注册、桥接进程还在 surfcore 里
   且连不上 DSH 的 launch token。这是刻意的（D12）。

2. **接线第一件事是给 `dsh-surfcore-adapter` 改名，不是新建出口。**
   它 616 行里已经有账本、三态状态机、对账、`definite`/`gone` 区分——正是
   `surfchannel.md` §7 说「不要重写」的那套。它只缺 B站**评论**出口。

3. **改状态根名之前先数引用。** `SURFCORE_DIR` 现在指向新根、作为兼容名保留；
   真改名会牵连 100+ 处引用，收益只是名字好看。

## 已知问题（不属于本批）

根仓 `npm test` 当前 45 个失败，全在 surfcore 相关测试里。已做受控对照证明
与本批无关（回退本批改动后失败数逐字相同），来源是另一个会话正在进行的
surfcore「目的 / 扩展宿主」拆除留下的中间态。
