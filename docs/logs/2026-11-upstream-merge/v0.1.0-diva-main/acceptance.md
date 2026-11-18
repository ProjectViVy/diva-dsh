# v0.1.0-diva-main 验收

## 必须满足（已满足）

1. **上游没有漏项**：`diva/main` 是 `main` 祖先；上游 13 个提交新增的文件逐个存在。
2. **两边的能力都还在**：本地 6 个提交的行为（DSH rc.3、SurfCore fork、genui 第三方安装、`just dev` 自检）
   未因合并丢失；上游 13 个提交的行为（4 个新插件、user-plugins 层、世界网关/记忆空间接线、Autodream 拆除）已到位。
3. **测试不倒退**：根全量 1601 项 0 失败；受影响插件各自复跑全绿。
4. **指针干净**：26 个 gitlink 与 `.gitmodules` 一致，每个指针与工作区实际 HEAD 一致。

## 留给主人的验收（需重启）

面板此刻跑的是合并前的代码，所以下面这些要在 `npm run stop && npm start` 之后看：

1. 面板多出三个入口：`只在此刻`（dsh-see-now）、`重置`（dsh-superagent-reset）、`范围`（dsh-ui-scope）。
   —— 名称以各插件 manifest 为准，这里只说明「应该多出三条」。
2. Autodream 不再堆积：重启后不应再出现新的
   `Use the diva-dream skill. Refine source evidence request …` 孤儿请求。
   原因是 `plugins/dsh-evolution` 升到 `f0d4e36` 后，`startDreamOnce`（每次启动发一条、没人消费）已被
   `startDreamSchedule` 取代。
3. `just dev` 仍能拒绝在面板运行时启动，并仍然记录 pid 让 `npm run stop` 生效。

## 明确不做

- 不擅自停掉 3082：那是主人当前正在用的会话。
- 不改上游三仓源码（`deepseek-harness/`、`superagent/`、`plugins/surfcore/`）。
- 不删除 Hiyori 资产相关规则；两条 live2d 用例改为缺资产时 skip，而不是把资产塞回仓库。
