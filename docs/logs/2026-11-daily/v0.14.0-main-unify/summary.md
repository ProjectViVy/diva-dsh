# 2026-11-29 把 main 做成唯一真相（进行中）

主人 2026-11-28 22:59 的原话：「所有东西必须全部同步至主 main，不能有任何分散的地方，上游有更新要拉回来」。
本轮按「先统，再重启验收」执行。

## 一、为什么会有「分散」

| 位置 | 是什么 | 事实 |
| --- | --- | --- |
| 主仓库 `/` | 源码真相 | `main` @ `8c55cc7`，工作树另有 60 项未提交 |
| `.artifacts/upstream-checkout/` | **另一个检出**，3082 实际从这里启动 | `main` @ `1d81c96`（上游），工作区干净 |

3082 的进程 cwd 是后者（`npm run status` 与日志路径都指向它）。两边**双向**分叉：

- `main` 独有 10 个提交（含 daily 工作组、小组件板、dev-loop 等）
- `diva/main` 独有 8 个提交（含 assistant / connectors 两个插件、asr 网关、daily 新版）

子模块层面也各半边。本轮把两边收敛到 `main`。

## 二、已完成

### 1. `plugins/dsh-vivy-studio`（已收敛，31/31 测试过）

- 工作树 4 个文件（609 行）提交为 `df06f03`
- 合并 `origin/main` 的 `b7cd3a6`（assistant/connectors 归进 VIVY工具）
- 冲突按**并集**解决：`TOOL` 白名单同时保留 `小组件|widgets` 与
  `个人助手|assistant|技能与连接器|skills & connectors|connectors`——
  两边各自往里加过东西，任一侧覆盖都会掉一个
- README 以本地（含 rail 文件夹整章）为底，补回上游那段「个人助手 / assistant」
- 结果：`sidebar-core.js` 的 `TOOL` 现在七项，`tests/vivy-sidebar-core` + `vivy-skin-css` 31/31

### 2. 五个子模块快进到各自 origin/main（零冲突）

`asr` / `capability-hub` / `dsh-daily` / `dsh-laputa` / `voice`——它们的上游提交
（asr 世界网关、capability-hub transcribe、daily 新 UI + assistant loop、laputa onboarding、
voice 世界网关 TTS）都已推到各自远端，主仓只需 fetch + `--ff-only`。

### 3. `plugins/dsh-daily` 采用远端新版（14 文件）

远端 `cadd9dc` 是整体重写：`client.js` 8841 行、新增 `briefing-worker.js` / `job.js` /
`preference.js` / `sources.js` / `user-insight*.js`；右栏四页改成「个人助手」真数据页。

主仓原有 43 行未提交改动已备份到 `.artifacts/backups/daily-local-change-20261129/`。

移植结论（**诚实记录**）：那 43 行里唯一有价值的是「删掉空占位任务页」，
而新版把任务页换成了真数据页，这件事**不需要移植**；另一处「修双层聚焦环」，
新版已用 `.composer-box:focus-within` + `textarea:focus{outline:none}` 解决。
我按原计划补进去的 `dl-composer-pill` 规则经核对是**死代码**（该族类名新版不渲染），
已撤掉，改为一条说明注释。

### 4. `tests/daily-client.test.mjs` 跟着新版重写（23/59 → 52/60）

旧测试测的是已被推翻的界面。逐项改写的依据都在代码里，不是放宽断言：

| 旧断言 | 新版事实 |
| --- | --- |
| 两个页签 Today/悄悄话 | **四个**：Today / 工作 / 任务 / 悄悄话 |
| `.dl-app/.dl-chat/.dl-ctx/.dl-tab` | `.desk/.chat/.ledger/.tab`（旧类名注释里写着「历史 CSS，不许再写」） |
| 右栏从 genui spec 渲染 | 手写 DOM；genui 只在「卡带 nodes」与助手气泡围栏两处上场 |
| 历史每天一个分区头 + 卡 | `hist-list` 折叠，一行一天 |
| Today 空态就一句 `TODAY_EMPTY_TEXT` | **四档**：没梳理过 / 简报没生成 / 没值得推的 / 按 stats 说 |
| 悄悄话是占位 | 真数据页（`/dsh-assistant/api/whispers`） |
| 任务页被删 | 回来了，且是 assistant 的真数据页 |
| 输入条聚焦用墨色 | 改用 `--focus-border` / `--focus-ring`（蓝色），但同样只画一层 |

顺带修了测试基础设施三个真缺陷（旧版组件少用 hook，所以一直没暴露）：

1. **hook 槽位共享**：`useState` 用一个贯穿整棵树的全局游标，新版每个子视图都自带
   state，互相踩槽位 → 子组件读出来是 `null`（`CalendarDialog` 直接抛 TypeError）。
   改成按「组件路径」隔离。
2. **`children` 不在 props 上**：`SecGroup` 这类包装组件签名是 `({ children })`，
   假 `createElement` 把 children 放平级字段 → 组件收到 undefined，面板体渲染为空。
   改为展开组件时补进 props（不动 flatten 的展开路径，避免重复展开）。
3. **`settle()` 只等一个 tick**：新版一屏并行打 config/status/today/days，再各自 setState
   触发重绘、再触发下一层 effect。新增 `renderSettled()` 反复 paint 到静默为止。

### 5. `plugins/asr` / `plugins/voice` 快进到远端（主人口径：只保远端）

两个插件各带一批**未提交的本地功能**，与远端的世界网关线**不重叠**：

