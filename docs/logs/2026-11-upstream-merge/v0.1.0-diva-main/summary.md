# v0.1.0 补齐上游 diva/main 未合并内容

- 状态：已交付（合并已提交；3 个新插件要重启后才会注册）
- 范围：根仓库的 13 处冲突、7 个本地上游仓的指针、3 个新子模块、AGENTS.md 计数
- 验证：根全量 `npm test` 1601 / 1592 通过 / 0 失败 / 9 跳过（exit 0）；capability-hub 49/49、dsh-evolution 32/32、memory+mempalace+laputa 442/442、third-party-setup 16/16、live2d 65/65（2 条缺资产跳过）
- 未验证：重启后的真面板；三个新插件的入口观感；子模块内自有构建产物未重跑
- 下一步：`npm run stop && npm start`
- 回滚：`git reset --hard backup/pre-merge-diva-20261118`（合并前分支），子模块按 `git submodule update --init`

## 改了什么

1. 把上游 `diva/main` 的 13 个提交并入本地 `main`。两条线都从 `a431930` 分叉、各自往前走——本地 6 个（DSH rc.3、SurfCore fork、genui、开发循环），上游 13 个（4 个新插件、user-plugins 层、世界网关与记忆空间接线、Autodream 拆除）。部署只跟了本地那条线，所以上游独有的东西整体缺席。
2. 13 处冲突的处理原则是「两边的能力都在」：`dev.mjs` 保留本地 preflight 与 pid 记录，同时接上游的代理环境与 Windows esbuild 预载；`third-party.mjs` 用上游的 `satisfiesRange`，并补上空格分隔的 AND 求值；`pins.json` 三家齐全；TODOLIST 里与上游撞号的本土条目改号。
3. `dsh-vivy-studio` 的本地 `08ae511` 与上游 `2157f84` 是同一棵树（重复实现），因此把本地 `panelEntry` 修复重放到上游提交上，而不是让两边并存。
4. 子模块升到上游指针；本地未提交的 voice / laputa / continual-harness / stage-app 改动用 stash→ff→pop 保住。三个新子模块 `--init` 检出。
5. DSH / Superagent / SurfCore 三个上游仓的指针保持本地更新的提交，没有跟着上游回退到更旧的版本。
6. 技能副本补齐：上游新增的 `skills/card-guide` 之前从未安装，`diva-dream` 的已安装副本也落后于仓库。三个项目技能按 `installProjectSkill` 重新安装，现与仓库逐字节一致。

## 影响面

- 用户可见：重启后多出 dsh-see-now / dsh-superagent-reset / dsh-ui-scope 三个插件；Autodream 自动堆积请求的问题消失（`startDreamOnce` 已被上游删除，改成 `startDreamSchedule`）。
- 依赖方：`inspectThirdPartyPlugin` 的 `releases`/`range` 语义按上游走，`satisfiesDshRange` 已移除——外部若有人直接 import 它需要改用 `satisfiesRange`。
- 重启要求：插件与 DSH 都是常驻进程，改了必须重启才生效。

## 未验证

- 三个新插件在真面板里的入口与观感：注册需要停面板，而面板正是当前会话本身，不在本轮擅自停服。
- 各子模块内部的自有构建产物（如 dsh-daily 的 `lib/`）没有在本机重跑，只跑了各自的测试与根接线。
- Windows 上 esbuild 预载与 PowerShell 配方仍未实机验证（既有债务，非本轮引入）。
