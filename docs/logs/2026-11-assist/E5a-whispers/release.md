# E5a 发布说明

## 交付物

**悄悄话宿主**（`plugins/dsh-assistant/whisper/`）随 `dsh-assistant` 插件发布，无新依赖、无新进程、无数据库：

- 服务：`assistantWhisper`（`ctx.provide`），与 `assistantScheduler` / `assistantWork` 同插件；
- 路由：`GET/POST /dsh-assistant/api/whispers`（前缀冻结，护栏同 E1/dsh-daily）；
- 存储：`$DSH_HOME/assistant/whispers.json` + `whisper-ignored.json`（E1 同款单文件 store，0600、原子 rename）；
- 轮询：默认 30s 一轮（`assistant/config.json` 的 `pollMs` 可调），单飞、`unref()`、卸载即停；
- 页面：`dsh-daily` 的悄悄话页按契约 §6/§8 直接消费，无需改页面字段。

## 开关与配置

- 没有额外开关；`assistantWhisper` 随 `dsh-assistant` 插件加载即提供。`DSH_HOME` 未设置时服务降级为 `dependency_missing`，路由回 503，不假装空库。
- 发现轮询周期：`$DSH_HOME/assistant/config.json` 的 `pollMs`（与调度轮询共用；本层单独可用 `whisperPollMs` 覆盖）。
- 外部依赖：`orchestrator` 服务（派工 + decisions）与 `dsh-evolution` 插件（仅能力提案）；任一不在位只影响对应动作，不影响读写已有悄悄话。

## 升级 / 回滚

- 升级：替换 `plugins/dsh-assistant` 后重启宿主（插件常驻，热改不生效）；`DSH_HOME/assistant` 下的数据文件向后兼容（新增文件，不改旧文件格式）。
- 回滚：删掉 `whispers.json` / `whisper-ignored.json` 即回到「没有悄悄话」；`/state` 会在服务缺席时回空数组，页面显示为空而不是报错。
- 与 E4 共用 `shared/links.js`：回滚 E5 不影响 E4（E4 的 reconcile 仍走同一份映射）。

## 验证结论

- 定向 15/15、助手六文件 107/107、工作 23/23；全量回归数字见 `verification.md`。
- 变异检查 10/10 变红；隔离实例（3093）真宿主：401 护栏、propose 去重、accept 幂等、always 抑制、decisions 200、`/state` 带 whispers，进程结束端口关闭。
- 3082 真实面板未重启、未改 profile（红线）；上线由 lead/E7 统一重启收口。

## 运维注意

- `blocked` 不是失败：页面显示 `blockedReason` 原文；依赖恢复后下一轮 reconcile 自动回 `new`，用户可再次接受。
- `accept` 的幂等键由页面按 `id@v<version>` 生成；宿主只认键，不猜「是不是同一次点击」。
- `ignore always` 写的是 `dedupeKey`，同一邮件事实不会换一条新 whisper 再来；要恢复只能手工清 `whisper-ignored.json`（运维动作，不提供页面入口）。
- 能力提案只提交 Dream refine 请求，候选发布仍需在进化面板人工批准；`candidateId` 只表示候选已生成，不表示已发布。