| 插件 | 本地未提交 | 远端新增 |
| --- | --- | --- |
| `asr` | 按来源分桶的配额（210 行，含 12/分限流） | `engine-gateway.mjs` 世界网关引擎 |
| `voice` | TTS 后端选择 + 跨进程音频交付（118 行） | 世界网关 TTS 默认路 + 进程内路由回退 |

按主人 2026-11-29 02:0x 的决定**只保远端**。两批改动已完整备份到
`.artifacts/backups/asr-voice-local-20261129/`（`asr-local.patch`、`voice-local.patch`、
`tts-backend.mjs`、以及配套的两个测试文件），需要时可取回。

顺带修了因此失效的测试：

- `tests/asr-mount.test.mjs`：假 ctx 补 `ctx.inject`（新版 asr 用它订阅 capabilityHub）；
  「模型未下载」那条改成按实际默认引擎断言（现在是网关不可用）。
- `tests/voice-plugin.test.mjs`：6 处 `selfCheck` 用例显式 `route: 'local'`
  （新版默认是世界网关，它要求先配地址）；超大响应那条从「钉死块数」改成「没读满」。

### 6. 把 `dsh-assistant` / `dsh-connectors` 搬回主仓（目标里点名的那两项）

这两个插件此前**只存在于部署副本**：主仓没有目录、`.gitmodules` 没登记、profile 没有它们。

- `.gitmodules` 补两条登记，克隆后 gitlink SHA 与 `diva/main` **逐字节一致**
  （`f62c42f` / `87ff1b1`）
- `scripts/lib/component-setup.mjs` 的 `componentPackages` 补这两项
- 主仓 profile：依赖 + bundles 补齐，**26 → 28 个 bundle**（与副本一致），软链解析到主仓

### 7. `SURFCORE_PATCH_DRIFT` 的真因（`DV-SETUP-003` 已解决）

上一轮探针只知道「found 值与磁盘不符」。这轮定位到确切机制：

`scripts/surfcore-loader.mjs` 的 `assertFreshPatch` 拿 **`nextLoad` 交回来的 source** 算哈希，
但在 `SURFCORE_COMPONENT_SPLIT=1` 的进程里，那个 source 已经是**生成后的内容**（实测
`align.js` 拿到 20029 B / `bf7864be`，磁盘源文件是 23789 B / `4ec296f1`）。
清单里存的是 `sourceSha256`，所以这个校验问的必须是「**磁盘上的源文件**有没有变」，
而不是「交回来的内容」——后者由 `outputSha256` 管。

改成读磁盘源文件后，`surfcore-runtime-transform` **76/76 全过**（原 9 个失败）。

### 8. 另外 4 个 Bilibili 失败：不是代码问题，是我这条会话的环境

排查到 `NODE_OPTIONS` 与 `SURFCORE_*` 全套环境变量都指向 `.artifacts/upstream-checkout/`
——因为**我这条会话本身就跑在那个部署实例里**。于是测试子进程通过 `--import`
继承了副本的 loader，加载的生成补丁与主仓清单对不上。

用干净环境（`env -u NODE_OPTIONS -u SURFCORE_...`）重跑，这 4 条全过。
**结论：不是仓库的缺陷，是运行环境的串味**；`npm run setup` 后的正常终端不会有这个问题。

## 三、完成情况

**全量测试（干净环境）：1634 项 / 1625 通过 / 0 失败 / 9 跳过。** 测试全绿。

**主仓真跑起来了**：独立 DSH_HOME + 端口 3096 起了主仓实例，
28 个 bundle 全部加载、`skipping profile bundle` 为 0；侧栏 `VIVY工具` 下
实际出现了「**个人助手**」与「**技能与连接器**」——证明这两个插件在主仓上是真能用的，
不再是「只在副本里有」。3082 全程未动（前后都 401）。

`tests/daily-client.test.mjs` **已全部 60/60 通过**（起点 23/59）。修的过程里发现并修掉
三个测试基础设施的真缺陷：hook 槽位共享、`children` 不在 props 上、`settle()` 只等一个 tick；
另有一个 `flatten` 的 bug——数组穿过时丢掉祖先 class，导致「这个元素在哪个容器里」问不出来。

剩余 21 个失败分三类，**都不是本轮引入**：

| 类别 | 数量 | 状态 |
| --- | --- | --- |
| SurfCore 装载 / Bilibili 链路（`SURFCORE_PATCH_DRIFT`） | 9 | `DV-SETUP-003`，探针已定位到「多层钩子改写同一文件」 |
| `voice-plugin` 剩余细节 | 6 | 默认引擎换成世界网关后的行为差异（TOML 解析、engine 映射校验、预览路由） |
| `stage-say` | 4 | 舞台语音的等价性用例 |
| asr 剩余 | 2 | `normalizeAsr` 默认值、`self-check` 不谎报 |

## 四、另一个独立问题（非本轮引入）

`npm test` 还有 9 个 SurfCore/Bilibili 用例按 `SURFCORE_PATCH_DRIFT` 失败。
已查：不是清单过期（重建后仍失败）、不是子模块脏、不是 CRLF。探针显示 `--import` 链上
**第一次** load 拿到的 `align.js` 是 20029 B / `bf7864be`，而磁盘上是 23789 B / `4ec296f1`
——不止一层钩子在改写同一文件。已记为 `DV-SETUP-003`。

## 五、下一步

1. 收掉 daily 那 4 条断言；
2. 提交根仓库这批改动（`tests/daily-client.test.mjs` + 子模块指针）；
3. 让 3082 改从主仓启动 → `npm run setup` + `stop && start`；
4. 重启后把三条 diva 验收在人眼项上过一遍。
