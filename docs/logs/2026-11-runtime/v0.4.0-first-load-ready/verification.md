回归测试先红后绿：旧代码两条测试均失败（编译前已启动两个子进程），修复后 tests/dev-startup.test.mjs + tests/dev-processes.test.mjs 3/3 通过。覆盖插件 Rebuilt/编译错误不能启动、成功构建后只启动一次、热更新不再开宿主、退出后迟到成功信号不启动。
node --check scripts/dev.mjs 通过；本轮文件 git diff --check 通过。全工作树另有 tests/daily-today.test.mjs 的 EOF 空行，未改。
真实重启 PID 10944，.artifacts/dev-first-load-ready.out.log：1619 行 built in 4757ms，1622 行宿主地址，1623 行自动开浏览器，1631 行欢迎画面。无凭据复制进文档。
实际 HTTP 验证：认证入口 303，带 cookie 的 HTML 200，HTML 引用的 4 个 JS/CSS 全 200。
全量 npm test：1759 总计 / 1744 通过 / 5 失败 / 10 跳过。五项均在 tests/source-runtime.test.mjs，失败差异是 CRLF/LF；调用栈为 scripts/lib/source.mjs 的临时补丁或子模块 fixture，不经过本次修改的 dev 启动逻辑，未在本轮扩修。证据 .artifacts/dev-first-load-tests.log。
账号错误独立证据：旧日志 response rejected 指向 /auth-api/v0/users/current、/api/v0/users/get_user_summary，HTTP 202、parse-json；本次启动后为 HTTP 403 network。并非本地静态资源未完成的响应，未修改账号接口。
未验证：首次打开浏览器后的实际内容截图与无刷新交互；本轮无可用 node_repl，未进行 Windows UI 自动化。启动使用 --skip-build，仍实际完成完整监听器首次编译；未重复耗时的 build:artifacts 同步阶段。
