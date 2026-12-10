# 验证

- 本地 tarball SHA-512 与 npm registry 一致。25 个文件全部保留，除了中英文 README 和 package.json，其余 22 个文件逐字节一致。
- lib 下全部 JavaScript 通过 node --check。Node 可导入宿主入口，浏览器脚本通过模拟的宿主模块加载器注册正确的插件 ID。
- npm pack --dry-run --ignore-scripts 返回 dsh-msp 0.5.0 与 25 个文件。Git 暂存检查按原包 CRLF 行尾验证通过。
- DSH 0.2.1-rc.2 在独立 DSH_HOME 从 GitHub 标签以两种等价 spec 安装成功，dump-config 包含 id: dsh-msp。
- GitHub API 与 git ls-remote 确认仓库公开、默认分支为 main、标签指向恢复提交。

原测试脚本不在发布包中。真实 MSP 节点、设备和浏览器页面未实测。
