# 发布记录 v0.0.1

- 是否发布：否（内部插件，随 profile 的 `link:` 直接生效；不进 npm、不发版）
- 不发布原因：只改了 `dsh-daily` 的浏览器半边与其测试/文档；宿主代码与路由未动

## 发布步骤

1. 无需安装、无需重建：profile `superagent-local` 以 `link:` 指向 `plugins/dsh-daily`，浏览器加载的就是这份 `client.js`。
2. 在面板里 **Ctrl+F5 硬刷新**一次（不需要重启宿主）。

## 发布后必做

- 需要重启的进程：**没有**。宿主 `index.js`、`job.js`、`routes` 一行未改，因此不需要 `npm run stop && npm start`。
- 用户可见的变化：月历工具栏多出月/年四枚箭头；相邻月的灰格可点；「更早的记录」展开后多一行去月历的出口。
- 需要回头核对的信号：
  - 翻月时浏览器网络面板里出现新的 `GET /dsh-daily/api/days?month=<目标月>`，且返回 200；
  - 月历标题与请求里的月份一致；
  - 选中过去日期后出现 `GET /dsh-daily/api/today?date=<那一天>`；
  - 页面 console 无报错（尤其没有 `CalDialog` / `slice` 相关异常）。
- 回滚：`git -C plugins/dsh-daily checkout -- client.js README.md`，再硬刷新；`tests/daily-client.test.mjs` 的 5 条新用例可一并撤（或保留，删掉实现后会红，属于预期）。
