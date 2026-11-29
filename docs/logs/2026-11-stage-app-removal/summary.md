# 收敛成一条 main，并把 stage-app 退出本仓

- 状态：已交付（`bce4db3` 已推送；本地 / `diva` / `origin` 三个 `main` 同点）
- 主人原话：2026-11-29 08:0x「最近的修改 push 一下吧，最近应该是切换了上游 main 唯一真源」→「能不能统一到唯一的那条线上面去。然后 stage-app 太老了，需要拆线掉，并进入 pens 系统」
- 口径：「PENS 已经有完整设计，你只需要完全移除接线即可」

## 一、为什么「已经修复了」这个说法只对了一半

`DV-SYNC-001` 修的是**运行时**：3082 的进程 cwd 从 `.artifacts/upstream-checkout/` 搬到了主仓（本轮复核仍是 `PID 29346`、cwd 为主仓、指向副本的打开文件 0）。

但**分支线没动**：

```
main 独有 17 个提交   diva/main 独有 8 个提交
git push --dry-run diva main → 已被拒（non-fast-forward）
```

所以「上游 main 是唯一真源」在那之前只是一句话。本轮把它做实。

## 二、diva/main 到底有什么主仓没有

那 8 个提交不是 DSH 上游更新，是**另一条工作线**：

| 缺什么 | 数量 | 后果 |
| --- | --- | --- |
| `tests/*.test.mjs` | 25 个 | `dsh-assistant`/`dsh-connectors` 的源码在主仓、**测试一条没有**——无覆盖运行 |
| `scripts/*.mjs` | 9 个 | `setup-dsh-assistant`、`lib/isolated-host`、`lib/dev-processes` 等 |
| `docs/design/diva-daily-ui/` | 95 件 | 日间工作台的设计稿与预览 |
| `review/live/` | 127 张 | 实机 UI 截图 |
| `docs/logs/2026-11-{pens,assist,connectors,runtime}/` | ~235 份 | 交付记录 |

## 三、合并：11 处冲突，逐个按证据判

| 文件 | 取哪边 | 依据 |
| --- | --- | --- |
| `tests/daily-client.test.mjs` | 本地 | diva 版 195 例对现插件**红 94**；本地 60 例全过。diva 测的是 `cadd9dc` 的旧界面 |
| `tests/asr-service.test.mjs` | diva | diva 多 4 条网关回退用例；本地只是用注释绕过了同一问题 |
| `tests/asr-http.test.mjs`、`asr-store-audio.test.mjs` | diva | `store.mjs` 实测默认引擎就是 `gateway`，diva 的断言才对 |
| `tests/voice-plugin.test.mjs` | 本地 | 两版等价；本地在 fixture 外逐例显式传 `route:'local'`，改动更小 |
| `tests/vivy-sidebar-core.test.mjs` | 本地 | 两边全过，但本地 20 例 vs diva 8 例 |
| `scripts/lib/component-setup.mjs` | 本地 | 唯一差异是本地那 2 行注释，代码逐字相同 |
| `scripts/dev.mjs` | 并集 | 用本地的跨平台结构，**移植** diva 的就绪判定 |
| `README.md`、`TODOLIST.md` | 都留 | 两边补的是不同东西（本地 `setup:third-party` 命令、diva 个人助手段落） |

`dev.mjs` 的移植点是这轮唯一的架构取舍：本地靠 watcher 打印 `dev-web: watching` 就起服务，但那只代表 chokidar 句柄活了，`dist` 可能还写一半；diva 要求**首次 Vite 构建成功**才起。取 diva 的判定，保留本地的 `createDevPlan`/`preflight`/`runLoop` 结构。

## 四、四个 gitlink 全部保留本地

diva/main 指向的都是**更旧**的子模块：

| 子模块 | 本地 | diva/main | 事实 |
| --- | --- | --- | --- |
| `deepseek-harness` | `9c2670d` = **rc.5**（11-18） | `b830ec9` = rc.1（10-29） | 跟过去是降级 |
| `plugins/dsh-daily` | `694716f`（远端 +2 本地提交） | `cadd9dc` | 本地更新 |
| `plugins/dsh-vivy-studio` | `5668d15`（rail 文件夹，独有 4） | `b7cd3a6` | 本地更新 |
| `plugins/surfcore` | `7dc3888`（fork，**领先 11**） | `59ec306` | 本地更新 |

合并后逐条核对暂存区，七个 gitlink 与 `HEAD` 完全一致，diva 一个都没采纳回退。

## 五、合并暴露的两个真 bug

