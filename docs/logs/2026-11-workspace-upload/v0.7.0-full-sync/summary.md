# v0.7.0 全量同步：补建两个插件仓，工作区全量推上游

主人 2026-11-27 14:40：「和远端同步一下：如果没有创建仓库的，在 diva-dsh 里面建仓上传，然后全量 push 同步 github 进度。」
owner 在同一次问询里定了两件事：新仓建在 **vivy-dsh** 组织；未提交的改动**各自提交并 push**。

## 一句话结论

工作区里最后一个没有上游仓的东西（`plugins/dsh-assistant`、`plugins/dsh-connectors`）已在
**vivy-dsh** 下建仓并上传，7 个插件仓各 1 条 commit、根仓 4 条 commit，全部推完。
推送后 **27 个 submodule 的「本地有、上游没有」提交 = 0、脏工作区 = 0**，根仓 0 未推送提交；
远端 7 个仓的 `main` 头部与本地逐一对上。**没有跑测试套件**——本轮只动 git 状态，没改一行源码，
被提交的代码各自的验证结论仍以它们自己的日志为准。

## 上传前先核（结论：只有两处缺仓）

- 25 个既有 submodule 的远端仓**全部存在**（逐个 `GET /repos/<owner>/<name>` 核过），
  没有被删、没有改名，也没有指向不存在的地址。
- 真正**没有仓**的只有 `plugins/dsh-assistant`（24 文件）与 `plugins/dsh-connectors`（32 文件）：
  两个目录既不在根仓索引里、也不是独立 git 仓，只以未跟踪目录形式躺在 `plugins/` 下。
- 有未提交改动的：根仓 + `plugins/{asr,dsh-daily,dsh-laputa,dsh-vivy-studio,voice}` 共 6 个。
- 没有 `diva-dsh` 这个 GitHub 组织：`diva-dsh` 是根仓名（`ProjectViVy/diva-dsh`），
  自有插件仓的惯例归属是 `vivy-dsh`；因此新仓建在 `vivy-dsh`（owner 确认）。

## 上传了什么

### 新仓（本轮建仓）

| 仓 | commit | 内容 |
| --- | --- | --- |
| `vivy-dsh/dsh-assistant` | `f62c42f` `feat: add the personal assistant host half with scheduler, work, whisper, trace and dispatch` | 首提：24 文件，`index.js` + `dispatch/` + `scheduler/`（含 dsh/memory 两个适配器）+ `work/` + `whisper/` + `trace/` + `shared/` + `cordis.patch.yml` |
| `vivy-dsh/dsh-connectors` | `87ff1b1` `feat: add the skills and connectors panel with live skills management and a ported MCP engine` | 首提：32 文件，含 `mcp/engine/**`（搬自 `dsh-plugin-tool-management` v0.23.0，MIT，附 LICENSE）、`mcp/host.js`、技能管理、Gmail/Google 接线、`client.js` |

两个仓都是 **public**，与另外 21 个自有仓一致；包内没有凭据（`dsh-connectors/.gitignore` 已挡
`node_modules/`、`.artifacts/`、`.env*`、`*.tgz`；`google-client.json` 不在磁盘上，也没有被提交）。

### 插件仓（既有仓，补推送）

| 仓 | commit | 实质改动（忽略行尾差异） |
| --- | --- | --- |
| `dsh-local-asr` | `0cade69` `feat(asr): default to the world gateway engine and fall back to a ready local one` | 默认引擎改 `gateway`；网关不可用（`ASR_GATEWAY_*`）时回退到已就绪的本地引擎并留痕；缓存键带上引擎 id |
| `dsh-laputa` | `3a02a5a` `feat: expose onboarding readiness as a provided service` | `ctx.provide('laputaOnboarding', { ready() })`，供其他插件判断人格是否已初始化 |
| `dsh-vivy-studio` | `b7cd3a6` `fix(sidebar): keep the assistant and connectors panels under VIVY tools` | `TOOL` 白名单加「个人助手 / assistant」「技能与连接器 / connectors」 |
| `dsh-local-voice` | `c8076b6` `feat(voice): default synthesis to the world gateway with in-process routing and fallback` | 默认线路改 `dashscope` 且可进程内走 `capabilityHub`（地址可空）；网关健康快照 3 秒 TTL；失败回退本地并上报 `fallback`；面板显示「网关未就绪/已回退」 |
| `dsh-daily` | `cadd9dc` `feat: rebuild the daily workspace UI and add the assistant loop backend` | 客户端整套重写（13000+ 行的 UI 全量切换 + 任务删除）；新增 `job/sources/preference/background-search/briefing-worker/user-insight(-tool)` 七件 |

### 根仓

| commit | 内容 |
| --- | --- |
| `b871164` `docs: record the assistant loop, connectors MCP port and daily UI delivery logs` | 404 文件：`docs/logs/` 18 个交付目录、`docs/research/`、`docs/design/`、`docs/google-oauth-testing.md`、`README.md`、`TODOLIST.md`、`docs/architecture.md` |
| `8229dcc` `feat: wire the assistant plugin and add the assistant and connectors test suites` | 49 文件：5 个 `scripts/` 改动 + 9 个新脚本与 `scripts/lib/{dev-processes,isolated-host}.mjs`、`scripts/setup-dsh-assistant.mjs`；16 个测试改动 + 18 个新测试文件 |
| `3daaaad` `docs: add the live UI review screenshots for the daily workspace` | 68 张 `review/live/*`（含 report.json），TODOLIST 引用的证据图 |
| `0a911dd` `chore: add the assistant and connectors plugins as submodules` | `.gitmodules` 增两条（`plugins/dsh-assistant`、`plugins/dsh-connectors`）+ 两个 gitlink（mode `160000`）+ 5 个插件指针更新 |

根仓 `.gitignore` 未改；`user-plugins/` 仍按既有规则不入库。

## 刻意没提交的东西（留在工作区，未删）

- `probe-c1.png` / `probe-c2.png` / `probe-c3.png`：三轮探针截图，无引用。
- `tmp-e7-shots/`：E7 彩排的临时截屏（16 文件 / 640KB），目录名即临时。

这三处既不进 `docs/logs`、也不在任何交付记录里，按「不把临时产物当交付」留在原地；
主人要的话下一轮加进 `.gitignore` 或直接删（删前我会先 rename 到隔离目录）。
