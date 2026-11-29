# 发布记录 v0.13.0

- 是否发布：否（等主人看过效果再说提交）
- 不发布原因：改的是已在本机运行的插件，服务端已热加载生效；按仓库规矩「用户说提交才提交」。

## 发布步骤

1. 无需重启服务：`plugins/dsh-daily/client.js` 由宿主按 `rev` 热加载（本轮实测 rev 已变、内容已新）。
2. 浏览器普通刷新即可（插件 JS 走 `rev` 查询参数，正常刷新就会换）。
3. 若确实要按标准流程走一遍：`npm run stop && npm start`。

## 发布后必做

- 需要重启的进程：**无**（只有改了宿主侧 `plugins/dsh-daily/index.js` 或 package 依赖才需要）。
- 用户可见的变化：日常左栏输入条聚焦时只剩一层边框，且从珊瑚红改成墨灰发丝线 + 中性淡光。
- 需要回头核对的信号：
  - 聚焦时输入条内部**不应**再出现 `outline:2px solid` 那条线（旧版外层红、内层红）；
  - 空闲态边框仍是淡灰 `--dl-rule`；
  - 按钮/页签的键盘焦点框**仍在**（那一条通用规则本轮没动）；
  - 控制台无 `SyntaxError`（本轮中途曾因注释里的反引号截断模板字符串，已修并复测）。

## 回滚

```bash
git checkout -- plugins/dsh-daily/client.js tests/daily-client.test.mjs
```

或手工把 `.dl-composer-pill:focus-within` 恢复成
`border-color:var(--dl-accent);box-shadow:0 0 0 3px rgb(228 96 62/.14)`，
并删掉 `.dl-composer-pill .dl-input:focus-visible{outline:none}`。
