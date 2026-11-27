仅变更 scripts/dev.mjs 启动顺序并新增 tests/dev-startup.test.mjs；无依赖和配置变动，无上游修改。
开发服务器已重启到修改后版本，地址 http://127.0.0.1:3082。
回退：把 launch(runtime.args, runtime.cwd, { ...runtime.env, ...childEnv }, true) 从首次 frontendBuilt 分支移回文件末尾监听器 launch 后，并移除本轮 !frontendBuilt 条件；保留之前的端口检查、替换旧进程和欢迎画面修改。
未自动提交。浏览器首次内容渲染与账号服务错误仍有未验收/未解决项，见 verification.md。
