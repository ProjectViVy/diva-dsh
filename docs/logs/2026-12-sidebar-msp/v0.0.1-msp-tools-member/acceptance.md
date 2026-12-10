# 验收：v0.0.1-msp-tools-member

前置：`npm run stop && npm start`（插件在启动时把 `sidebar-core.js` 读进内存，不重启看不到），
然后 Ctrl+F5 硬刷新面板。

1. **归位**：左栏 `VIVY工具` 下面是四行 —— `个人助手` / `技能与连接器` / `上下文洞察` / `MSP`，
   `MSP` 与前三行同缩进，不再单独贴着分组头。
2. **收得进去**：点 `VIVY工具` → 四行一起收起，表头下方**不留孤行**；再点一次，四行一起回来。
3. **不再无故消失**：点 `VIVY心核` 收起/展开 → `MSP` 与其它工具行保持原状，不跟着消失、不跟着回来。
4. **窄栏一致**：把左栏收到 56px → `VIVY工具` 文件夹的卡片里列出这四行；点 `MSP` 能进 MSP 面板；
   Esc / 点外面收起卡片。（这一条是既有行为，回归确认即可。）
5. **刷新后记忆**：两组的开合状态刷新后各自保持（`localStorage` 各一把 key，本次未动）。

过了 1–4 改 done；有任何一条不符，把当时的侧栏截图和「点的是哪个头、之前点过什么」写回
`TODOLIST.md` 的条目，不要凭猜改判据。

可选的完整活体验收（需要 Playwright chromium）：
`node plugins/dsh-vivy-studio/verify-skin.mjs` —— 本轮新增的
`groups: every member renders inside its own group block` 会直接指出错位成员。
