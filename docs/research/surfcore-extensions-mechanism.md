# SurfCore「扩展功能」（extensions / platforms）— 拆除前的完整存档

> **状态：已拆除（2026-12-07）。** 本文是拆除前的设计存档，目的只有一个：
> **日后吸收想法时不必考古代码。** 代码已从 `plugins/surfcore` 移除，不是禁用，是删除。
>
> 与 [surfcore-purpose-mechanism.md](surfcore-purpose-mechanism.md) 是同一条线上的两站：
> 「目的」是 surfcore 的**自主性**，本文的「扩展」是 surfcore 的**可插拔边界**。
> 两者都被拆掉之后，surfcore 只剩「通道」——也就是 `surfchannel` 想占的那个位置。
>
> 拆除理由与后续去向见 §7；值得带走的设计见 §3（本文真正的价值）。

---

## 0. 一句话

「扩展功能」是 surfcore 在 2026-10-26 前后做的一套**插件宿主 + 平台适配器注册表**：
让「杀戮尖塔启动器、B站自主直播、贴吧」这类后续功能，**不修改合体插件主流程**就能接进来。
它由两个模块组成，合起来提供了一个「第三方代码可以在本机执行」的受控入口。

**拆除时第一件要说清的事**：`PlatformRegistry`（平台适配器注册表）和
`platforms.start.{qq,bili}`（**平台启动开关**）是**两件完全不同的事**。
后者是「QQ/B站这一轮要不要启动」的正常配置，属于主流程，**必须保留**；
被拆掉的只有前者——那个「给未知平台预留的适配器插槽」。

---

## 1. 两个模块各自是什么

| 模块 | 行数 | 职责 |
| --- | --- | --- |
| `plugins/surfcore/lib/extensions.js` | 287 | `ExtensionHost`：发现/启用/停用扩展包，给扩展注入受控 API |
| `plugins/surfcore/lib/platforms.js` | 165 | `PlatformRegistry`：平台适配器契约 + 注册表 + 状态汇总 |
| `plugins/surfcore/extensions/` | **不存在** | 扩展包目录（`EXTENSIONS_DIR`），**磁盘上从未存在过** |
| `plugins/surfcore/platforms/` | **不存在** | 本地适配器目录（`PLATFORM_DIR`），**磁盘上从未存在过** |

**最硬的一条事实**：`extensions/` 与 `platforms/` 两个目录在仓库里**从来没有被 git 跟踪过**
（`git ls-files extensions platforms` 为空，`git log --diff-filter=D` 也没有删除记录）。
也就是说：这套宿主从上线到拆除，**一个扩展包、一个自定义平台都没装过**。
它是纯粹的基础设施，一直在等一个从未到来的消费者。

---

## 2. 设计：扩展包怎么被接进来

```
extensions/<id>/manifest.json + index.js
  ├─ 默认 disabled —— 「代码执行权不能默认给」
  ├─ 设置页显式打开 → state/extensions.json 记 enabled[id] = true
  └─ 启动时 activateEnabled() 只激活显式启用的
```

扩展拿到的受控 API（`createApi`）大致是：

| 能力 | 暴露的东西 |
| --- | --- |
| 配置 | `api.config.get/set`（写 `state/extensions.json`） |
| 路径 | `api.dataDir` + 一串只读路径（pluginRoot / qqConfig / biliCred / 对齐简报…） |
| 平台 | `api.platforms` + `api.registerPlatform(adapter)`（返回 disposer） |
| 路由 | `api.registerRoute(method, path, handler)`（挂到主 HTTP 分发） |
| 事件 | `api.on(event, handler)` / `api.emit(...)` |
| 内部服务 | `memory` / `align` / `bridge`（**直接传引用，不是代理**） |
| 工具链 | `api.bili.run(args)`（起 `bili-mjs` 子进程）/ `api.qq.readConfig()` |

激活失败时**逆序回滚已注册的 disposer**（`extensions.js` 的 `activate` catch 分支）。

### 平台适配器契约

