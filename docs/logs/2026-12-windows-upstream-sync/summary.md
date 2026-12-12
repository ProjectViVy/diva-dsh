# Windows Diva 上游同步

本地 `main` 快进到 `b180a32`，29 个子模块按该提交的指针检出。该版本已合入本地检查点，注册了 Heartflow、SurfChannel 和 dsh-im。

Windows 上 esbuild 的大文件临时传输反复报 `Access is denied`。本次安装使用仅作用于构建进程的内存传输，保留原来的编译配置。旧 profile 的 SurfCore 注册和链接已备份并移出，历史数据仍在原处。

重启后 Diva 和 SurfChannel 就绪，面板及 SurfChannel 概览接口均返回 HTTP 200。Gmail 仍需重新连接 Google 账号。SurfChannel 的裸 Node 测试入口仍有两个文件因 SDK 的无扩展名导入而失败，通过宿主使用的 `tsx/esm` 加载器运行则 84 项全过。未重跑根仓全量测试，也未验收真实派工、QQ 或 B 站账号连通。