### 1. `user-insight.js`：macOS 上所有本地作用域都读不到

```js
for (let current = path; dirname(current) !== current; current = dirname(current)) {
  if ((await lstat(current)).isSymbolicLink()) throw new Error('Invalid directory scope')
}
```

祖先链里**任何**一个符号链接都判作用域非法。而 macOS 上 `/var` 本身就是 `/private/var` 的符号链接，临时目录正在它下面——于是 `desktop` 与 `workspace:*` 两个源全部 `throw`，异常又被 `tick` 的 `catch` 吞成「源不可达」，界面只显示读不到，日志里什么都没有。

在 Windows 上永远碰不到。**修法**：先 `realpath` 再判，比的是「解析后的路径是不是根目录」而不是「路径上有没有链接」。

复现证据：修复前该测试挂住 **897 秒**才被判失败（失败路径上的定时器没清），修复后 135 毫秒。

### 2. `background-search.js`：rc.5 上后台搜索必崩

DSH rc.5 把凭据选择搬进了 `auth.sources` 有序列表，provider 迭代它、命中第一个有值的就停。而插件还在递旧的扁平 `resolveAccountToken`/`resolveApiKey`，provider 读 `auth.sources` 读到 `undefined`，**发出请求之前**就抛。

更要紧的是**两个 provider 在 rc.5 里契约不同**：

- `web-search-deepseek`（Messages）：扁平 `resolveAccountToken` / `resolveApiKey` / `apiKeyEnv`
- `web-deepseek-api`（Search API）：`auth.sources[]`

统一成一种就会打崩另一种。现在按 provider 分别构造。另外 `api-key` 来源的 `key` 可以是字符串也可以是 `{resolve}`——用字符串会在用户已登录时也去读一次 key，改用惰性 `{resolve}`，与宿主行为一致。

## 六、stage-app 下架

### 先保住只在工作树里的东西

`stage-app` 的**已提交**版本停在 11-17（`828bf5c`），但工作树里有 **+5819 行**没提交的新功能：

```
src/vad.mjs 244    src/wav.mjs 220     src/hear-mailbox.mjs 58
src/say-mailbox.mjs 45   src/slot-mailbox.mjs 139
stage/mic.mjs 380  stage/mic-worklet.mjs 27  stage/interaction.mjs 357
tools/calibrate-zones.mjs 227  tools/scan-parts.mjs 211  ui/panel.mjs 933
外加 6 个已有文件的 +2978/-296
```

先提交并推到 `vivy-dsh/dsh-stage-app@7737bff`，两个仓再各打一份全历史 bundle 到 `.artifacts/backups/stage-app-removal-20261129-091255/`。**先保后退**，删之前东西已经在两个地方了。

### 再拆接线

| 移除 | 理由 |
| --- | --- |
| `stage-app` submodule + `.gitmodules` | 舞台本体 |
| `plugins/dsh-live2d` | 只服务那个 5462 端口的桥；舞台没了它无处可去，而它 manifest 带 `dsh.bundle`，留着 profile 里就有个死 bundle |
| `componentPackages` 的 `dsh-live2d` 行 | 同上 |
| `tests/{vad,stage-hear,live2d}.test.mjs` | 直接 import stage-app 源码；留着等于测一份快照而不是真正出货的东西 |
| 侧栏 `相遇` 白名单条目（`dsh-vivy-studio@f1436a1`） | 它唯一的成员没了，留着永远占一个空分组 |

## 七、一并修掉的一个时钟透传遗漏

`registerAssistantWhisper` 接受 `options.now` 却**从不往下传**，所以注入了时钟的宿主照样拿到真实 `Date.now`。同一毫秒内建的几条悄悄话 `createdAt` 全相同，倒序退化成按随机 id 排——契约写的「按 createdAt 倒序」因此不稳定。

发现它的用例本身也有缺陷：它走插件真实 `apply(ctx)`（真实时钟），却用 `tick(1000)` 推进一个插件根本读不到的本地变量。两边都修了：装配透传 `now`，用例改为等真实时钟并断言三条时间戳互不相同。

## 八、验证

```
npm test → 1765 项 / 1758 过 / 0 失败 / 7 跳过   （合并前基线 1590）
  local  main: bce4db3
  diva   main: bce4db3
  origin main: bce4db3
  rev-list --left-right --count main...diva/main   → 0  0
  rev-list --left-right --count main...origin/main → 0  0
```

测试数变化：1590 →（合并 diva）1867 →（退役 stage-app，删掉 3 个直连其源码的套件）1765。