```js
PlatformAdapter = {
  id, name, version,
  status: 'active' | 'planned' | 'disabled',
  capabilities: ['identity','memory.read','memory.write','prompt.block','actions'],
  async status(), async readMemory(), async writeMemory(),
  promptBlock(ctx), dispose()
}
```

内置 `qq` / `bili`，`tieba` 以 `planned` 占位（UI 里可见但不可用）。
扩展可以通过 `registerPlatform` 登记新平台，**且不允许覆盖内置平台**（会抛错）。

---

## 3. 值得带走的设计（本文真正的价值）

拆的是代码，不是判断。下面这几条在今天的 diva 体系里依然成立，甚至更成立。

### 3.1 「代码执行权不能默认给」

扩展包默认 `disabled`，必须用户显式打开，UI 上还专门写了一句
「开启等于允许它在本机执行代码，请只打开你信得过的」。

**这条要留着，而且要用在别处**：任何「从外部收进来的、会被执行的东西」——
技能包、脚本、插件、Agent 生成并准备落盘的代码——默认都应该是关的。
默认开启等于把「我信任它」这个判断替用户做掉了。

### 3.2 平台不是硬编码：能力清单 + 适配器

`PLATFORM_CAPABILITIES` 把「一个平台能干什么」抽成五个词
（`identity` / `memory.read` / `memory.write` / `prompt.block` / `actions`），
而不是让主流程到处写 `if platform === 'qq'`。

这对 **surfchannel 直接有用**：surfchannel 的职责就是「当一个渠道」，
它需要的能力清单，几乎就是这五个词的一个子集。
如果 surfchannel 要找「一个渠道该提供什么」的现成答案，这一节就是。

### 3.3 激活失败逆序回滚

扩展在 `activate` 里注册了一半东西然后抛错，宿主必须把它注册过的东西全撤掉，
否则会留下「半活的扩展」——路由还在、事件监听还在、platform 还在，但模块已经死了。

**这是资源生命周期的通用要求**，不是扩展模块专有。

### 3.4 扩展不能覆盖内置平台

`register` 里明确拒绝覆盖 `builtin` 平台。
「外部提供的实现不能悄悄替换掉内建的、已经在跑的东西」——
这条在 diva 的多插件体系里同样适用：后装的东西可以**并存**，不能**顶替**。

### 3.5 ⚠️ 反面教材：受控 API 里直接传内部服务引用

`createApi` 把 `memory` / `align` / `bridge` **原样传引用**给扩展。
注释写的是「受控 API」，但实际只有「入口受控」，**调用面完全不受控**——
扩展拿到 `bridge.stop()` 就能停桥接，拿到 `memory` 的写方法就能改记忆。

**教训**：受控 ≠ 「入口要用户点开」。受控指的是**每一类能力都要有明确的、可审查的边界**。
如果哪天 diva 要给第三方插件开 API，要传的是**能力对象**（每个方法都是一个明确的许可），
不是把内部服务整个递出去。

### 3.6 ⚠️ 反面教材：一个从未有过消费者的插槽

两个目录从未存在过、没有任何扩展包、没有任何自定义平台，
但宿主代码、API 路由（`/extensions`、`/platforms`）、设置页 Tab、概览卡片、
测试（`tests/component-ipc.test.mjs`）全都齐备并一直维护着。

**这就是「为假想的未来灵活性付费」的完整样本**：
不是某一处写得不好，而是整套设施的成本（代码量、测试、文档、每次重构都要跟着动）
一直在为**零个用户**支付。

---

## 4. 拆除前的完整落点清单（考古用）

改动横跨四处，这也是为什么留这份文档比留代码划算：

