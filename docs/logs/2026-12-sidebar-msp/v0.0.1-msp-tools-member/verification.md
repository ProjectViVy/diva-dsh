# 验证：v0.0.1-msp-tools-member

运行环境：Windows，工作区 `C:\Users\Administrator\Desktop\diva-dsh`，DSH 沙箱 `workspace-write`。

`node --test` 在这里不可用：测试运行器为每个文件 spawn 子进程，被沙箱拒为 `spawn EPERM`
（`\\.\pipe\LOCAL\…` 命名管道不允许）。因此下面用「直接执行测试文件」取证，这也正是本仓
`AGENTS.md` 记录过的替代路径。

## 1. 插件测试（直接执行，不经 runner）

```
node tests/vivy-sidebar-core.test.mjs   →  21 pass / 0 fail
node tests/vivy-skin-css.test.mjs       →  11 pass / 0 fail
node --check plugins/dsh-vivy-studio/sidebar-core.js
node --check plugins/dsh-vivy-studio/verify-skin.mjs
node --check tests/vivy-sidebar-core.test.mjs
```

基线：本轮之前同一文件 20 例（fixture 是旧行序，缺 `日常` / `个人助手` / `技能与连接器` / `MSP`）。
本轮 +1 例，并把两条既有断言改成真实工具成员清单。

## 2. 新用例确实能抓住这个 bug

把 `TOOL` 里的 `MSP` 临时去掉再跑（副本，跑完立刻还原）：

```
✖ a member never renders on the far side of the other group
  AssertionError: MSP is filed as core but renders behind VIVY工具
✖ rail: a folder opens one card beside it, listing only its own members
  actual ['SurfCore' … '我看到了', 'MSP']  (expected without MSP)
✖ rail: the other folder takes the card over instead of stacking a second one
  actual ['个人助手','技能与连接器','上下文洞察']  (expected with MSP)
```

还原后 21/21 全绿，`git -C plugins/dsh-vivy-studio diff --stat` 为 `13 ++++++`（1 行正则 + 注释），
`git diff --stat -- tests/vivy-sidebar-core.test.mjs` 为 `50 ++…`（46 增 4 删），
行尾均为 LF（无整文件 diff）。

## 3. 改动前：3082 真机（旧脚本仍在内存里）

用 cookie 桥（`.artifacts/sidebar-probe/redirect.mjs`，token 只在桥进程内存里）把真实 Chrome
带到已登录的 3082，逐态截图：

- `evidence/before-row-stranded.png`：基线，`MSP` 夹在 `上下文洞察` 与 `更多` 之间，
  视觉上是工具块的最后一行，实际归 `心核`；
- `evidence/before-tools-collapsed.png`：点 `VIVY工具` 收起后，三个工具行消失，
  `MSP` 单独留在表头下面 —— 主人说的「又独立一行」；
- `evidence/before-core-collapsed.png`：点 `VIVY心核` 收起后，`MSP` **跟着一起消失**，
  而工具行照开 —— 主人说的「msp 消失」。同一处分组错位，两种收法各露一面；
- 另测：点 MSP 行打开面板后等 30 秒，行不消失（排除「面板轮询把它弄没了」）；
  窄栏文件夹流程（收栏 → 工具文件夹 → 选成员 → 展开）也不丢行。

这三张图同时证明：MSP 的**注册**一直在（`cordis_inspect_query` client `Slots.listSubTree`
root=`sidebar.panellist` 显示 `dsh-msp` order 40 `active:true`），丢的是「行与分组的归属」，
不是插件掉了。

## 4. 改动后：真实 Chrome 跑真实脚本 + 真实 `theme.css`

fixture 由 `.artifacts/sidebar-probe/make-fixture.mjs` 从**当前源码**拼出：
线上真实行序（日常/插件/SurfCore/Superagent/自动化任务/记忆卡片/记忆宫殿/人格/进化/我看到了/
个人助手/技能与连接器/上下文洞察/MSP/更多）+ 真实 `theme.css` + 真实 `sidebar-core.js`，
只补外壳的行高与内边距。三态：

- `evidence/after-open.png`：MSP 在 `上下文洞察` 之下、`更多` 之上，缩进与工具成员一致；
- `evidence/after-tools-collapsed.png`：`VIVY工具` 收起 → 四个工具行（含 MSP）一起消失，
  没有孤行，`心核` 成员全部还在；
- `evidence/after-core-collapsed.png`：`VIVY心核` 收起 → 八个心核成员消失，
  MSP 与其它工具仍在、未受影响。

## 5. 没验的

- **端内真实像素**：3082 里跑的是启动时缓存的旧脚本（`index.js` 在 import 时 `readFileSync`），
  重启前看不到新行为；重启会终止本会话，留给主人按 `acceptance.md` 执行。
- **`verify-skin.mjs` 全量活体**（101+ 断言）：要 Playwright chromium 与运行中的面板；
  本轮只做了 `node --check` 与新字段的静态复核。
- **`npm test` 全量**：同上，沙箱拒绝 spawn；只跑了与本改动直接相关的两个测试文件。
- **窄栏文件夹卡片**里 MSP 的像素位置：本轮没有单独截，逻辑上跟着工具卡（rail 用例的
  `deepEqual` 已覆盖成员清单）。

## 宿主重启

按用户要求重启。默认等待期间旧进程仍占用端口，改用启动器的五秒停止超时重试。3082 的监听 PID 由 13328 变为 22308，runtime、assistant 与 SurfCore 均为 ready。Gmail 提示重新连接 Google 账号。MSP 左栏交互验收仍待刷新面板后进行。
