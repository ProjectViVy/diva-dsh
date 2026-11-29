# 发布记录 v0.1.0

- 是否发布：是（推送到 `ProjectViVy/pens` 的 `main`）
- 不发布原因：—

## 发布步骤

1. `cd .workspace/pens`（本地 clone，位于 `.workspace/`，不入 diva-dsh 仓库）
2. `git subtree add --prefix=apps/stage-app C:/Users/Administrator/Desktop/diva-dsh/stage-app main -m "feat: import stage-app as the first application"`
3. 改 `README.md`、`docs/DECISIONS.md`，`commit -m "docs: record the stage application migration (D-007)"`
4. `git -c credential.helper=manager push origin main`

## 发布后必做

- 需要重启的进程：无（diva-dsh 侧一行行为都没改）
- 用户可见的变化：GitHub 上 pens 多了 `apps/stage-app/`；README 与 DECISIONS 多了迁移说明
- 需要回头核对的信号：
  - 远端 `main` = `4bcfa7e`（`git ls-remote origin main`）
  - 之后第一次在 `apps/stage-app` 里跑 `npm start` 时，确认缺 Cubism Core 的报错与源仓一致（本机当前没有该文件）
  - 源仓 `vivy-dsh/dsh-stage-app` 仍是仓库指针的实际来源：diva-dsh 的 `.gitmodules` 未改，双份期间改一边不会同步