| 位置 | 拆除前的内容 |
| --- | --- |
| `lib/extensions.js` | 整文件（`ExtensionHost`，287 行） |
| `lib/platforms.js` | 整文件（`PlatformRegistry`，165 行） |
| `lib/paths.js` | `EXT_STATE_FILE`、`EXTENSIONS_DIR`、`PLATFORM_DIR` 三个导出 |
| `lib/index.js` | 两行 import、`platforms`/`extensionHost` 实例化、`activateExtensions()`、`handleExtensions()`、`handlePlatforms()`、`/extensions` 与 `/platforms` 两条路由、概览里的 `platforms`/`extensions` 字段、扩展开的通配路由分发、退出时的 `deactivateAll()` |
| `lib/client.js` | `ExtensionsTab`（约 50 行）+ Tab 注册 `["extensions", "扩展"]` + 概览「已启用扩展」/「平台」两行 |
| `plugins/surfcore/scripts/test-client-contract.mjs` | 一条断言：`platforms.js` 里不许有 `weibo` |
| `plugins/surfcore/scripts/test-host-smoke.mjs` | `/api/extensions`、`/api/platforms` 两条冒烟路径 |
| `release/install-manifest.json` | 两个文件的 sha256 |
| 根仓 `tests/component-ipc.test.mjs` | 「扩展经 IPC 用独立记忆」整条用例 |
| 根仓 `tests/surfcore-runtime-transform.test.mjs` | 「启动只恢复全局启用的扩展」用例 + 四处 `/api/platforms` 断言 |

---

## 5. 拆除前它真的在跑吗

**没有。**

- 设置页 `config.json` 里 `extensions: { enabled: false }`，且
  `activateExtensions()` 第一句就是 `if (readUnified().config.extensions?.enabled === false) return;`
- 两个目录不存在，所以即使打开也发现不了任何扩展包。
- surfcore 在整个 diva 体系里**从未生效过**（主人 2026-12-07 原话），
  `superagent-local` profile 虽然登记了 `surfcore` bundle，但实际运行路径走的是
  `dsh-surfcore-adapter`，与外层这套「扩展/平台」无关。

所以这次拆的是**死代码**，不是跑着的功能。这一点必须在动手前说清，
否则「拆掉一个从没生效过的东西」会被误读成「把能用的功能砍了」。

---

## 6. 与「目的机制」的关系

两者是同一场手术的两刀，方向一致：**surfcore 从「一个自己会想事的合体插件」
退成「一条纯粹的信道」**。

| | 目的机制 | 扩展功能 |
| --- | --- | --- |
| 提供的是什么 | 自主性（她此刻想干什么） | 可插拔边界（别人怎么接进来） |
| 拆掉之后的空缺归谁 | 心流（`dsh-heartflow`） | **暂时无人认领**（见 §7） |
| 拆除难度 | 高（与 bridge 深度耦合，15 处补丁锚点） | 中（模块独立，但横跨四处） |

---

## 7. 拆掉之后：想法去哪了

| 原来的东西 | 现在归谁 |
| --- | --- |
| 「代码执行权默认关闭」 | **应作为 diva 全部可执行内容（技能/脚本/插件）的默认值**，见 §3.1 |
| 平台能力五词表 + 适配器契约 | **surfchannel 的现成参考**，见 §3.2 |
| 激活失败逆序回滚 | 通用的资源生命周期要求，与具体模块无关 |
| 「外部实现不能顶替内建实现」 | diva 多插件体系通用约束，见 §3.4 |
| 扩展包目录 / 自定义平台目录 | **不保留**。要接新平台时按 §3.2 重新设计，不要复活一个空插槽 |
| `/api/extensions`、`/api/platforms` | **不保留**。没有消费者 |
| 设置页「扩展」Tab | **删除**。14 个标签降为 13 个 |

**一句话**：这套东西的价值全在「怎么设计一条受控的外部接入边界」，
不在「它具体接了什么」——因为它什么都没接。
日后 surfchannel 真需要外部适配器时，读 §3 比读 452 行代码快。

---

## 8. 拆除记录

见根仓 `TODOLIST.md` 的 `DV-FLOW-002` 条目与对应 `docs/logs/` 目录。

**没有复活入口**：这两个模块不是被注释掉的，是被删除的。
要从历史里找回：`git -C plugins/surfcore log --oneline -- lib/extensions.js lib/platforms.js`
（两文件最后一次实际改动是 `release: v0.8.6`）。
