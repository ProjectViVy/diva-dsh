# 人眼验收清单

前提：主人执行 `npm run stop && npm start`，然后浏览器 Ctrl+F5。

3082 现在跑的是**合并前**的进程，所以下面每一项在重启前都可能看不到变化。

## A. 侧栏：`相遇` 已退场

- [ ] 左栏不再出现 `相遇` 这一行。
- [ ] 至少展开一次侧栏、再收起一次，确认没有留下一个空的 `相遇` 折叠位。
- [ ] 收起态（rail）下，心核 / 工具两个文件夹仍能点开、仍能在右侧出卡。
      —— 这一项是防回归：`KEEP` 白名单动了，别让 rail 分组跟着坏。
- [ ] 宽版下 `插件` / `日常` / `更多` 三行仍在原位置，未被折进任何分组。

## B. 没有死 bundle

- [ ] `npm start` 的输出里不含 `skipping profile bundle`。
- [ ] 不出现 `dsh-live2d` 相关的加载失败或 404。
- [ ] `npm run status` 的 bundle 数与设置页「已安装插件」数量一致。

## C. 悄悄话倒序（对应 `ef17bc0`）

- [ ] 打开日常 → 悄悄话页，至少有两三条记录时，最新的排最上面。
- [ ] 连续触发两条后刷新，顺序仍是新的在上。
      —— 改的是装配透传时钟，真机上不容易看出差别，主要靠 `assistant-whisper` 19 例回归兜底。

## D. 后台简报搜索（对应 `background-search.js` 修复）

- [ ] 触发一次日报生成，确认没有报 `WEB_PROVIDER_CREDENTIAL_MISSING` 或 `Cannot read properties of undefined`。
- [ ] 若当前是登出状态，应该走 API Key 或明确提示缺凭据，而不是崩。

## E. 皮肤（对应 `53985da`）

- [ ] 任意插件面板（记忆宫殿 / 人格 / 进化 / 记忆卡片 / 我看到了）顶栏跟随当前皮肤，不再是固定冷蓝。
- [ ] 切到 diva 皮肤后，上述顶栏是暖色，不是 `#ebeff8` 那种冷蓝。
- [ ] SurfCore 面板顶栏同位置也是暖色。

## F. 这次多半验不到的（如实标注）

- **PENS 里的舞台**：`apps/stage-app` 仍是 39 文件旧快照，不含本轮这批新代码，启动不了是预期的（缺 Cubism Core 与模型）。
- **`dsh-vivy-studio` 的 rail 改动**：推在 `feat/sidebar-panel-entry-on-upstream` 分支，主仓 gitlink 指向该分支的 `5668d15`，本轮只加了 `相遇` 移除那一笔。
