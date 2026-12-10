# 验收：合并结果（仓级）

> 用户视角：这轮只验收「仓对不对」。真机 UI 不在本轮——它要求重启宿主，见文末指向。

## 前置

- 本机工作区 `/Users/mastwet-macmini/Desktop/dsh-superagent-template`
- 远端写权限可用（本轮已实际推送成功）
- 不需要重启宿主、不需要 `npm run setup`

## 步骤

1. 五个仓的 `main` head 与远端一致
   - 命令：
     ```bash
     git ls-remote --heads diva main
     for p in plugins/dsh-daily plugins/dsh-assistant plugins/dsh-vivy-studio plugins/dsh-skin-manager; do
       git -C "$p" ls-remote --heads origin main
     done
     ```
   - 预期：根仓 = 本地 `git rev-parse main`；四个子仓分别 = `00cc214` / `0998271` / `cf8bf0d` / `1161f69`
   - 实测：<留空，验收时填>

2. 工作区干净度
   - 命令：`git status --short`
   - 预期：只有 ` M plugins/surfcore`（主人自己的 fork 清理，按约定不碰）
   - 实测：<留空>

3. 没有冲突标记残留
   - 命令：`grep -rn '^<<<<<<<\|^>>>>>>>' --include='*.md' --include='*.mjs' --include='*.js' . | grep -v node_modules | grep -v '\.artifacts'`
   - 预期：无输出
   - 实测：<留空>

4. TODOLIST 结构完好
   - 命令：
     ```bash
     grep -c '^## ' TODOLIST.md            # 6 个段
     grep -cE '^- \[[ x]\] \*\*DV-' TODOLIST.md
     ```
   - 预期：6 个段；各段条目数见 `verification.md` §4 的终态数字（`## NOW` 58 / `## 活跃` 59 / `## L0 决策闸门` 21 / `## L0 可靠性债务` 1 / `## Archive Index` 12）
   - 实测：<留空>

5. 门禁与定向套件
   - 命令：
     ```bash
     node --test tests/vivy-module-standard.test.mjs
     node --test tests/superagent-router-overlay.test.mjs tests/new-panel.test.mjs \
       tests/vivy-sidebar-core.test.mjs tests/skin-manager-appearance.test.mjs \
       tests/component-setup.test.mjs tests/daydream-badge.test.mjs
     ```
   - 预期：10/10 与 63/63，`fail 0`
   - 实测：<留空>

6. 全量测试无回归
   - 命令：`npm test`
   - 预期：**2239 项 / 2187 过 / 45 失败 / 7 跳过**；失败集合与合并前基线逐条同名（SurfCore 退役线的既有债）
   - 实测：<留空>

## 不通过时怎么反馈

把哪一步失败、完整命令输出贴回来。特别注意：

- **子仓 head 对不上** → 先看是不是又有人推了新提交；`git -C <path> fetch origin` 后重跑该步，不要直接 force。
- **`npm test` 失败数超过 45 或出现新名字** → 说明是合并引入的回归，把新增的那几条贴回来，别当成既有债。
- **工作区多出手改文件** → 先 `git status` 看清楚，别 `git checkout .`（会丢掉 submodule 指针变更）。

## 真机 UI 验收（本轮之外，需重启）

本轮**不覆盖**这些，它们要主人重启后按各自清单走：

- `docs/logs/2026-12-superagent-delegation/v0.0.1-router-overlay/acceptance.md` — A1–A6（派工）
- `docs/logs/2026-12-daily-about-life/v0.0.1-about-life/acceptance.md` — A1–C12，以及 `v0.0.2-about-switch/`
- `docs/logs/2026-12-daily-chat-tidy/v0.0.1-bubble-typography/acceptance.md` — A1–A4 / B1–B5 / C1–C4
- `docs/logs/2026-12-daily-typing-bubble/v0.0.1-typing-dots/acceptance.md`
- `docs/logs/2026-12-a-chu-skin/v0.0.1-skin/acceptance.md`
- `docs/logs/2026-12-daily-visual-unify/v0.0.1-skin-bridge/acceptance.md`
