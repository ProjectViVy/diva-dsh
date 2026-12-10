# 远端主线同步

本地 main 从基于 1d81c96 的 703e801 对齐到 ProjectViVy/diva-dsh 的 f3e77e8，纳入远端 50 个提交。更新包含 DSH 0.2.2-rc.5、记忆卡与 recap、白日梦与进化审批以及 SurfCore fork。Live2D 舞台和桥接插件从主线退役。远端先加入固定版 dsh-oil-ui，随后在 9a6f8ce 摘除其子模块和固定版本。

本地安装流程提交 703e801 保留在 backup/main-before-sync-2026-12-03。试合并有四处冲突，且新版改动了安装入口、插件清单和构建流程，因此采用远端安装流程。两条未提交的 MSP 记录已移入新版 TODOLIST，原文件留有 stash 和本地副本。原有截图和日志继续保留。

按用户选择，profile 继续链接 user-plugins/dsh-oil-ui 的 0.4.14-dev.0。退役的 Live2D 目录、旧 SurfCore 生成适配目录以及变更前的 profile 清单与锁文件存放在 .artifacts/sync-2026-12-03。退役目录可移回原位置恢复。旧 Live2D 条目已从 profile 注销。

原样运行 npm test 在本机仍有 Windows 行尾与路径分隔符差异。SurfCore 审计仍报三个子脚本失败，参见 verification.md。同步前宿主已停止，未验证实时 HTTP 及页面交互。
