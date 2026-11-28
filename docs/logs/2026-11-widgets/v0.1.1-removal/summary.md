# 2026-11-29 删除小组件（改走 PENS）

主人 2026-11-29 04:5x：「我希望直接删除掉小组件这个东西。因为后面决定要 def 到 pens 系统，所以 diva 内置不做了。」

## 一、决定与取舍

**最简方案**：真删 —— 目录、接线、白名单、测试一起走。
**备选**：只把插件 `enabled: false` 关掉。
**依据**：主人的理由是「不内置了」，不是「暂时坏了」。禁用的插件仍是 dead code：
还在 .gitmodules、还在 bundle 列表、还在工具白名单里，下次有人翻到就会「顺手接回去」，
而那正好会推翻这次的决定。所以按删除做，但**代码本身不销毁**（见下）。

## 二、怎么删的（可回滚）

仓库红线要求删除可回滚，而 `dsh-widgets` 的远端当前**不可达**（`git ls-remote` 需要凭据，
在本会话里拿不到），所以没有用 `git rm -rf` 直接销毁，而是**移入隔离区**：

```
.artifacts/quarantine-20261129/dsh-widgets/     ← 完整仓库，含 git 历史，HEAD aa68dff，工作区 0 项改动
.artifacts/quarantine-20261129/tests/           ← widgets-{client,store,api}.test.mjs 三个测试
.artifacts/backups/dsh-widgets-removal-20261129/ ← gitmodules.bak + 引用点清单
```

要恢复：把目录移回 `plugins/`，把 `.gitmodules` 那段加回，再跑 `npm run setup:components`。

## 三、改了哪些地方（8 处）

| 位置 | 改动 |
| --- | --- |
| `plugins/dsh-widgets/` | 整个子模块移入隔离区 |
| `.gitmodules` | 删掉 `[submodule "plugins/dsh-widgets"]`（子模块 29 → 28） |
| `scripts/lib/component-setup.mjs` | `componentPackages` 去掉 `dsh-widgets` 一项 |
| profile | `dependencies` 与 `bundles` 各去掉一条，**28 → 27 个 bundle** |
| `plugins/dsh-vivy-studio/sidebar-core.js` | `TOOL` 白名单去掉 `小组件｜widgets` |
| `plugins/dsh-vivy-studio/verify-skin.mjs` | 四处工具组正则换成 个人助手／技能与连接器 |
| `tests/vivy-sidebar-core.test.mjs` | 「小组件必须是工具」翻成「**不许**留在白名单里」 |
| `plugins/dsh-daily/client.js` | 一处失准的段落标题（`useReact` 从来不是小组件） |

`sidebar-core.js` 里留了一段注释说明「为什么这里没有小组件了」，指向 2026-11-29 的决定——
删掉标签但不留缘由，下一个人只会当成漏写。

## 四、验证

- **全量测试（干净环境）：1590 项 / 1581 通过 / 0 失败 / 9 跳过。**
  比删除前少 44 项，正是被移除的三个 widgets 测试套件；其余全绿。
- **侧栏套件**：`vivy-sidebar-core` + `vivy-skin-css` 31/31。
- **真机验证**：独立实例 3095（独立 DSH_HOME、干净环境变量），27 bundle 全部加载、
  `skipping profile bundle` 为 0；真 Chrome 截图确认侧栏 `VIVY工具` 下只剩
  「个人助手 / 技能与连接器 / 上下文洞察」，**没有小组件**，无控制台错误、无横向溢出。
  3082 全程未动（前后都 401），验证后实例已停、临时截图已删。

## 五、留给下一步的事

1. 3082 仍在跑旧代码，需要 `npm run stop && npm start` 才会看到侧栏变化；
2. 小组件的能力**没有丢**，它要作为 PENS 的一个「面」重新进来——
   参考 `docs/research/pen-two-channel-standard.md` 里已记的渠道分界与
   「声明了给不了的 surfaces 就拒绝装载而非降级」那条；
3. `DV-UI-024`（小组件板）条目标为已撤销，而不是 done。
