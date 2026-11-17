# 发布：v0.0.3-panel-entry-drift

## 生效方式

分组脚本与皮肤样式由 `dsh-vivy-studio` 的 `webServer.tapIndex` 在**进程启动时**读进内存后再注入首页，
改文件不会热更，必须重启面板进程：

```
npm run stop
npm start
```

（也可 `node scripts/vivy-dsh.mjs restart`；`npm` 只是包一层。）重启后浏览器硬刷新一次。

## 影响范围

- 只改 `plugins/dsh-vivy-studio/`（`sidebar-core.js`、`theme.css`、`verify-skin.mjs`、`README.md`）与两个根测试文件。
- 不涉及 DSH 本体、Superagent、SurfCore、`patches/`、`cordis.patch.yml`，不需要重跑 `npm run setup`。
- 无新依赖、无配置项、无数据迁移；`localStorage` 的两个分组键（`dsh.vivy.sidebar.{core,tools}.v1`）不变，升级后开合状态照旧。

## 回滚

```
git checkout -- plugins/dsh-vivy-studio tests/vivy-sidebar-core.test.mjs tests/vivy-skin-css.test.mjs
```

然后同样重启面板进程。回滚后侧边栏回到「两个分组头消失、面板平铺」的状态（即本次事故的现象），
在 DSH 保持 0.2.2-rc.3 的前提下不要停在这里。

## 兼容性

行识别同时接受 `0.2.1` 的裸 `button.panelRow` 与 `0.2.2` 的 `div.panelEntry > button.panelRow`，
所以这次改动不锁死在当前上游版本；head 几何通过 `--dsh-sidebar-*` 自定义属性取 shell 的值，
fallback 是当前值。

## 提交

未提交。建议 `fix(ui): follow the panelEntry wrapper the shell now renders`。
