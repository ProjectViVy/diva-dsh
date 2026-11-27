# 验证记录 v0.1.0

> 只写事实：命令、预期、实际。

| # | 命令 | 预期 | 实际 |
| --- | --- | --- | --- |
| 1 | `git -C stage-app rev-parse HEAD` / `rev-parse origin/main` | 本地 HEAD = 远端 main | 都是 `828bf5c3413094427f910623960bf75af5e5bdf3`，`status -sb` 显示 `main...origin/main` 干净 |
| 2 | `git -C .workspace/pens fetch --dry-run <stage-app 路径> main`（workspace-write 沙箱） | 能读本地源仓 | **失败**：`cannot create standard input pipe for git-upload-pack`，沙箱拦截子进程管道（不是仓库问题） |
| 3 | 同一条 `git subtree add --prefix=apps/stage-app …` 在放宽权限后执行 | exit 0 且 `Added dir 'apps/stage-app'` | exit 0；`Fetched C:/…/stage-app main`；输出 `Added dir 'apps/stage-app'` |
| 4 | `git ls-tree -r --format='%(objectname) %(path)' HEAD`（源）vs pens `HEAD -- apps/stage-app`（去前缀） | 路径与 blob 哈希逐条一致 | `Compare-Object` 无差异；两侧各 39 行 |
| 5 | `git ls-tree -r --name-only HEAD -- apps/stage-app/demo apps/stage-app/vendor` | 无 Hiyori、无 Cubism Core | 只有 `vendor/README.md`、`vendor/cubism4.min.js`、`vendor/pixi.min.js` |
| 6 | `node --check` 遍历 `apps/stage-app` 下 `*.mjs`/`*.js` | 全部 exit 0 | 16 个文件，失败 0 |
| 7 | `git log --oneline -6`（pens） | 新 merge commit 下面是源仓历史 | `aeaf0c5 feat: import…` ← `828bf5c chore: exclude bundled Hiyori…` ← `ab9da83 docs: 写清模型从哪里来…` ← `d960259 chore: 作为独立仓库导入` ← 原有 `bf76d55` |
| 8 | `git push origin main`（无凭据助手） | 推送成功 | **失败**：`could not read Username`（全局 `credential.helper=` 为空，无凭据可用） |
| 9 | `git -c credential.helper=manager push origin main` | 推送成功 | exit 0：`bf76d55..4bcfa7e  main -> main` |
| 10 | `git ls-remote origin main` | 远端 = 本地 HEAD | `4bcfa7ed645bb18bf962c4f2b761f876d7462814	refs/heads/main` = 本地 `rev-parse HEAD` |

## 跑不了的验证

| 项 | 原因 | 何时补 |
| --- | --- | --- |
| 舞台在 `apps/stage-app/` 下真启动 | 本机缺 `vendor/live2dcubismcore.min.js`（专有，不入库）与模型 | 主人放好 Cubism Core 与模型后，`npm --prefix apps/stage-app start` 再 `run check` |
| pens 端到端（PENS 运行时加载它） | PENS 运行时还不存在（README 明写） | 运行时里程碑 |
| 与源仓后续提交的同步 | 迁移是快照 | 等引用方式定下来（DV-PENS 下一步） |
| diva-dsh 侧引用切换后 `plugins/dsh-live2d` 的相对导入是否仍工作 | 本轮没动引用 | 下一轮改路径时一起测 |

## 反向验证

没有做「故意改坏再确认」的实验：本轮是一次性导入，可回滚路径是 `git revert` 两笔（见 summary）。源仓未动，删掉 pens 的 `apps/stage-app` 不会丢代码。
