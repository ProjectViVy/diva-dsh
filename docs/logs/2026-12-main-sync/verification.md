# 验证

- Git 抓取最终得到 f3e77e8。git rev-list --left-right --count HEAD...origin/main 返回 0 / 0。子模块递归状态 25 项，.gitmodules 与索引路径差异 0，指针漂移 0。新版 README 记录 25 项。
- npm run setup 在 f3e77e8 退出 0。DSH 8 项构建通过，Superagent 15 个临时补丁按清单应用并回退，SurfCore 适配产物重建，MemPalace / continual harness / Laputa 构建与导入检查通过。Windows 上 esbuild 删除大文件传输用临时文件时报拒绝访问，本次以 .artifacts 下的进程级预载启用 esbuild 的标准输入输出回退，单独 Web 构建和完整安装均通过。主仓、上游子模块源码以及 Windows 全局配置均未因此修改。
- npm run setup:third-party -- --check 和 npm run setup:user-plugins -- --check 退出 0。已读取实际 profile link 的包清单，dsh-oil-ui 为本地 0.4.14-dev.0，dsh-msp 已注册，dsh-live2d 已注销。ASR 依赖可加载 OfflineRecognizer 和 Vad，文件层四项通过。
- 原样 npm test 在 f3e77e8 共 1872 项，1836 通过、28 失败、8 跳过。27 项来自 LF 与 Windows 路径分隔符假设。余下一项是并行执行两轮测试时 Bilibili 记忆刷新用例的时序断言。 仅在测试进程内规范化上述两种 Windows 差异，并以 4 个测试工作进程独立复跑，1864 通过、0 失败、8 跳过，Bilibili 时序用例通过。
- SurfCore npm run test:audit 退出 1，失败脚本为 test-stickers.mjs、test-release-manifest.mjs、test-update-apply-result.mjs。表情脚本因缺少仓内 config.json 失败，使用无凭据内存样例单独复跑 72/72。发布清单校验对固定提交的 Git blob 报 27 处不符，更新脚本报 ZIP 解压后找不到仓库根目录。SurfCore 子模块的固定提交与源码未为这些测试修改。
- 未验证宿主运行态、ASR HTTP 及页面交互，宿主维持同步前的停止状态。原始日志在 .artifacts/sync-2026-12-03。

## 更新后启动验证

用户授权后执行 npm start。宿主 PID 13328 监听 3082，运行时、助手和 SurfCore 均为 ready。未认证入口 HTTP 401，持有效启动凭据请求返回 HTTP 303，未输出凭据。Gmail 状态为 error（fetch failed），因此启动和状态命令返回 1，宿主仍在运行。页面交互仍未验。
