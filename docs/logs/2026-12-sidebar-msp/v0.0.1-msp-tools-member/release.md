# 发布：v0.0.1-msp-tools-member

## 改动清单

| 文件 | 改动 |
| --- | --- |
| `plugins/dsh-vivy-studio/sidebar-core.js` | `TOOL` 白名单加 `MSP`（+ 注释：成员按标签、位置按 `order`，排到工具之后的新面板要进白名单） |
| `tests/vivy-sidebar-core.test.mjs` | fixture 换成线上真实行序（补 `日常`/`个人助手`/`技能与连接器`/`MSP`）；+1 例钉「成员必须渲染在自己那块里」；两条断言改成真实工具清单 |
| `plugins/dsh-vivy-studio/verify-skin.mjs` | 探针加 `membersOnOwnSide` + 一条 check；工具/非工具正则各加 `MSP` |
| `plugins/dsh-vivy-studio/README.md` | 工具成员清单、维护规则、活体断言说明 |

## 接线与生效

- 不需要 `npm run setup`：profile 里 `dsh-vivy-studio` 是 `link:` 软链，指向本仓 `plugins/dsh-vivy-studio`。
- 生效路径：`index.js` 在**进程启动**时 `readFileSync` 读 `theme.css` 与 `sidebar-core.js`，
  由 `webServer.tapIndex` 注入页面 → **必须重启** `npm run stop && npm start`，然后 Ctrl+F5。
- 只改客户端注入的脚本与测试，不动 DSH 本体、Superagent、SurfCore、`patches/`、任何 `cordis.patch.yml`。

## 回滚

```
git -C plugins/dsh-vivy-studio checkout -- sidebar-core.js verify-skin.mjs README.md
git checkout -- tests/vivy-sidebar-core.test.mjs
npm run stop && npm start
```

回滚后的表现：`MSP` 回到「工具块里的一行、却归心核」，收 `工具` 时独立一行、收 `心核` 时无故消失。

## 提交建议

一次提交，英文 Conventional Commit：

```
fix(vivy-studio): file MSP under VIVY工具 so a shut group takes it
```

按 `AGENTS.md` §6 未自动提交；根仓与 `plugins/dsh-vivy-studio` 是**两个** git 仓，
两边各一次提交、别把无关指针带进去。