## 九、未验证

- **3082 仍跑着合并前的进程**，本轮代码要 `npm run stop && npm start` 才载入。侧栏 `相遇` 退场、`dsh-live2d` 不再注册，都要重启后才看得见。
- `dsh-vivy-studio` 的改动推在 `feat/sidebar-panel-entry-on-upstream` 分支。该分支本就领先 `origin/main` 4 个提交（rail 文件夹那批），未合入 main 是既有状态，不是本轮引入。
- **PENS 仓里 `apps/stage-app` 仍是 39 文件旧快照**（`f5640a6`），不带本轮这批新代码。要同步得另做一次 subtree/快照更新——本轮口径是「只移除接线」，没动 pens。
- 舞台在 PENS 里从未真实启动过（缺 Cubism Core 与模型），与 `docs/logs/2026-11-pens/v0.1.0-stage-app-migration/` 记录一致。

## 十、回滚

- 根仓：`git revert bce4db3`（一并还回 submodule 指针与 `.gitmodules`），或把 `main` 指回 `6a96e26`（只撤销 stage-app 退役、保留合并）。
- 子仓：`dsh-vivy-studio` 回 `5668d15`；`dsh-assistant` 回 `f62c42f`。
- 被移除的两个 checkout 可从 `.artifacts/backups/stage-app-removal-20261129-091255/*.bundle` 完整还原（`git clone <bundle> <dir>`）；`vivy-dsh/dsh-stage-app` 远端也有全部历史。

## 十一、重启后发现的回归与修复（2026-11-29 19:1x–21:2x）

主人重启后，启动日志第一行就是：

```
dsh: skipping profile bundle "dsh-live2d": Error: dsh: cannot resolve profile bundle "dsh-live2d" ...
```

**这是我在第六节引入的回归**。旧进程的日志里 0 条，新进程 1 条。原因：我把 `plugins/dsh-live2d` 从主仓删了，也删了 `componentPackages` 条目，但 **profile 是独立装配的**——它的 `package.json`（依赖 + `dsh.profile.bundles`）、`pnpm-lock.yaml` 和 `node_modules` 软链里都还留着 `dsh-live2d`，指向已经不存在的目录。26 个 bundle 变成 25 个能加载 + 1 个每次跳过。

### 已修

| 位置 | 处理 |
| --- | --- |
| `profile/package.json` 依赖 | 移除，26 → 25 |
| `dsh.profile.bundles` | 移除，27 → 26 |
| `pnpm-lock.yaml` | `pnpm install --lockfile-only` 重生成，0 处残留 |
| `node_modules/dsh-live2d` 死链 | 删除 |

备份：`.artifacts/backups/profile-after-live2d-removal-20261129-191253.json`。

重启后验证：**`skipping profile bundle` 从 1 条变 0 条**，无报错，26 bundle 全加载。

### 根因是设计缺口，一并补上

`inspectComponents` 只回答「仓库声明了、profile 缺什么」，从不回答「profile 里有什么、仓库已经不要了」。所以**任何**插件的退役都会留下死条目，且启动只给一行看不出因果的 `skipping bundle`。

补齐三处：

1. `inspectComponents(profile, packages, { complete: true })` 新增返回 `stale`（依赖存在但目标目录已消失）。默认 `complete: false`，因为第三方与私有插件的调用方只查子集，不能把其他组件全判成多余。
2. `pruneProfileBundles(profile, names)` —— `dsh plugin remove` 转发给 pnpm，只管依赖/lockfile/软链，**管不到 `dsh.profile.bundles`**；这一半由我们自己改。
3. `scripts/setup-components.mjs` 在注册缺失组件之后执行修剪；`scripts/vivy-dsh.mjs` 启动预检发现 stale 时，直接点名组件并给出修复命令，而不是留一行 `skipping bundle` 让人猜。

单元测试用一个「目录已删、条目还在」的合成 profile 断言两个方向：`complete: true` 点名 `dsh-retired`，`complete: false` 不报；并断言修剪只动 bundle 列表、不碰其他依赖。

### 一个操作教训

修 profile 时我直接跑了 `npm run stop`，而**我自己就跑在 3082 里**——命令把自己的宿主停掉，会话当场中断，需要主人重新拉起。

正确顺序应是：先确认「我要停的进程里有没有我自己」，涉及服务重启的收尾交给主人，或者至少不在自己依赖该服务的会话里直接执行。这次主人手动重启了服务（PID 79804），profile 修改全部保留、未丢失。
