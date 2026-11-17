# 发布与取舍

## 当前基线

- DSH 固定为 `dsh-v0.2.2-rc.3`，Superagent pin 与 `origin/main` 一致。
- SurfCore 基于 `vivy-dsh/surfcore` v0.8.9，根仓 pin `feat/surfcore-fork-wip-20261117` 的 `7dc388860bd0952f8647638c15e1bc10e03bdd41`；未改 fork `main`、未打 tag、未发布。
- `dsh-oil-ui` 作为第三方 submodule 位于 `third-party/dsh-oil-ui`，固定 `v0.4.13`；`dsh-context` 固定 `v0.83.1`。

## 实施方案与取舍

最简方案是让 third-party inspector 解析每个插件声明的 `dependencies`，在有依赖或构建产物缺失时运行其冻结锁文件安装；只有入口文件缺失或用户显式指定 `--build` 时才构建。主 `npm run setup` 在本地组件完成后调用 `setup-third-party`，让快速开始承诺与实际注册一致。这样既修复已有构建文件但 `node_modules` 丢失时的启动失败，也让干净检出只需 `npm run setup && npm start`。

备选方案是每次启动或每次 setup 都强制对第三方插件 `pnpm install`。这会重复解析/触碰依赖并拉长 setup；当前只在缺依赖或缺构建文件时安装，既可检测 `yaml` 这类运行依赖缺失，也保留增量 setup。

SurfCore 记忆隔离继续由根 `scripts/lib/surfcore-*` 的锚点补丁及独立 memory 服务实现；不在根仓复制 SurfCore 行为实现。会话键无效、mapping 不唯一或 memory 服务不可达时拒绝注入，使用同一会话键复用对应记录。

## 验收边界

- 本机启动通过：`superagent-local` 的 runtime / SurfCore / voice 等健康状态 ready，错误为空；油-ui 依赖导入错误已修复。
- 根测试通过：1425 pass / 0 fail / 2 skip；Continual Harness 与 Laputa 对 DSH rc.3 的测试分别 689 / 281 项通过。
- SurfCore release manifest 与当前 fork HEAD 不一致，audit 报 27 项差异。该问题只影响 fork 更新包的 `verify-ref HEAD`，不阻断本机源码启动；发布 fork 更新前需要刷新 manifest 并将修复随 fork 分支提交。
- macOS 没有 `chcp` 和 Windows PowerShell；对应两个 SurfCore audit 脚本需 Windows runner 验证。本轮没有修改或提交 `plugins/surfcore`，也没有提交根仓。
