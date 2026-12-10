# 安装 / 移除 / 复现 · dsh-msp 0.5.0

## 影响面

只改 profile，不改本仓跟踪文件：

- `.artifacts/dsh-home/profiles/superagent-local/package.json`（`dependencies` + `dsh.profile.bundles`）
- 同目录 `pnpm-lock.yaml`、`node_modules/dsh-msp/`
- 运行时用户态（首次改开关才写）：`~/.dsh/dsh-msp/{notify,bindings,signals}.json`
- DSH 侧新增：四条 `/msp/*` 路由、工具 `msp_status` / `msp_call_wait` / `msp_a2a`、
  左栏一个 MSP 面板页；对端节点存在时再按节点生成 `msp_<node>_<tool>`、`msp_<node>_a2a_<skill>`

`.artifacts/` 不入库，所以本轮没有提交；`git status` 干净（未动 `scripts/`、`plugins/`、`third-party/`）。

## 安装（复现）

```pwsh
# 在 DSH 会话里
plugin_manager { action: "install_bundle", target: "dsh-msp@0.5.0" }
# 等价 CLI（本仓的 dsh 在 .artifacts 下，脚本里用 sourceRuntimeInvocation 包装）
# dsh plugin --profile superagent-local add dsh-msp@0.5.0
```

- 源：npm `dsh-msp@0.5.0`（MIT，零依赖，`lib/` 预编译；GitHub `msp-world/dsh-msp` 是这个版本的恢复仓）
- 不构建、不装依赖、不需要 pnpm workspace 里出现它（profile 自己的 workspace 只有 `.`）
- 生效：宿主半边立即；客户端面板需页面重载（不改则重启宿主）

## 固定版本 / 升级

- 现在钉的是 `0.5.0` 精确版；`install_bundle` 用 `dsh-msp@<version>` 再装一次即升级/降级
- 不要用 `github:msp-world/dsh-msp`（跟分支＝每个 commit 都算发布，见该仓 README 的提醒）
- 升级后按 `verification.md` 第 3–4 节复验；宿主行为变更要重启

## 移除（可回滚）

```pwsh
plugin_manager { action: "remove_bundle", target: "dsh-msp" }
# 等价：dsh plugin --profile superagent-local remove dsh-msp
```

- 移除后遗留在 `~/.dsh/dsh-msp/` 的用户态文件可以留着（下次装回来自动复用），也可以手工删
- 面板/工具在重启宿主后消失；`/msp/*` 路由随插件卸载一起摘掉

## 前提与已知边界

- DSH `0.2.1-rc.5`（本机），插件自身没声明 `engines.dsh` 或 `dsh.compatibility.dshReleases`，
  兼容性靠实跑；若将来 DSH 升级导致 `/msp/state` 500 或面板不注册，先查这一条
- 本机没有 `~/.msp/nodes`，插件对目录不存在是容忍的（`discovered: []`）；MSP 是
  「可达即可信」的局域网模型，没有认证，跨机使用前自己隔离
- 通知要真的弹，需要一个在线且宣告 `notify` 工具的节点；默认首选 `notchpeninsula`，不在线时插件自己找替代
