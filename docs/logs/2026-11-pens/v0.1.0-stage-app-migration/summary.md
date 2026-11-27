# v0.1.0 stage-app 迁入 PENS（立项后的第一步）

- 状态：已交付（`ProjectViVy/pens` main `4bcfa7e` 已推送）
- 范围：pens 仓的 `apps/stage-app/`（39 个文件）、`README.md`、`docs/DECISIONS.md`（新增 D-007）；diva-dsh 仓只动本日志与 `TODOLIST.md`
- 验证：源/导入 blob 哈希 39/39 一致；导入后 16 个 JS 文件 `node --check` 全过；`git ls-remote origin main` = `4bcfa7e`
- 未验证：PENS 运行时不存在，舞台在 pens 目录下**没有跑起来过**（缺 Cubism Core、缺模型）；diva-dsh 侧对 pens 的引用没改
- 下一步：主人拍板「diva-dsh 怎么引用 pens 目录」与「本机 dsh-live2d 类资源怎么清退」，再动 `stage-app` 子模块与 `plugins/dsh-live2d` 里的相对路径
- 回滚：pens 仓 `git revert 4bcfa7e aeaf0c5`（或把 main 指回 `bf76d55`）；源仓 `vivy-dsh/dsh-stage-app` 未动，历史完整

## 改了什么

1. **stage-app 整体迁入 pens 仓**，位置 `apps/stage-app/`。用 `git subtree add` 从本地源仓 `stage-app`（= `vivy-dsh/dsh-stage-app`，HEAD `828bf5c3`，与远端 main 一致）导入，**保留其 3 条提交历史**，再加一笔 `feat: import stage-app as the first application`（merge commit `aeaf0c5`）。
2. **目录布局选 `apps/<name>/`**：pens 尚无包格式约定（D-004 未定），`apps/` 是当前最省、可改名、可回滚的落点；将来若定成 `packages/`，一次 `git mv` 即可。
3. **不含专有资产**，与原仓 `.gitignore` 一致：`apps/stage-app/vendor/live2dcubismcore.min.js`、`apps/stage-app/demo/Hiyori/`、角色模型都没有进仓（导入后实测树里只有 `vendor/README.md`、`pixi.min.js`、`cubism4.min.js`）。
4. **pens 文档补两条事实**：README 的 Project status 改成「决策 + 仓库引导 + 首个应用源码」，新增 Applications 段；`docs/DECISIONS.md` 新增 **D-007**（舞台迁入、diva-dsh 将引用 pens、本机不再保存 dsh-live2d 类资源；后两条明确标注为方向而非已完成），并把「首个应用尚未选定」改成「Hermes/Codex 证明用的首个应用尚未选定」——避免把「仓里有个应用源码」说成「PENS 有可用应用」。

## 影响面

- 用户可见：GitHub 上 `ProjectViVy/pens` 多了 `apps/stage-app/` 与 D-007。
- diva-dsh：**零行为变化**。`stage-app/` 子模块（指向 `vivy-dsh/dsh-stage-app`）、`plugins/dsh-live2d` 的工具相对导入（`../../../stage-app/src/performance-rules.mjs`）都还在原处，宿主不需要重启。
- 依赖方：无。`vivy-dsh/dsh-stage-app` 仍是这两个消费方的实际来源，双份代码存在期间改一边不会同步到另一边——这是下一轮要收掉的分叉风险。

## 未验证

- **舞台在 pens 目录里从未启动过**：本机 `stage-app/vendor/` 缺 `live2dcubismcore.min.js`（专有，不入库），也没有把模型放进 `$DSH_HOME/live2d/models`；`cli.mjs start` 是否在 `apps/stage-app/` 下等价可用，没测。
- **两仓分叉风险未处理**：pens 的 `apps/stage-app` 是快照，源仓之后若有提交不会自动进来。
- **diva-dsh 引用方式未定**：submodule 指 pens、还是把 `stage-app` 子模块直接换成 pens 的子目录、还是 setup 时按路径解析，未拍板。

## 备注

- 迁移用 `git subtree add` 而不是普通复制：同一条命令里带上历史，`git log apps/stage-app/server.mjs` 能一路查回源仓，代价只是多个 merge commit。
- 舍取：没有在 pens 里写 `pen.json` 之类的包清单。PENS 的包格式（D-004）还没定，先造一个清单会变成「猜格式」，等包契约定了再补。
