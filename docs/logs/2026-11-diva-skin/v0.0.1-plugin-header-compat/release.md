# release — diva 插件顶部栏兼容

## 改动清单

| 文件 | 改动 |
| --- | --- |
| `plugins/memory/src/client.js` | `.mp-head` 渐变、`.mp-chip.info` 描边/底色、输入框聚焦环改为从 `--mp-brand` 派生 |
| `plugins/dsh-mempalace/src/client.js` | 同上，前缀 `--mz-` |
| `plugins/dsh-evolution/src/client.js` | 同上，前缀 `--evo-` |
| `plugins/dsh-laputa/src/client.js` | 同上，前缀 `--lp-`（含 `.lp-file.on` / `.lp-history-row.on` / `.lp-textarea:focus`） |
| `plugins/dsh-see-now/client.js` | `.snv-head` 渐变，前缀 `--snv-` |
| `scripts/lib/surfcore-panel.mjs` | `panelShellCss` 里给 `.surfcore-panel .qbw-head` 加品牌派生的渐变覆盖 |
| `plugins/dsh-vivy-studio/theme.css` | diva 规则下把 `.lc-ov-page` 的 `--lc-canvas` 指回 `var(--dsw-alias-bg-base)` |

生成产物（不入库）：`.artifacts/surfcore-adapter/bundle/surfcore-panel.client.js` 已重新生成。

## 部署

```sh
npm run stop && npm start
```

需要重启：`theme.css` 与 SurfCore 适配器在进程启动时读取/生成。五个插件自己的 `client.js` 刷新即可见。

## 提交建议

五个插件是独立 git 仓（`vivy-dsh/dsh-local-memory`、`dsh-mempalace`、`dsh-evolution`、`dsh-laputa`、`dsh-see-now`），
各自一个 `fix:` 提交；根仓库一个 `fix:` 提交带上 `scripts/lib/surfcore-panel.mjs`、
`plugins/dsh-vivy-studio/theme.css`（子模块指针）、`TODOLIST.md` 与本日志目录。
**本轮未提交**，等主人确认观感后再提交。

注意：`plugins/memory` 与 `plugins/dsh-laputa` 工作区在本次改动之前就已有别处的未提交修改
（`memory`: `src/card-engine.mjs` 等 4 个；`laputa`: `package.json`、`pnpm-lock.yaml`）。
提交时只 stage 本次的 `src/client.js`，不要把那些一起带上。
