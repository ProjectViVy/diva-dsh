# 已完成条目归档

从 `TODOLIST.md` 的 `## 活跃` 段搬过来的已完成条目（56 条，搬移于 2026-12-10）；
2026-12-11 合并 `wip/2026-12-10-checkpoint` 时补入 2 条只存在于 main 线上、已标 done 的条目（`DV-EVO-014`、`DV-EVO-015`），现共 58 条。
正文一字未改，保留当时的 owner / 时间 / Scope / 验证 / 日志指针。

**阅读须知**：条目里的「待重启验收」「需重启才生效」是当时写下时的状态。仓库此后重启过多次，
实际是否生效没有逐条回溯核对，**不要把这些字样当成未完成的任务**。要确认某条是否真的生效，
去它 `日志:` 指向的 `docs/logs/` 目录看验收记录，或直接看现在的实现。

需要找当前在做的事 → 回 [TODOLIST.md](TODOLIST.md) 的 `## NOW`。

---

- [x] **DV-EVO-008 `diva-dream` 技能缺「工具面判据」与「写边界」：Dream 自己补不了（user-owned），由人补** `sev-P2`
  状态: **done（2026-12-03 04:1x）**——已写进技能并装到 `$DSH_HOME`；真机精炼未再跑，行为面待观察 ｜ owner: lead ｜ 开始: 2026-12-03 04:0x ｜ 完成: 2026-12-03 04:1x ｜ Scope: `skills/diva-dream/SKILL.md`、`docs/research/autodream-session-type.md`、`docs/logs/2026-12-dream-frozen-empty/v0.0.2-skill-boundaries/`
  来源：03:41:57 手动精炼（`run_2b6786b1`）读完 300 条后提了目标 `diva-dream` 的 skill 候选，被 `planDefect` 拒：`a Dream may only create a new name or change a harness-owned skill`。**拒得对**（baseline 里它是 `owner: user`），缺口在文档：原技能只有一句「只有 dream_refine、无 shell」，没写「多出工具即配置错、要报」和「哪些路径可写/永不可写」。
  已做：加 `## Tool surface (verify, then report)`（可见工具恰好 `skill` + `dream_refine`；多出 shell/文件工具/MCP/子代理/web → 按配置缺陷上报并停，不许借它绕过护栏；缺 `dream_refine` 是同一缺陷另一面）与 `## Write boundary`（无可写路径；允许=新名字/harness-owned 技能候选与 Laputa 人格提案；按设计拒绝=`owner: user` 技能、live 技能、人格修订与指针、决定、已发布版本；永不=源码/config.json/.artifacts/凭据/会话日志）。
  安装：`installProjectSkill` 装到 `$DSH_HOME/skills/diva-dream/SKILL.md`，6346 字节逐字节一致；`node tests/dream-skill-install.test.mjs` 3/3。
  顺带更正：`docs/research/autodream-session-type.md:90` 引用的 `patches/superagent-dream.patch` 已不在补丁清单（现有 17 个里没有），改为 `dream-session.mjs` 的真实值（`DREAM_TOOLS=['skill']` + 会话内注册 `dream_refine` + `read-only`）。
  未验证：下一轮 Dream Session 里 `skill` 是否读到新正文（正文运行时读盘，60s 缓存只影响 catalog 的 description）；执行器是否真按新边界行事，只能看真实 run。
  日志：docs/logs/2026-12-dream-frozen-empty/v0.0.2-skill-boundaries/


- [x] **DV-TEST-013 `dsh-continual-harness` 的 4 例红：没有 Evolution 时报「已跳过」而非「控制面缺失」** `sev-P2`
  状态: **done（2026-11-30 00:0x）——原判断是误判，真因是测试环境泄漏** ｜ owner: lead ｜ Scope: plugins/dsh-continual-harness/tests/plugin.spec.ts
  原现象：`plugin.spec.ts` 的 `it.each` 四组参数（`{global:true}` / `{global:false}` / `{rollback_id}` / `{instructions,cross_session}`）全部失败，断言是 summary 应含 `DSH_HOME`，实际拿到 `Dream request skipped: in_progress`。
  **真因**：`apply()` 用 `process.env.DSH_HOME` 判断 Evolution 通道是否存在。在面板自己的 shell 里跑测试时该变量指向真实 home，`callComponent` 找到正在运行的 Evolution，于是「没有控制面」的用例**真的提交了 Dream 请求并启动了 Dream Session**——拿到的是生产 journal 里的真实 `in_progress`，不是 `coordinator.ts` 的语义缺陷。
  实锤：带 live `DSH_HOME` 跑 4 红；`env -u DSH_HOME` 跑 4 绿；生产 journal 里当场多出 `dream_3178cd6f-…`（`sessionId: manual-gate`）与 `sessions/…/dream-784d534e-…`。副作用已清理（日志 verification.md §5）。
  已做：用例在断言期间删除 `DSH_HOME`；新增一条「`DSH_HOME` 存在但无进程监听 → 必须 fail-closed 且什么都不创建」。现在**带着 live `DSH_HOME`** 也 5/5 绿。
  日志：docs/logs/2026-11-evolution-chain-repair/


- [x] **DV-OPS-017 将正式 3082 切换到主仓**
  状态: done ｜ owner: codex-main-cutover-20261129 ｜ 开始: 2026-11-29 05:28 +0800 ｜ Scope: 3082 服务启停、主仓本机 profile 和运行数据切换
  已做：副本已停，53 份会话日志与运行数据迁入主仓。3082 PID 29346，lsof 核对 cwd 为项目根且指向副本的打开路径数 0，Chrome 验收通过。
  下一步：DV-SETUP-002 启动器行为留在原条目跟踪。
  日志：docs/logs/2026-11-main-runtime-cutover/



- [x] **DV-UI-027 恢复正式部署的 VIVY 侧栏分组**
  状态: done ｜ owner: codex-sidebar-20261128 ｜ 开始: 2026-11-28 06:31 +0800 ｜ Scope: .artifacts/upstream-checkout/plugins/dsh-vivy-studio/{sidebar-core.js,theme.css}、部署副本侧栏测试、3082 重启验证
  已做：在正式部署恢复 panelEntry 识别和收起态文件夹，个人助手、连接器和小组件保持工具归组。3082 已重启，真 Chrome 和全量测试通过。
  下一步：如需视觉验收，可复核其他皮肤和移动端。
  日志：docs/logs/2026-11-full-sync/sidebar-groups/



- [x] **DV-OPS-016 全量同步 diva 上游到本机正式服务**
  状态: done ｜ owner: codex-fullsync-20261128 ｜ 开始: 2026-11-28 06:11 +0800 ｜ Scope: diva/main 及全部 gitlink、独立工作区、本机 profile 迁移与 3082 验证
  已做：.artifacts/upstream-checkout/ 的 diva/main 1d81c96 已接管 3082，保留 DSH rc.5、原数据副本和本地扩展，29 个子模块和 28 个 bundle 已核对。Chrome 验证日常四页、个人助手、技能和 MCP，测试 1897 通过、0 失败、5 跳过。
  下一步：若要使用 Gmail，补齐 Google OAuth 客户端配置。真实外部搜索待验。
  续跑：按用户要求重启 3082 并复验通过。本轮无交付。
  掉线恢复：正式 profile 从默认的 2 个 bundle 恢复到 28 个，3082 已通过验收。配置被替换的触发原因待查。
  日志：docs/logs/2026-11-full-sync/



- [x] **DV-OPS-015 调查并升级本地 DSH 最新版**
  状态: done ｜ owner: codex-dsh-latest-20261128 ｜ 开始: 2026-11-28 05:44 +0800 ｜ Scope: DSH 上游版本与 gitlink、启动器 DSH 版本校验、本机安装、docs/logs/2026-11-upstream-runtime/
  已做：npm latest 的 0.2.2-rc.5 已构建并上线 3082，原 profile 的 26 个 bundle 齐全，1650 项测试通过。
  下一步：后续重跑一键安装前，将 See Now 补丁与现有主题 CSS 改动协调。真实外部搜索和浏览器观感仍待验。
  日志：docs/logs/2026-11-upstream-runtime/



- [ ] **DV-OPS-014 构建并启动上游完整运行环境**
  状态: done（旧版本安装按用户最新指示结束） ｜ owner: codex-upstream-setup-20261128 ｜ 开始: 2026-11-28 05:41 +0800 ｜ Scope: .artifacts/upstream-checkout/ 的构建、运行与插件登记，3082 本机服务启停
  下一步：转入 DV-OPS-015 验证 DSH 最新版。
  交付记录：见 DV-OPS-015，沿用同一日志目录。



- [x] **DV-OPS-013 核对远端并安装全部子模块**
  状态: done ｜ owner: codex-sync-20261128 ｜ 开始: 2026-11-28 05:25 +0800 ｜ Scope: 根仓远端引用、Git 子模块登记与固定提交、项目本机安装、.artifacts/upstream-checkout/、docs/logs/2026-11-local-sync/
  已做：最新 diva/main（1d81c96）已检出到 .artifacts/upstream-checkout/，27 个子模块全部按固定版本检出，含 dsh-assistant 和 dsh-connectors。原 main 的 27 个子模块也已核验。
  下一步：如需部署到原 main，仍需协调合并冲突并做运行验收。
  未验证：独立检出的完整运行时安装与 profile 登记。其全量基线为 1829 通过、15 失败、1 取消、40 跳过。
  日志：docs/logs/2026-11-local-sync/



- [x] **DV-MEM-003 记忆溯源接线：recap 的 sessionId 落进记忆卡** `sev-P1`
  状态: done（代码、测试、**真实链路验收**完成；需重启 3082 让新写入生效）｜ owner: lead ｜ 开始: 2026-11-30 08:4x ｜ 完成: 2026-11-30 09:0x ｜ Scope: plugins/dsh-actmem-recap/src/{index.mjs,remember.mjs}、plugins/memory/src/{service.mjs,card-engine.mjs}、tests/{memory-provenance,actmem-recap}.test.mjs、docs/logs/2026-11-memory-card-context/v0.6.0-provenance/
  目标：主人 2026-11-30「我觉得要溯源。这个特别重要。以后所有 actmem 是能够索引到原会话的」＋「dsh 自身有索引 session 的能力，加个 sessionid 自动索引不就完了？」
  关键判断：**不打开全文搜索**。`ctx.sessionQuery` 的 `readSession/readEvent/listEvents` 是精确读取，本 profile 可用；`searchSessions`（FTS5）因 `session-query-sqlite` 的 `openAt: never` 而关闭。主人要的是「按 id 取回原会话」，不是「搜关键词」，所以没动那一行配置。
  已做：①`index.mjs` 调用传 `sessionId: String(session.id)`；②`remember.mjs` 转发；③`service.mjs` 的 `safeManualPayload` 放行并校验 `/^[A-Za-z0-9_-]{1,128}$/`；④`card-engine.mjs` 新增导出 `sessionAnchor()` 并把锚点落进 `provenance.externalId`（形如 `session:session-<uuid>`）。
  设计：用 `session:` 前缀（卡上已有 `manual:<hash>` 与裸 uuid，带前缀才分得清「会话引用」与「内容哈希」）；**不写 `conversationKey`**（它有 `group:`/`private:` 分区语义，DSH 的 `session-<uuid>` 会破坏可见性判断）；非法/缺失 id 一律降级回 `manual:<hash>`，**不抛错**（记不住出处的记忆仍有价值）。
  验收（真实链路）：用本会话 id 实测 —— 卡片锚点 → 裸 id → 会话目录 → **3979 个事件、43ms、追回首条用户消息**（正是本次对话第一句）。
  验证：`npm test` **1816 项 1809 过 0 失败 7 跳过**（上一轮 1807/1800，+9 用例）；`memory-provenance` 9/9；`actmem-recap` 39/39（真起回环 HTTP + 真 service 的端到端，新增锚点断言）；持久化往返（关服务重开锚点仍在）已覆盖。
  未验证：3082 真机**新写入**是否带锚点（当前进程是旧代码）；进程内 `ctx.sessionQuery.readSession` 调用（我用等价磁盘数据验的）。**历史 59 条无法补锚点**——当时没记录，属信息从未存在。
  日志：docs/logs/2026-11-memory-card-context/v0.6.0-provenance/


- [ ] **DV-MEM-004 临时记忆卡 v2：按轮次补齐 recap 覆盖不到的近期对话（已重启验收通过）** `sev-P1`
  状态: done（2026-11-28 22:0x 重启后验收通过）｜ owner: lead ｜ 开始: 2026-11-28 09:45 +0800 ｜ 完成: 2026-11-28 22:1x ｜ Scope: plugins/dsh-actmem-recap/src/{temp.mjs,index.mjs}、plugins/dsh-actmem-recap/{cordis.patch.yml,README.md}、tests/actmem-recap.test.mjs、.artifacts/upstream-checkout/ 对应镜像、docs/logs/2026-11-memory-card-context/v0.2.0-temp-card/
  目标：主人 2026-11-28「做临时记忆卡功能.这个临时记忆卡可配置.临时块给1000字吧,不需要区分平台」→ 之后追加「如果没recap的会话都要短期进这个池子，如recap了必须退出池子」「我要确保用的所有近期的对话内容都能完全覆盖到哪怕只是一个简单索引」「完整sessionid也挺笨的」。
  设计：主卡零改动。独立 `$DSH_HOME/actmem-recap/temp.jsonl` 只追加；`turn/end` 时写入；新会话首次装配注入 `actmem:temp`（runtime context，order 131，紧跟 `actmem:card` 的 130）。
  v2 四处修正：①退出单位从「会话」改成「**轮次**」（recap 只覆盖到它生成那一刻，之后新轮次必须回池子）；②窗口 10 分钟 → 24 小时；③分层渲染（最近 3 条全文 + 其余一行索引带 8 位短 sessionId），索引行不写「记不清了」；④冻结只对非空生效（空也冻会让开早的会话永久看不到）。
  重启后验收（22:01:37 起）：**黑洞 0**（重启后 1 个 `turn/end`，1 个有覆盖）；`actmem:temp` 在 22:02:17 首个快照即出现，顺序 `actmem:card(130) → actmem:temp(131)`；渲染 613/1500 字守住预算；写入侧 22:03:07 写入 turn 18；主卡 53 条零污染。
  验证：`tests/actmem-recap.test.mjs` **34/34**（工作区与 live 两份）；真实 `SystemPrompt` 装配探针 5/5；`npm test` 1673 项 9 失败，与开工前基线逐条相同（全是 SurfCore，本轮未碰）；`diff -r` 两份 `src/` 逐字节一致。
  未验证：索引区在真实上下文里的呈现（账本仅 3 条，`fullEntries: 3` 装得下，尚未触发索引分支——正常使用几轮后自然出现）；QQ 会话（链路半残废，主人已说明后面再修）；跨机器（设计上不支持）。
  下一步：无。后续若要看索引区，累计超过 3 条后开新会话即可。
  日志：docs/logs/2026-11-memory-card-context/v0.2.0-temp-card/


- [ ] **DV-DAILY-020 日常左栏输入条聚焦：只剩一层框，且不再是红框** `sev-P3`
  状态：done（服务端已热加载，**无需重启**；浏览器刷新即可）｜ owner: lead ｜ 开始: 2026-11-18 15:2x ｜ 完成: 2026-11-18 16:2x ｜ Scope: plugins/dsh-daily/client.js、tests/daily-client.test.mjs、docs/logs/2026-11-daily/v0.13.0-composer-focus/、TODOLIST.md
  目标：主人 2026-11-18 15:24「日常 → diva 主聊天页面的输入框，样式有点问题，输入框有一个红色框标，外围还有一个。首先红色本身不符合这个主题，其次框有两个边框也不能这么设计。」（随后更正：问题在**日常板块左栏**那条输入条，且**点击之后**才出现。）
  根因：两条聚焦规则叠加。`.dl :focus-visible`（0,2,0）压过 `.dl-input{outline:none}`（0,1,0），焦点一进 textarea 就给它自己画 `outline:2px solid var(--dl-accent)`；外层 `.dl-composer-pill:focus-within` 同时上珊瑚红边框 + 3px 红光晕 → 内外两个红框。珊瑚红在这页是发送键/危险色，聚焦用它是语义错位。
  已做：胶囊那层聚焦改为墨色发丝线（`--dl-ink-2`，对纸面 5.31:1）+ 3px 中性淡光并合回 `--dl-shadow-sm`；新增 `.dl-composer-pill .dl-input:focus-visible{outline:none}` 关掉内层；**不动** `.dl :focus-visible`，按钮/页签的键盘焦点保留。
  验证：daily-client 59 项 55 过 0 失败 4 跳过（新增用例「输入条聚焦只画一层，且颜色不是珊瑚红」，改回旧值实测会红）；daily-today + daily-client 80/76/0/4；`npm test` 1602 项 1593 过 0 失败 9 跳过，exit 0；真 Chrome 3 倍裁切 + 像素量算：改前 20.0css 与 31.0css 各一条 `228,96,62` 实线（中间夹 10px 白缝），改后只剩 20.0css 一条 `110,107,102`，31css 那条消失；空闲态边框仍是 `231,229,224` 未变。
  未验证：窄窗 <1080px；其他 skin（daily 自带 `--dl-*` 固定浅色调色板，理论不随 skin 变，未逐 skin 截图）；Tab 键盘进入的观感（两条规则与点击路径相同）。
  下一步：无。等主人看过效果后决定是否提交（本轮未提交）。
  日志：docs/logs/2026-11-daily/v0.13.0-composer-focus/


- [ ] **DV-DAILY-019 今日卡：智能体相关新闻 12 张（2026-11-18）** `sev-P2`
  状态：done（数据已写入；**无需重启**，右栏 Today 点「刷新」即可）｜ owner：today-agents-news ｜ 开始：2026-11-18 09:08 ｜ 完成：2026-11-18 09:40 ｜ Scope：.artifacts/dsh-home/today/2026-11-18.json、docs/logs/2026-11-daily/v0.12.0-today-agents-news/、TODOLIST.md
  目标：主人 2026-11-18 09:08「今天（2026-11-18）的今日卡要写智能体相关的新闻，自己去搜罗，做成卡片。」
  进度：联网检索后筛 12 条，按 v0.10.0 nodes 契约写成 12 张图文卡（badge 20 / keyvalue 6 / list 8 / callout 12 / stat 4 / grid 1 / steps 1 / chart 1 / table 1）。**插件代码零改动**：`plugins/dsh-daily/index.js`、`client.js`、`tests/daily-*.test.mjs` 一个字没动，因此没跑全量 `npm test`（改动只落在 `.gitignore` 排除的 `.artifacts/` 数据文件上）。
  验证：宿主真实 handler → `200 / cards=12 / history=0`；逐卡结构最大 8 节点、2 层、130 字（上限 40 / 6 / 2000）；日期扫描 0 命中；客户端真实清洗 12/12 保留、零节点被丢；真 Chrome 隔离实例 3083（独立 DSH_HOME，profile `today-verify`，3082 全程未动）Before 空态 / After 12 卡对照 + 右栏特写 + 中段 + 末段，`overflowX=false`、console error 0；验证后 3083 已停、端口已释放。
  未验证：3082 真面板观感（只在隔离实例截图）；窄窗 <1080px；历史多天混排（today/ 目前只有这一天）。
  下一步：无（已交付）。若要日常化，需把「定时搜罗新闻 → 写 today 文件」接成触发链——现有 `patches/superagent-worker-today.patch` 只教 worker 写卡格式，不含检索触发。
  日志：docs/logs/2026-11-daily/v0.12.0-today-agents-news/


- [ ] **DV-OPS-012 补齐上游 diva/main 未合并内容（修复上次同步）** `sev-P1`
  状态：done（合并已提交 `5cf370d`；08:49 重启后 18 个组件 missing 0，三家新插件已注册）｜ owner：lead ｜ 开始：2026-11-18 07:34 ｜ 完成：2026-11-18 08:0x ｜ Scope：根仓库、plugins/{voice,laputa,mempalace,capability-hub,dsh-continual-harness,dsh-evolution,dsh-vivy-studio}、stage-app、plugins/{dsh-see-now,dsh-superagent-reset,dsh-ui-scope}、AGENTS.md、TODOLIST.md、docs/logs/2026-11-upstream-merge/v0.1.0-diva-main/
  目标：主人 2026-11-18 07:31「事实上，这些东西上游全部都有。再核对一下，那些东西还没有合并进来的，全部合并，不能再漏东西了。之前同步那件事情好像不是你做的，但是你帮修一下。」
  根因：本地 `main` 与上游 `diva/main` 都越过了共同基点 `a431930` 各自往前走了——本地 6 个提交（DSH rc.3、SurfCore fork、genui、开发循环），上游 13 个（dsh-daily / dsh-see-now / dsh-superagent-reset / dsh-ui-scope 插件、user-plugins 层、世界网关与记忆空间接线、Autodream 拆除）。部署只跟了本地那条线，所以上游独有的东西整体缺席，看起来就是「上游明明有，本地没有」。
  已做：合并上游 13 个提交（`9c272c3` 已并入）；解决 13 处冲突——`dev.mjs` 保留本地 preflight/pid 记录并接入上游代理环境与 Windows esbuild 预载；`third-party.mjs` 用上游 `satisfiesRange` 并补上空格分隔的 AND（`dsh-oil-ui` 声明 `>=0.2.1-rc.2 <0.3.0-0`，上游求值器会直接抛错）；`pins.json` 三家齐全（dsh-context / dsh-oil-ui / genui）；`dsh-vivy-studio` 把本地 `panelEntry` 修复重放到上游提交（本地 `08ae511` 与上游 `2157f84` 同树，属重复实现）；TODOLIST 中与上游撞号的本土条目改号（DV-OPS-003/004/005/006 → 008/009/010/011、DV-UI-004 → 023）。DSH / Superagent / SurfCore 指针仍停在本地更新的提交，未回退。
  子模块：capability-hub、dsh-continual-harness、dsh-evolution、dsh-laputa、dsh-mempalace、voice、stage-app 升到上游指针；本地未提交的 voice（synthesizeAudio / tone 后端）、laputa、continual-harness、stage-app 改动经 stash→ff→pop 保住了。三个新子模块已 `--init` 检出到 pin。
  实测：根全量 `npm test` 1601 项 / 1592 通过 / 0 失败 / 9 跳过，exit 0；capability-hub 49/49；dsh-evolution 32/32；memory+mempalace+laputa 442/442；third-party-setup 16/16；live2d 65/65（2 条按缺资产跳过）。26 个 gitlink 与 `.gitmodules` 一致，指针与工作区逐个核对一致。
  技能副本：`skills/card-guide`（上游新增）此前从未安装，`diva-dream` 的副本也落后于仓库；三个项目技能已按 `installProjectSkill` 重新装到 `$DSH_HOME/skills`，现在与仓库一致（重启后由 `setup:components` 继续维护）。
  顺手修：`tests/third-party.test.mjs` 导入已被替换的 `satisfiesDshRange`，其独有覆盖（依赖解析）并入 `third-party-setup.test.mjs` 后删除该重复文件；`live2d` 两条示例模型用例改为缺资产时 skip（Hiyori 依 Live2D 条款不分发，上游自己那份 pin 上同样失败）；`AGENTS.md` submodule 计数 25 → 26（漏了 dsh-oil-ui）。
  下一步：无（重启已完成并复核）。Autodream 自动堆积请求已随 `f0d4e36` 消失——重启后 manifest 未新增条目。
  未验证：重启后的真面板观感与三个新插件入口；上游 `dsh-daily` 等子模块内的构建产物未在本机重跑。
  日志：docs/logs/2026-11-upstream-merge/v0.1.0-diva-main/


- [x] **DV-SETUP-001 用户自定义插件源码级安装目录（user-plugins）** `sev-P2`
  状态: done（第三档安装档 + 首个真实插件 dsh-oil-ui 已装好并生效）｜ owner: lead ｜ 开始: 2026-11-16 23:1x ｜ 完成: 2026-11-17 00:2x ｜ Scope: user-plugins/、scripts/lib/user-plugins.mjs、scripts/setup-user-plugins.mjs、scripts/setup.mjs、package.json、.gitignore、AGENTS.md、tests/user-plugins.test.mjs、TODOLIST.md、docs/logs/2026-11-setup/v0.1.0-user-plugins/
  目标：主人 2026-11-16 23:0x「为 diva 添加用户自定义插件源码级安装目录；有一个插件想遵守源码级安装规则但不上主分支；规则写进说明书，脚本里写，AGENTS.md 一句话声明」。落地：`user-plugins/<name>/` 作为第三档源码级安装（前两档 `plugins/` 与 `third-party/`），新脚本复刻 third-party 的「发现 → 可选构建 → `dsh plugin add link:` → 复核」但砍掉 pin/submodule/兼容声明，补 prune 清理失效 link，接进 `npm run setup`；规则正文进 `user-plugins/README.md`，AGENTS.md §1 一句话指路；`.gitignore` 只跟踪 README。
  验证：`node tests/user-plugins.test.mjs` **13/13**；真实空档位 `--check` **exit 0**；`tests/third-party-setup.test.mjs` **14/14**；`npm test` **1463/1453/0/10，exit 0**（基线 1450/1440/0/10，+13 项，0 失败）。
  真实安装（2026-11-17 00:1x）：`dsh-oil-ui` clone 到 `user-plugins/dsh-oil-ui`（含已提交的 `lib/` 与 `skills/`），装好生产依赖；用 DSH 官方在线安装通道 `plugin_manager install_bundle link:<目录>` 注册，**没有停宿主**——profile `bundles` 末位出现 `dsh-oil-ui`，`setup:user-plugins -- --check` **exit 0「全部就绪」**，`oil_ui_skill_status` 返回 `skillReady: true`、内置 Lite Skill v0.33.4（45 文件）、有 0.33.4→0.33.5 更新提示。
  未验证：带 `scripts.build` 的插件真构建、`--remove`/prune 的真实 `dsh plugin remove` 路径、宿主重启后的加载（本次是在线加载，没重启）。
  日志：docs/logs/2026-11-setup/v0.1.0-user-plugins/


- [ ] **DV-UI-020 收工写今日卡规则进 Superagent worker 提示词（需重启生效）** `sev-P2`
  目标：worker 收工时把这一单让主人看得见的变化写进 `$DSH_HOME/today/<YYYY-MM-DD>.json`（`{"cards":[{"title","body"}]}`，一天一张、读后追加不覆盖、同一件事一天一条、只写真实发生），规则只进 worker 段；master、普通 DSH 会话、DSH 子 agent 都看不到。
  状态：done（补丁+重建完成；**需重启宿主一次**才进运行期）｜ owner：worker-prompt ｜ 开始：2026-11-16 04:55 ｜ 完成：2026-11-16 05:00 ｜ Scope：patches/superagent-worker-today.patch、patches/superagent-patches.json、tests/source-runtime.test.mjs、TODOLIST.md、docs/logs/2026-11-daily/v0.8.0-worker-today-rule/
  进度：机制已确认——`superagent/prompts/*.md` 运行时读盘（`skill-files.ts:29-32` → `paths.ts:7-19`），`lib/` 不打包 prompts，而 `withTemporaryPatch` 构建后还原补丁，所以补丁改 prompt 文件不持久；落点改 `src/app/context.ts`，把 `todayCards` 拼进 `workerPrompt`（只喂 `runtime/worker`）。产物 `superagent/lib/index.js` 可搜到四句全文；worker/master 用真实 revision 1 各跑一遍 `promptParts`/`composePrompt` 取证。
  验证：`git -C superagent apply --check` exit 0；`git -C superagent status --short` 空；`node scripts/build-bundle.mjs` exit 0；`node --test tests/source-runtime.test.mjs tests/windows-deployment.test.mjs` 32/32；`npm test` 第二遍 **1441/1431/0/10、exit 0**（第一遍有 1 条 memory 时序 flake，单独重跑通过）。
  下一步：主人执行 `npm run stop` → `npm start` 后：① Superagent 面板提示词预览里 worker 尾部有这四句、master 0 命中；② 等一单真实 worker 收工，看 `$DSH_HOME/today/<当天>.json` 与右栏 Today。
  未验证：重启后的运行期（本轮没有停/重启 3082）。
  覆盖边界：DSH 子 agent（spawn_teammate）不是 ticket worker——`sessions.ts:232-237` 只给 master 与 ticket worker 挂提示词段，其余走 `limitSubagent`（`:303-312` 只加工具限制），收不到这条；此前写在 AGENTS.md 时它们反而能收到。
  日志：docs/logs/2026-11-daily/v0.8.0-worker-today-rule/
  阻塞：无（等重启验收，非阻塞）
  追加（2026-11-16 23:10，today-writer）：今日卡已写入 `.artifacts/dsh-home/today/2026-11-16.json`（4 张卡；JSON.parse 通过、`node --test tests/daily-today.test.mjs` 15/15）；这次是 Lead 指派的 worker 手写，不是 ticket worker 自动触发，触发链路仍未验；面板 Today 页需要 token，本轮没拿到，未截图。
  追加（2026-11-16 23:38，briefing-cards）：按主人 23:3x 贴的今日简报十一节逐字版（`.artifacts/today-sample/2026-11-16-briefing.md`）转写 11 张卡追加进同日 `2026-11-16.json`（累计 15 张，未覆盖原有 4 张；十一节一节一卡，没有合并或省略）；保留「线索级 / 待核实 / 仅知悉 / 以官方当天排期为准」，卡内不写日期、数字照抄不补外部信息；JSON.parse 通过、`node --test tests/daily-today.test.mjs` 15/15；未动 2026-11-15 两文件、未重启宿主、未提交 git。
  追加（2026-11-17 00:3x，today-v2）：worker 今日卡规则正文升级到 v2（`cards[].nodes`、常用节点 badge/text/chart/table/list/callout/keyvalue/steps/timeline、`nodes` ≤40 节点 / 嵌套 ≤6 层 / 单串 ≤2000 / 一天 ≤50 张、保留「线索级 / 待核实 / 仅知悉 / 以官方当天排期为准」并数字照抄不把线索写成结论、不编图片地址）。只改 `patches/superagent-worker-today.patch` 的 `todayCards` 文本，机制 / 补丁清单 / 测试未动；重建后 `superagent/lib/index.js` 第 3259 行起六句，真实 prompt revision 1 取证 worker 有、orchestrator 无；**需再重启一次**（`npm run stop && npm start`）才进运行期。证据：docs/logs/2026-11-daily/v0.8.1-worker-today-v2/。


- [ ] **DV-UI-019 右栏 Today 改 genui spec 渲染（按天分区 + 标题内容卡），旧 html 链路保留** `sev-P2`
  目标：主人 2026-11-15 23:1x「我觉得右侧的 today 等也可以用这个 genui，先两条链路保留一下吧。」——Today 改读 worker 写的结构化卡 `$DSH_HOME/today/<YYYY-MM-DD>.json`（`{"cards":[{"title","body"}]}`，卡里不写日期），按天分区：今天一块（分区头「11 月 15 日」这种写法），今天没卡说「今天还没有要注意的事情哦！」，历史倒序往下排、没有卡的日期整块不显示；每张卡只有「事件标题 + 内容」两行，宿主统一渲染。复用左栏那份 vendored 渲染器（`divider` 做分区头、`card` 做两行），不写第二套。`/dsh-daily/api/today` 改成一次下发 `cards` + `html` + `history`，校验沿用现有做法；旧 html 链路（`FREE_HTML_UI` / today iframe）一行没删，改一个常量切换。任务页与悄悄话页没动。
  状态：done（客户端硬刷新生效；**宿主 route 改了形状，需重启一次**）｜ owner：today-genui ｜ 开始：2026-11-15 23:14 ｜ 完成：2026-11-15 23:26 ｜ Scope：plugins/dsh-daily/index.js、plugins/dsh-daily/client.js、tests/daily-today.test.mjs、tests/daily-client.test.mjs
  进度：宿主 `index.js` 新增 `parseCards`/`readCards`/`readSmall`/`listHistory`；`/today` 200 返回 `{ok,date,cards,html,history}`（没有内容从 404 改成 200 + 空数组；`html` 字段保住旧链路；`history` 只含比今天早且真有卡的日子、倒序封顶 14 天，坏 JSON 与超大文件跳过）。客户端 `todaySpec`/`daySection`/`dayHeading` 把数据映射成已有 genui 词汇，`cardsOf`/`historyOf` 再收一道；`DailyPage` 不再因开关关闭跳过请求（两条链路共用一次请求）。新增 CSS 两条、只用 `var(--dl-*)`。
  验证：`node --test tests/daily-today.test.mjs` **15/15**；`node --test tests/daily-client.test.mjs` **52 项 / 48 通过 / 0 失败 / 4 跳过**；`npm test` **1441/1431/0/10，exit 0**（基线 1427/1417/0/10，+14 项）；临时翻 `FREE_HTML_UI=true` 回归 **52/50/0/2**（三条 html 用例全部通过，已翻回 false）。真宿主隔离实例（`.artifacts/dsh-daily-verify-home`，3083，独立 DSH_HOME，3082 全程没碰，跑完已停）+ 真 Chrome 三态截图：`today-genui-01-cards.png`（今天 2 卡 + 历史 2 天，分区头 11 月 15/14/13 日）、`02-history.png`（今天空 + 历史照常）、`03-empty.png`（只有那句空态）；iframe 0、console error 0、无横向溢出；带 cookie 直取路由 200，`cards`/`html`/`history` 同在一份响应里。
  未验证：3082 真面板里的观感（宿主 route 改了形状，要重启一次才生效，本轮不自己停服务）；窄窗 <1080px 的换行；旧 html 链路在真宿主里的截图（只跑了单测）。
  下一步：主人重启一次宿主（`npm run stop && npm start`）后硬刷新，右栏标题条应显示「今天的界面 · 结构化卡片」；**写页规则已接、触发未接**——2026-11-16 起规则进 Superagent worker 提示词（DV-UI-020，重启后生效），worker 收工会写这个 JSON；master 仍读不到卡上内容，定时触发仍卡在 DV-UI-014。
  日志：docs/logs/2026-11-daily/v0.7.2-today-genui/
  备注：回滚 = 覆盖 `.artifacts/dsh-daily-backup/20261115-before-today-genui/` 的四个文件 + 重启宿主 + 面板硬刷新；两条链路切换只改 `client.js:1365` 的 `FREE_HTML_UI`；`plugins/dsh-daily/` 未被根仓库跟踪。
  阻塞：无


- [ ] **DV-UI-018 日常左栏把 `dsh-ui` 围栏渲成 genui spec 卡** `sev-P2`
  目标：主人 2026-11-15 深夜说「在普通 session 里面生效，但是日常中不生效」——同一份 genui spec 在宿主会话里成卡，在「日常」页左栏却是原文。本轮只补左栏这条路：assistant 气泡里的 ```dsh-ui 围栏 → spec 卡，卡片外的正文照常显示；坏 JSON / 没闭合 / 一个能画的节点都没有时退回原文，不许吞字；右栏三页、html 沙箱通道、折叠、新建聊天都不动。
  状态：done（纯浏览器半边，硬刷新即生效）｜ owner：daily-genui ｜ 开始：2026-11-15 22:50 ｜ 完成：2026-11-15 23:15 ｜ Scope：plugins/dsh-daily/client.js、plugins/dsh-daily/VENDORED-genui.md、tests/daily-client.test.mjs、docs/logs/2026-11-daily/v0.7.1-daily-ui-fence/
  进度：路由选「复用 dsh-daily 已有的 vendored 渲染器」，不跨包引 genui——genui 浏览器半边靠 DOM 观察者只认宿主聊天通道（`.genui-dom-fence`），看不见这棵手搭的 React 树；它唯一的嵌入出口 `./embed` 指向未编译的 TS（要打包器 + React 18），而 dsh-daily 没有构建步骤。复用则零新增依赖、零构建、右栏三页与左栏一套渲染器、回归测试复用。为左栏补了 table / chart（bars·line·donut，只画 `data` 单序列）/ steps / timeline / code / json / link 七个节点，`GENUI_LIMITS` 加表格列行、图点、代码长度四档限额，`renderSpec` 在有 title 时多渲染根标题，`bubble()` 先切 dsh-ui 段（→ `.dl-spec`）再切 html 段。
  验证：`node --test tests/daily-client.test.mjs` **46 项 / 42 通过 / 0 失败 / 4 跳过**（v0.7.0 基线 39/35/0/4，+7 条新用例）；`npm test` **1427/1417/0/10，exit 0**（基线 1420/1410/0/10）；临时翻 `FREE_HTML_UI=true` 回归 **44/0/2**（html 围栏通道没被踩坏，已翻回 false）；真 Chrome 隔离实例（3083：真宿主 + 真模型 + 真 dsh-daily bundle，另建 DSH_HOME，3082 全程没碰）**日常左栏**渲出 `.dl-spec` 4 个、bars 9 条（写作 6 / 调试 3 / 复盘 2）、表格 写完 3 / 完成 1、根标题「今天三件事」、assistant 正文里 ``` 计数 0；同一批消息切到普通会话视图 `.genui-dom-fence` 4 个（一个 742×211），两张截图并排可对；页面无 console error、无 pageerror。
  未验证：3082 真面板里的硬刷新实测（没碰主人正在用的宿主，也没拿面板 token）；genui 上游将来新增的节点不会自动跟（同步步骤写在 `plugins/dsh-daily/VENDORED-genui.md`）；左栏卡片里的按钮/开关没有动作（`[genui-action]` 回路只在宿主聊天通道，设计边界）。
  下一步：在面板里 Ctrl+F5 看一眼左栏；如果之后要表单、tabs、图表联动这类交互节点，再谈要不要让 genui 暴露一个公开的「在任意 React 树里渲 spec」入口，而不是继续在 vendored 渲染器上补。
  日志：docs/logs/2026-11-daily/v0.7.1-daily-ui-fence/
  备注：回滚 = 覆盖 `.artifacts/dsh-daily-backup/20261115-before-spec-fence/` 的 `client.js` 与 `daily-client.test.mjs` + 面板硬刷新；`FREE_HTML_UI` 仍是 false，html 围栏照旧当文字；不需要重启宿主（只多了客户端代码，没动开关）。
  阻塞：无


- [ ] **DV-UI-008 「日常」左栏图标换成咖啡杯** `sev-P3`
  目标：左栏那一行（`sidebar.panellist` / `daily`）的图标从日出换成咖啡标志，注册元数据与几何不动。
  状态：done（代码已改，待用户刷新看像素）｜ owner：本会话 ｜ 开始：2026-11-14 16:47 ｜ 完成：2026-11-14 17:18
  下一步：用户硬刷新 `http://127.0.0.1:3082`，按 v0.1.3-coffee-icon/acceptance.md 看 16px / 18px 两种宽度；不满意就按 summary.md 里留的原路径换回日出。
  验收：图标读成咖啡杯、粗细与相邻图标一致、行高与文字位置不变。
  Scope：plugins/dsh-daily/client.js、plugins/dsh-daily/README.md、TODOLIST.md、docs/logs/2026-11-daily/v0.1.3-coffee-icon/
  日志：docs/logs/2026-11-daily/v0.1.3-coffee-icon/
  未验证：活 GUI 像素（面板地址要 `?token=`，本会话拿不到）；深色主题对比度；带 runner 的 `node --test` 在本沙箱 EPERM（起子进程要命名管道），已改为直接执行测试文件
  阻塞：无


- [ ] **DV-OPS-010 增加跨平台 Justfile 开发入口** `sev-P2`
  目标：提供 PowerShell、Linux、macOS 可解析的 Justfile，使用统一的 `just dev` 入口。
  状态：done ｜ owner：本会话 ｜ 开始：2026-11-18 03:08 ｜ 完成：2026-11-18 ｜ Scope：Justfile、TODOLIST.md、docs/logs/2026-11-justfile/v0.0.1-cross-platform/
  下一步：dev runner 已接入项目 profile；真实服务验收见 DV-OPS-006。
  验收：Justfile 语法可解析；PowerShell shell 仅覆盖 Windows，POSIX 系统使用 just 默认 shell；入口可运行性限制有明示。
  日志：docs/logs/2026-11-justfile/v0.0.1-cross-platform/
  实测：`just --list`、`just --show default`、`just --show dev`、`just --dry-run default` 和 `git diff --check` 通过。
  未验证：Windows runner 尚未实际执行 PowerShell 配方；真实 build/watch/server 留给用户手动启动验收。
  阻塞：无（代码与配方已接通，运行验收列在 DV-OPS-006）。


- [ ] **DV-OPS-007 `just dev` 一条龙：启动前自检 + 停服即停** `sev-P2`
  目标：`just dev` 在面板仍运行、或 profile 落后于仓库 `componentPackages()` 时明确拒绝启动；`npm run stop` 对 `just dev` 拉起的进程同样有效；另给显式 `just sync` 做停服→注册→启动。
  状态：done（待你实机走一次 `just sync`）｜ owner：本会话 ｜ 开始：2026-11-18 06:40 ｜ 完成：2026-11-18 07:0x
  下一步：`just sync` 实机验收；若 `stop` 仍停不掉再查信号/子进程。
  验收：面板运行中 `just dev` 报「already running (PID …)」并退出；profile 缺包时报包名与 `npm run setup:components`；`--no-serve` 不受这两道闸影响；`just sync` 能停服、注册、起服务。
  Scope：scripts/dev.mjs、scripts/lib/vivy.mjs、Justfile、tests/dev-runner.test.mjs
  日志：docs/logs/2026-11-justfile/v0.0.2-dev-preflight/
  实测：`just --list`、`just --dry-run sync` 通过；`node scripts/dev.mjs` 在面板运行时被拦（PID 60424）；`--no-serve` 正常进 watcher；`componentPackages()` 15 个包全齐；dev-runner 7/7、source-runtime 29/29、vivy-sidebar-core 9/9、vivy-skin-css 10/10。
  根因：`scripts/lib/vivy.mjs` 的 `processes()` 只认 `.artifacts/control/service.pid`，而 `scripts/dev.mjs` 前台 spawn 后从不写它 —— `npm run stop` 因此误报「已停」，`setup:components` 却被自己的 `state()` 闸拦住，用户看到的是「重启了但配置没变」。
  未验证：`just sync` 全链路实机；Windows 下 `Get-NetTCPConnection` 兜底分支。
  阻塞：无


- [x] **DV-OPS-009 同步 DSH / Superagent，并切换 SurfCore 到 vivy-dsh fork** `sev-P2`
  目标：DSH 固定到上游 release、Superagent 指针与 `origin/main` 一致；SurfCore 以 vivy-dsh v0.8.9 为基线，保留本地改动且可复现。
  状态：done ｜ owner：本会话 ｜ 开始：2026-11-17 16:50 ｜ 完成：2026-11-18 ｜ Scope：deepseek-harness、superagent、plugins/surfcore、third-party/、scripts/lib/surfcore-*、scripts/lib/third-party.mjs、scripts/setup.mjs、tests/、TODOLIST.md、docs/logs/2026-11-upstream-components/v0.0.1-source-sync/
  下一步：本机启动验收完成；SurfCore 发布清单差异单列 DV-SC-014，Windows audit 用例需 Windows runner。
  验收：干净检出可复现 SurfCore fork 提交；全量 setup 与匹配范围测试通过；DSH rc.3 下不兼容插件和 third-party check 有验证结论；运行时启动验收完成。
  日志：docs/logs/2026-11-upstream-components/v0.0.1-source-sync/
  fork 进度：本地 WIP 已推送到 `vivy-dsh/surfcore` 的 `feat/surfcore-fork-wip-20261117`，commit=`7dc388860bd0952f8647638c15e1bc10e03bdd41`；远端 ref 已核对一致，未改 fork `main`、未发 release。根 pins 与 gitlink 已更新到该 commit，`patchVersion=8`。
  本轮进展：`dsh-oil-ui` 已按第三方插件规范迁至 `third-party/dsh-oil-ui`，pin `v0.4.13`；profile 链接至该 submodule。第三方检查器现检查 runtime dependencies，主 `npm run setup` 自动完成第三方安装、构建与注册；修复 oil-ui 缺 `yaml` 导致的导入错误。
  实测：`npm run stop && npm run setup` 成功（DSH gates 8/8、Superagent build、SurfCore 安装与 13 个 SnowLuma SDK 文件补丁、components + third-party setup）；Continual Harness 689/689、Laputa 281/281；根 `npm test` 1427 项 / 1425 pass / 0 fail / 2 skip；third-party `--check` 退出 0。启动后核心健康项 ready、`errors` 为空；SurfCore audit 150/153，余项见 DV-SC-014 和交付日志。
  未验证：真实 QQ / B站账号消息闭环和 GUI 点击；SurfCore 的 Windows 专用 audit 用例。
  阻塞：无（本机启动目标完成；fork 发布清单另列待办）。


- [x] **DV-OPS-006 全量测试修到全绿（Windows）** `sev-P1`
  目标：`npm test` 全绿，并把「环境限制造成的假失败」和「代码/测试可移植性缺陷」分开记录。
  状态：done（`npm test` 1371 项 / 1365 通过 / 0 失败 / 6 跳过，exit 0，51s）｜ owner：本会话 ｜ 开始：2026-11-14 ｜ 完成：2026-11-14 20:25
  下一步：无（要提交就按 release.md 建议切 5 笔：4 个根仓实现 + 1 个子模块 + 1 组测试）。
  验收：`npm test` 退出码 0，`pass 1365 / fail 0`；6 条跳过全部是「本机缺模型/ffmpeg/符号链接权限」。
  Scope：scripts/surfcore-loader.mjs、scripts/lib/component-setup.mjs、scripts/lib/component-migration.mjs、scripts/lib/surfcore.mjs、scripts/check-asr-mount.mjs、plugins/voice/src/voice-pack-import.js、tests/*.test.mjs（20 个）
  日志：docs/logs/2026-11-test-suite-windows/v0.1.0-full-suite-green/
  未验证：Linux / macOS 未复跑；`evolution-records` 的 `0700/0600` 两条在 Windows 上按平台跳过（ACL 未验）；`plugins/voice` 子模块指针变更未提交；其它 submodule 的脏指针不是本轮产物
  阻塞：无


- [x] **DV-OPS-004 Windows esbuild 大文本临时文件删除失败** `sev-P2`
  目标：`just dev` 的 Web 构建不再因 esbuild 删除临时文件被拒绝而退出。
  状态：done ｜ owner：codex-esbuild-pipe-20261113 ｜ 开始：2026-11-13 ｜ Scope：scripts/dev.mjs、scripts/lib/esbuild-pipe.cjs、tests/esbuild-pipe.test.mjs、docs/logs/2026-11-just-dev/v0.2.0-esbuild-pipe/
  下一步：用户重新执行 `just dev`；全量测试 120 失败跟 DV-TEST-001，未做基线归因。
  日志：docs/logs/2026-11-just-dev/v0.2.0-esbuild-pipe/
  验收：真实构建 7/7 通过、Vite watch 重建成功、服务 HTTP 401、专用回归 1/1 通过。
  未验证：系统阻止 native 删除的更底层原因、浏览器热更新、真实终端 Ctrl+C。


- [x] **DV-OPS-003 Justfile 一键启动 DSH 开发服务器** `sev-P2`
  目标：`just` 输出使用教程，`just dev` 启动项目内 DSH web 构建监听及前台服务。
  状态：done（默认教程实测通过；完整热更新未验证） ｜ owner：codex-just-dev-20261113 ｜ 开始：2026-11-13 ｜ Scope：Justfile、scripts/dev.mjs、README.md、docs/logs/2026-11-just-dev/v0.1.0/
  下一步：使用 `just dev`；Vite 临时文件权限错误及全量测试失败/挂起跟 DV-TEST-001。
  日志：docs/logs/2026-11-just-dev/v0.1.0/
  未验证：完整首次构建、浏览器热更新、真实终端 Ctrl+C；详见 verification.md。


- [x] **DV-OPS-002 整理工作区并上传已有成果** `sev-P2`
  目标：按主题提交已有改动，先上传自有插件，再上传主仓库与可获取的子模块指针。
  状态：done ｜ owner：codex-workspace-upload-20261113 ｜ 开始：2026-11-13 ｜ Scope：根仓库、自有脏插件、plugins/capability-hub（排除上游三仓）
  下一步：整理上传已完成；后续测试修复按 DV-TEST-001 单独认领。
  验收：远端分支包含提交；主仓库无遗漏的交付文件；保留项有记录。
  日志：docs/logs/2026-11-workspace-upload/v0.1.0/
  未验证：根全量 151 fail、Harness 2 fail、SurfCore audit 未完成；浏览器和完整 setup 未重跑，详见日志。
  阻塞：无


- [x] **DV-OPS-001 临时根移出工作区 + 技能纳入 setup 安装** `sev-P2`
  目标：修复「`pwsh` 所有命令被沙箱拒绝」；让 `npm run setup` 可重复安装 `more-faster-better-economical`。
  状态：done（临时根**重启后生效**）｜ owner：本会话 ｜ 开始：2026-11-11 05:52
  下一步：重启 DSH 后跑一条 `pwsh` 验证；停面板后跑 `npm run setup` 验证两个 skill 都被装到 `$DSH_HOME/skills`。
  验收：`scripts/lib/source.mjs` 的 `TMP/TEMP/TMPDIR` 落在工作区外；`npm test` 中 source-runtime / dream-skill 相关用例通过；技能目录出现两个 skill。
  Scope：scripts/lib/source.mjs、scripts/lib/skills.mjs、scripts/lib/dream-skill.mjs、scripts/setup-components.mjs、tests/source-runtime.test.mjs、tests/dream-skill-install.test.mjs、skills/more-faster-better-economical/SKILL.md、AGENTS.md
  日志：docs/logs/2026-11-launcher-env/v0.0.1-temp-and-skills/
  未验证：全量 `npm run setup`（面板运行中，setup-components 主动拒绝）；重启前 `pwsh` 仍会被旧进程的 TMP 拒绝。
  阻塞：无

### L0 插件（surfcore / memory / voice / asr / actmem-recap / mempalace / laputa / evolution / live2d / 皮肤）


- [x] **DV-SC-013 QQ 独立记忆保持按会话隔离** `sev-P1`
  目标：SurfCore 迁移到独立 memory 插件后，QQ 群记忆只进入对应群，私聊记忆不串到其他群/私聊。
  状态：done ｜ owner：本会话 ｜ 开始：2026-11-18 01:52 ｜ 完成：2026-11-18 ｜ Scope：plugins/memory/src/card-engine.mjs、plugins/memory/src/service.mjs、plugins/memory/src/internal.mjs、plugins/memory/src/card-prompt.mjs、scripts/lib/surfcore-component-client.mjs、scripts/lib/surfcore-bridge-hooks.mjs、scripts/lib/surfcore-runtime-transform.mjs、tests/
  下一步：自动化隔离验收已通过；有 QQ 凭据后再跑真实群聊/私聊闭环。
  验收：两个群和两个私聊之间没有交叉注入；同会话记录可回忆；缺会话 map 时 fail closed；服务离线时不退回全局私人记忆。
  Scope：scripts/lib/surfcore-runtime-transform.mjs、scripts/lib/surfcore-bridge-hooks.mjs、scripts/lib/surfcore-component-client.mjs、plugins/memory/src/service.mjs、plugins/memory/src/card-engine.mjs
  日志：docs/logs/2026-11-upstream-components/v0.0.1-source-sync/
  实测：自动化覆盖群隔离、共享圈、主人私聊规则、agent/session 映射、缺 map fail closed、purpose memory 和离线不回退；根 `npm test` 1425 pass / 0 fail。
  未验证：真实 QQ 账号闭环；自动化已覆盖隔离规则与 IPC 边界。
  阻塞：无。


- [ ] **DV-UI-006 「我看到了」面板复审：把「0 张」判据补进调试页** `sev-P2`
  目标：调试页能用一句话回答「帧在涨，为什么没出图」，并削掉面板轮询上的无谓请求。
  状态：done（**待重启验收**）｜ owner：本会话 ｜ 开始：2026-11-14 00:25 ｜ 完成：2026-11-14 01:10
  已做：①`snVerdict()` 五分支结论（没在采集 / 一帧没抓到 / 抓了 N 帧但没留帧=画面没变化 / 留了帧还没封箱 / 已出 N 张），调试页新增 10 项计数（留下的帧、判据切/标/底、重复跳过、分数均值与最高、档位分布、首帧至今、叫醒空手、预留图、溢出）；②动作后不再补两趟 GET；③`document.hidden` 时跳过轮询；④`readLifecycle()` 改按 `limit` 尾部读；⑤`sheets` 取值统一、卡片 tone 补样式、toast 4 秒清、标签补 ARIA、隐私页「停止一切采集」改名「停止采集与陪看」。
  下一步：`npm run stop && npm start` + 硬刷新，按 `docs/logs/2026-11-see-now/v0.3.2-panel-review/acceptance.md` 走 1–7 步，重点看第 2 步那句结论与第 4 步「张」是否从 0 变 1。
  验收：静止画面给出「画面没变化」的解释而不是光秃秃的 0 张；变化画面上「留下的帧」>0 且「张」≥1；停止后 toast 约 4 秒自行消失。
  Scope：plugins/dsh-see-now/client.js、plugins/dsh-see-now/src/lifecycle-store.mjs、plugins/dsh-see-now/test/{client-wiring,lifecycle-store}.test.mjs、patches/see-now-vivy-core.patch、docs/logs/2026-11-see-now/v0.3.2-panel-review/
  日志：docs/logs/2026-11-see-now/v0.3.2-panel-review/
  未验证：端内观感（运行中的宿主仍是旧 bundle）、真实变化画面下 `0 张` 的归因、轮询削峰的前后实测、根仓既有 Windows 失败（DV-TEST-001）
  阻塞：无（需用户重启宿主）


- [ ] **DV-UP-002 SurfCore 向量记忆管线移植进 MemPalace（P0-1..P0-3 + 云向量引擎，done 待验收）** `sev-P2`
  目标：按用户 2026-11-13 定调，只移植「管线」不搬「引擎」——分空间索引、四段打分召回注入、敏感闸门、fail-closed 校验；云端 embedding 走 `capability-hub` 的 `embedding` 插槽。
  状态：done（**待重启验收**；云端 live 待 key） ｜ owner：p0-spaces-cloud-20261113 ｜ 开始：2026-11-13 03:50 ｜ 完成：2026-11-13 04:25
  本轮交付：多向量空间（`embedding_spaces`/`memory_spaces` + 每空间一张 `vec0`）、旧库原地收养并写迁移备份、宽度不符不写向量、云端适配器（批量/超时/一次重试/5 分钟熔断/`dimensions` 降级）、四信号召回注入 + 敏感闸门、`/spaces` 与 `/embedding/*` 四个接口、面板「向量空间」卡与探测按钮、`scripts/spaces-check.mjs` 与 `scripts/embedding-probe.mjs`。设计与运维见 `docs/mempalace-multi-space-embedding.md`。
  已核：8 个测试文件 84 通过 / 1 跳过（Windows 符号链接 EPERM）/ 0 失败；线上库已实际迁移（7/7 行入 `memory_spaces`，备份 `memories-2026-11-12T20-07-35-838Z.db` 已落盘）；真实库副本 dry-run 切到 512 维云空间后旧数据完整。
  下一步：`npm run stop && npm start` → 硬刷新 → 按 `docs/logs/2026-11-surfcore-upstream/v0.4.0-p0-spaces-recall-cloud/acceptance.md` 走 A/B/D（C 等 key）。
  验收：384 与 512 两空间同库共存 ✓；配错空间显式报错且不写库 ✓；含旧事的问法能召回 ≤4 条且敏感记录不出现 ✓（离线用例）；测试无新增失败 ✓；云端 probe 一次实打实 ✗（等 key）。
  Scope：plugins/dsh-mempalace/**、tests/mempalace*.test.mjs、scripts/spaces-check.mjs、scripts/embedding-probe.mjs、docs/**
  日志：docs/logs/2026-11-surfcore-upstream/v0.4.0-p0-spaces-recall-cloud/
  未验证：云模型是否接受 `dimensions` 与真实维度（等 key）；`qwen3.7-text-embedding` 维度；面板像素（沙箱无浏览器）；`sensitive` 存量行未回填；千行级重建耗时。

- [ ] **DV-UI-003 设置「人格与语气」内加可编辑的语气块** `sev-P2`
  目标：更多 → 设置里的人格页改名「人格与语气」，页内加一个可看可改的「语气」块；保存写回 Superagent 提示词，重启不丢，留空即去掉语气小节。
  状态：done（**待重启验收**）｜ owner：本会话 ｜ 开始：2026-11-12 01:30 ｜ 完成：2026-11-12 02:35
  下一步：`npm run stop && npm start` → 硬刷新 → 按 `docs/logs/2026-11-persona-tone/v0.1.0-tone-editor/acceptance.md` 走 A–F。
  验收：设置导航显示「人格与语气」；页内出现「语气」卡片；保存后 Superagent 的 Prompts 全文与历史版本变化；重启后语气保持；恢复默认、留空与 409 冲突提示可用。
  Scope：plugins/dsh-vivy-tone/**、plugins/dsh-laputa/src/client.js、plugins/dsh-laputa/README.md、docs/architecture.md、tests/vivy-tone.test.mjs、tests/vivy-tone-client.test.mjs、tests/laputa-panel.test.mjs
  日志：docs/logs/2026-11-persona-tone/v0.1.0-tone-editor/
  未验证：端内交互（运行中实例仍是旧代码，本会话由它托管）；真实 Superagent 写入（单测用假 fetch）；浏览器像素（沙箱不能跑 Playwright）
  阻塞：无


- [ ] **DV-UI-023 上游 panelEntry 包装导致侧边栏分组整块消失** `sev-P1`
  目标：DSH 升到 `0.2.2-rc.3` 后，`VIVY心核` / `VIVY工具` 分组头重新出现，行识别不再绑死在「裸 button 行」这一种结构上。
  状态：done（**待重启验收**）｜ owner：本会话 ｜ 开始：2026-11-18 05:05 ｜ 完成：2026-11-18 05:40
  下一步：`npm run stop && npm start` → 硬刷新 → 按 `docs/logs/2026-11-sidebar-groups/v0.0.3-panel-entry-drift/acceptance.md` 走 1–6。
  验收：两个分组头回来且与面板行同高同缩进；成员缩进一级；独立折叠与跨刷新记忆不变；窄栏两头隐藏、成员保留；取消固定最后一个工具面板时空组自撤。
  Scope：plugins/dsh-vivy-studio/sidebar-core.js、theme.css、verify-skin.mjs、README.md、tests/vivy-sidebar-core.test.mjs、tests/vivy-skin-css.test.mjs
  日志：docs/logs/2026-11-sidebar-groups/v0.0.3-panel-entry-drift/
  实测：插件测试 9/9 与 10/10；jsdom 用真实脚本复现故障（旧脚本对新结构选到 0 行）并与修改后对照；14 项行为回归（两头定位、独立折叠、持久化、observer 不自激、空组自撤）；Chrome 真实布局几何 headHeight=rowHeight=32、headInset=residentInset=12、memberInset=22、headRight=rowRight。
  未验证：端内真实像素（运行实例缓存旧脚本，本会话由它托管，未重启）；`verify-skin.mjs` 全量未跑（Playwright chromium 未安装，`channel: chrome` 被沙箱拒在 Crashpad/ProcessSingleton socket）；全量 `npm test` 需 spawn 子进程，被沙箱拒绝。
  阻塞：无


- [ ] **DV-UI-002 `VIVY工具` 分组标记换成扳手** `sev-P3`
  目标：侧边栏 `VIVY工具` 头左侧的图标由三条滑轨换成一个开口扳手，尺寸 / 间距 / 收起行为不变。
  状态：done（**待重启验收**）｜ owner：本会话 ｜ 开始：2026-11-12 01:26 ｜ 完成：2026-11-12 01:5x
  下一步：`npm run stop && npm start` → 硬刷新 → 按 `docs/logs/2026-11-sidebar-groups/v0.0.2-tools-wrench/acceptance.md` 走 1–3 步。
  验收：`VIVY工具` 头左侧是开口扳手（斜柄 + 右上开口），线宽与心形 / chevron 一致；`VIVY心核` 仍是心形；分组开合与窄栏行为不变。
  Scope：plugins/dsh-vivy-studio/sidebar-core.js、plugins/dsh-vivy-studio/README.md
  日志：docs/logs/2026-11-sidebar-groups/v0.0.2-tools-wrench/
  未验证：运行中实例仍缓存旧 `sidebar-core.js`（本会话由该实例托管，重启会终止当前回合）；端内像素未看；`verify-skin.mjs` 活体检查未跑（浏览器在本沙箱 spawn EPERM）
  阻塞：无


- [ ] **DV-UI-001 上下文洞察移入新分区 VIVY工具** `sev-P2`
  目标：侧边栏从单组变成两组——`VIVY心核` 保留产品面板，新增 `VIVY工具` 收纳工具面板，`上下文洞察` 从 `心核` 移入 `工具`；两组各自折叠、各自记忆。
  状态：done（**待重启验收**）｜ owner：本会话 ｜ 开始：2026-11-11 08:27 ｜ 完成：2026-11-11 08:44
  下一步：`npm run stop && npm start` → 硬刷新 → 按 `docs/logs/2026-11-sidebar-groups/v0.0.1-vivy-tools/acceptance.md` 走端内 1–7 步。
  验收：侧边栏出现两个分区标题（`心核` 上、`工具` 下，夹在 `自动化任务` 与 `更多` 之间）；`上下文洞察` 只在 `工具` 下；收起一个不影响另一个；两组的开合状态跨刷新各自保留。
  Scope：plugins/dsh-vivy-studio/sidebar-core.js、theme.css、README.md、verify-skin.mjs、tests/vivy-sidebar-core.test.mjs、tests/vivy-skin-css.test.mjs
  日志：docs/logs/2026-11-sidebar-groups/v0.0.1-vivy-tools/
  未验证：运行中实例仍是旧脚本（本会话由该实例托管），端内两个分区未看到；`verify-skin.mjs` 101 项未跑（Playwright 在本沙箱 spawn EPERM）；全量 `npm test` 未跑（`node --test` 子进程被沙箱拒绝）
  阻塞：无


- [ ] **DV-MEM-001 记忆卡投递改到 runtime context** `sev-P2`
  目标：ActMem 记忆卡从 system section（`actmem:card`，order 3）迁到 runtime context，普通会话、worker、router 主 Session 都能收到；工具型子 agent 仍排除；默认仍关闭。
  状态：done（待重启验收）｜ owner：7cd4042aa6b7 ｜ 开始：2026-11-10 16:10 ｜ Scope：plugins/memory/src/card-prompt.mjs、plugins/memory/src/service.mjs、plugins/memory/README.md、tests/memory-card-prompt.test.mjs
  下一步：重启后按 `docs/logs/2026-11-memory-card-context/v0.1.0-runtime-context/acceptance.md` 验普通会话 / router / subagent / 关开关四个面。
  验收：普通会话与 router 的 runtime-context 快照含 `【记忆卡`；subagent 没有；开关关闭后下一步快照无卡；system prompt 里不再有 `actmem:card` section。
  日志：docs/logs/2026-11-memory-card-context/v0.1.0-runtime-context/
  未验证：运行中实例仍是旧代码（本会话由该实例托管，重启会终止当前回合）；四步活体验收待重启。
  阻塞：无


- [ ] **DV-MEM-002 MemPalace 入档条件改为「已退色 / 被淘汰」** `sev-P2`
  目标：ActMem → MemPalace 不再镜像全量归档，只有退到 `fuzzy`/`trace` 或被遗忘/压缩/容量挤掉的记忆才写入退役账本并投递；全量归档仍保留每一条。
  状态：done（待重启验收）｜ owner：7cd4042aa6b7 ｜ 开始：2026-11-10 16:40 ｜ Scope：plugins/memory/src/card-engine.mjs、plugins/memory/src/archive-out.mjs、plugins/memory/src/service.mjs、plugins/memory/README.md、tests/memory-retired-archive.test.mjs、tests/memory-archive-outbox.test.mjs
  下一步：重启后按 `docs/logs/2026-11-memory-retired-archive/v0.1.0-retired-condition/acceptance.md` 验「清晰不入档 / 退色入档 / 只入一次 / 淘汰入档」。
  验收：新加且清晰的记忆不进 `memory-card-retired.jsonl` 且宫殿搜不到；退色或被淘汰后入档一次，`retiredReason` ∈ faded|forgotten|compacted|evicted。
  日志：docs/logs/2026-11-memory-retired-archive/v0.1.0-retired-condition/
  未验证：运行中实例仍是旧代码（本会话由该实例托管）；活体验收待重启；旧的 7 条历史投递仍是旧条件写入，未清理。
  阻塞：无

### L0 第三方插件（third-party/，源码级 + 版本锚定）


- [ ] **DV-3P-001 第三方插件源码目录 + 首个插件 dsh-context** `sev-P2`
  目标：在根仓库建立 `third-party/` 作为第三方社区插件的源码级目录（submodule，逐个锚定到兼容 `0.2.1-rc.5` 的 tag），本轮只接 `bowenliang123/dsh-context`。
  状态：done（**已注册，待重启验收**）｜ owner：本会话 ｜ 开始：2026-11-11 07:30 ｜ 完成：2026-11-11 07:42 ｜ 注册：2026-11-11 08:02
  下一步：`npm run stop && npm start` → 硬刷新 `http://127.0.0.1:3082` → 看「设置」是否出现 Context 分区、`/context` 是否可用，按 `docs/logs/2026-11-third-party/v0.0.1-dsh-context/acceptance.md` 走 1–7 步。
  验收：`third-party/dsh-context` 指向 tag `v0.83.1` 且 `lib/index.js` + `lib/client.js` 存在；`node --test tests/third-party-setup.test.mjs` 通过；`--check` 退出 0；重启后「设置」出现 Context 面板且 `/context` 命令可用。
  Scope：third-party/dsh-context（新 submodule）、third-party/pins.json（新）、scripts/lib/third-party.mjs（新）、scripts/setup-third-party.mjs（新）、tests/third-party-setup.test.mjs（新）、package.json、.gitmodules
  日志：docs/logs/2026-11-third-party/v0.0.1-dsh-context/
  未验证：重启后的端内面板与 `/context`；`dsh.client.inject` 六个客户端依赖在运行时是否齐全；注册时 pnpm 把 `dsh-capability-hub` 副本挪进 `node_modules/.ignored/`（原链接仍在，见 DV-DOC-008）；全量 `npm test` 1122 pass / 289 fail 属既有失败，未逐条与基线对照
  阻塞：无

### L0 上游跟随（DSH / Superagent 升级与补丁）


- [x] **DV-EV-017 审批链路审计：批准与发布不同步，审批产出未进入进化记录** `sev-P1`
  目标：技能与人格两侧，「批准」与「发布」收敛成一个可核对的结果；审批产出要么真正写进 Evolution 记录，要么明确降级。
  状态：done ｜ owner：本会话 ｜ 开始：2026-11-11 15:18 ｜ 完成：2026-11-11 16:15
  已做：①技能侧新增 `decideAndPublish()`：锁内先提交发布（CAS + 不可变版本 + owner-state 原子替换），成功后才写决定回执；发布失败不落决定，候选留在待审；回执丢失时从 publication 反推，重放不重复发布。`/pending` 增返 `decided`、渲染后的 `bundle/baselineBundle`、ticket/subject/证据引用；新增 `POST /rollback`（生成回滚候选，仍需批准）。②人格侧批准后按「草稿仍等于提案基线」把候选内容同步回草稿（有人工编辑则保留并返回 `draftSynced:false`），`publish()` 拒绝发布等于旧版本的草稿（`persona_draft_stale`）。③审批页增加逐行 diff、附件全文、来源工单/证据、「已处置」与重试、回滚按钮；删除无效的「全局变更需人工确认」开关；记录页空态注明无运行时生产者。④Evolution 记录库本轮**不接线**（`owner-candidates.ts` 注释为未接线），理由见日志。
  下一步：无（A–D、F、G 已活体通过，明细见日志 `verification.md`「活体验收」）。
  验收：模拟 baseline 冲突后该候选仍在待审且可在「已处置」看到；人格批准后不再出现「有未发布修改」；旧草稿发布被拒；回滚入口可用；设置页不再有全局确认开关。
  Scope：plugins/dsh-continual-harness/src/{skill-owner.ts,panel.ts}、plugins/dsh-laputa/src/{candidates.ts,revision.ts,http.ts,domain.ts,client.js}、plugins/dsh-evolution/src/{config.mjs,client.js}、三仓 README 与 docs/{autodream.md,skill-owner.md}
  日志：docs/logs/2026-11-approval-fix/v0.4.0/
  实测：harness `skill-owner+panel` 23 pass；laputa `candidates+revision+http` 77 pass；`tests/evolution-dream-client.test.mjs` 9 pass；`tests/evolution.test.mjs` 等 38/39（1 项为 DV-EV-016 遗留的 `dream-tool` 挂载失败）；probe 证明失败发布后 `staleStillPending:true`、`publicationCount:1`。
  活体验收（16:03 重启后，`.artifacts/audit/acceptance-live.ps1`）：拒绝无发布；批准=1 条发布；v1 后暂存的两个候选基线均为 v1，其中 `stale-b` 返回 422「Skill baseline conflict」且仍在待批、未写决定；`/rollback` 只生成候选，批准后回到旧内容 v3；`/pending` 返回 `{pending,decided,live}`；重放 `/decide` 不重复发布；夹具已清理进 `.trash-acceptance-*`。
  未验证：浏览器点击流未执行（渲染由 9 项客户端测试覆盖）；人格 E 步因活体人格未初始化记 N/A；4 MiB 截断分支仅代码审阅；harness 全量套件 7 项既有失败（logfile 0600、plugin.spec DSH_HOME 断言）与本次无关。
  阻塞：无

### L0 文档与架构


- [ ] **DV-DOC-008 世界网关：分区空白已定位并修复，补真实模型清单** `sev-P1`
  目标：DSH 设置页「世界网关」分区 + 五个能力插槽（asr / tts / decision / embedding / omni）+ 实时语音纯 UI 占位；只接线不接能力。**不管 chat/vision，不做能力验证**。
  状态：done（**已修复，待重启看端内**）｜ owner：本会话 ｜ 开始：2026-11-11 08:40 ｜ 完成：2026-11-11 09:05
  根因（已复现）：`client.js` 把凭据名作为 React 保留 prop `ref` 传给 `CredentialRow`，React 18 抛 `Function components cannot have string refs`，被 `SlotErrorBoundary` 吞成 `<div data-slot-error="settings.section"/>` → 分区整块空白。
  已做：①`ref`→`authRef`（4 处）；②新增 `src/catalog.mjs` + `GET /api/catalog`，decision/omni 取宿主 `llm` 真实模型，asr/tts/embedding 如实返回原因；③模型字段加"从 N 个候选填入"取词器；④新增 14 项测试（含 jsdom 真实客户端渲染回归）。
  下一步：`npm run restart` → 硬刷新 → 按 `docs/logs/2026-11-world-gateway/v0.1.1-render-fix/acceptance.md` 走 7 步，重点看第 1 步（有 5 张卡、无 `[data-slot-error]`）与第 7 步（`/api/catalog` 返回 `ok:true`）。
  验收：分区渲染出 5 张卡且页面无 `[data-slot-error]`；`/api/catalog` 返回真实候选；保存/凭据/resolve/重启持久化四项端到端通过。
  Scope：plugins/capability-hub/（src/client.js、src/catalog.mjs 新、src/http.mjs、src/index.mjs、tests/）；docs/logs/2026-11-world-gateway/v0.1.1-render-fix/
  日志：docs/logs/2026-11-world-gateway/v0.1.1-render-fix/
  实测：`node --test "plugins/capability-hub/tests/*.test.mjs"` → 21 pass / 0 fail；活体 HTTP 9 项全过（启用/resolve/落盘/凭据写清/无明文密钥/关闭/非法 kind 400/invoke 404/恢复基线）
  未验证：`/api/catalog` 活体响应（新路由要重启才挂上，接线由测试覆盖）；浏览器点击流（需用户走 7 步）；候选下拉是否有内容取决于 profile 里有没有同名 provider
  阻塞：无


- [x] **DV-DOC-009 世界网关：默认预制候选 + 端点核对脚本** `sev-P3`
  目标：让 asr / tts / embedding 也有真实候选（DSH 没有这些注册表），默认值只定义一处，并留一个可重复跑的端点核对脚本。
  状态：done ｜ owner：本会话 ｜ 开始：2026-11-11 14:38 ｜ 完成：2026-11-11 15:05
  已做：①新增 `src/candidates.mjs`（PRESET / DEFAULT_MODEL / LIST_BASE / 展示名）；②五个能力的默认模型改从 `DEFAULT_MODEL` 取，顺带把无效的 `qwen-omni` 改成 `qwen-omni-turbo`；③`catalog.mjs` 先铺预制、再追加宿主 provider、按 id 去重并标 `source`；④新增 `scripts/explore-endpoints.mjs`（`--json` / `--check`）；⑤测试 26 条全过。
  下一步：重启后按 `docs/logs/2026-11-world-gateway/v0.1.2-preset-candidates/acceptance.md` 走 6 步；配上任一 key 后跑一次 `node plugins/capability-hub/scripts/explore-endpoints.mjs --check` 校正候选表。
  验收：`/api/catalog` 的 `models.asr.dashscope` 非空；面板下拉有内容；换接入点候选随之变化；手填仍可保存。
  Scope：plugins/capability-hub/{src/candidates.mjs,scripts/explore-endpoints.mjs,src/capabilities.mjs,src/catalog.mjs,tests/}、README、docs/research/capability-hub-slots.md §10
  日志：docs/logs/2026-11-world-gateway/v0.1.2-preset-candidates/
  实测：5 个测试文件 26 pass / 0 fail；探索脚本在本机（无 key）跑通，如实报 3×401 + Token Plan 无接口
  未验证：预制 id 未用真 key 核对（本机 `.credentials.yaml` 只有 `OPENDESIGN_API_KEY`）；浏览器下拉未实测；百炼兼容模式列表是否含原生 asr/tts 模型未知
  阻塞：无（需重启才能在端内看到）


- [ ] **DV-DOC-003 MemPalace × Obsidian 开源生态调查** `sev-P3`
  目标：查清「把 MemPalace 原生接进 Obsidian」的 GitHub 项目是哪一个/哪一类，并给出我们的接入路线。
  状态：done（报告已交付，待选路线）｜ owner：98d23d997447 ｜ 开始：2026-11-10 23:53
  下一步：用户在 A 插件直连 / B markdown 导出 / C vault 真源 中拍板；选 A 则先开「只读 token 通道」实施条目。
  验收：`docs/research/mempalace-obsidian-integration.md` §2.3 能对上记忆中的项目；§7.2 三条路线有明确选择。
  Scope：docs/research/mempalace-obsidian-integration.md（**纯文档，未改代码**）
  日志：docs/logs/2026-11-mempalace-obsidian/v0.0.1-survey/
  未验证：Obsidian `requestUrl`/CORS、Graph View 注入、上游 `mempalace serve`、两个项目的许可证
  阻塞：无（等用户决策，非阻塞）


- [x] **DV-DOC-004 mnemos 源码级深挖（v0.0.2）** `sev-P3`
  目标：把候选 `mnemos-dev/mnemos` 从「读 README」升级为「读源码」，判断值不值得借鉴。
  状态：done ｜ owner：98d23d997447 ｜ 开始：2026-11-11 00:08
  下一步：无（结论已交付）；若用户要「移植成本」而非「值不值得抄」，另开条目。
  验收：`docs/research/mnemos-deep-dive.md` §0 五条结论 + §8 硬伤表 + §9 借鉴清单可读。
  Scope：docs/research/mnemos-deep-dive.md（新建，**纯文档**）；mempalace-obsidian-integration.md §5（两处修正）
  日志：docs/logs/2026-11-mempalace-obsidian/v0.0.2-deep-dive/
  未验证：作者自述 556 pass（未跑 pytest）、Windows hook 真机行为、索引陈旧体感
  阻塞：无
  备注：修正上一轮两处说法——①v1.0 已删 watcher，索引靠手动 `reindex`；②R@5 0.90 是旧范式数据，新范式基准仍 `⏸`。


- [x] **DV-ASSIST-SEARCH-015 后台简报复用已登录 DeepSeek 账号搜索**
  状态: done（真实搜索24条、推荐6/6带依据、邮件5条、警告0） ｜ owner: codex-background-search ｜ 开始: 2026-11-25 ｜ Scope: plugins/dsh-daily/{background-search,index,briefing-worker}.js、scripts/lib/source.mjs、tests/daily-background-search.test.mjs、TODOLIST.md
  目标：后台无会话上下文时仍显式使用已登录账号，复用 DSH 原有提供器及实时设置、端点校验，真简报验证。
  日志：docs/logs/2026-11-assistant-loop/v0.8.0-background-search-account/


- [ ] **DV-AI-001 `understand_user` 返回值不是无损 JSON（url/location 被写成 undefined），已修** `sev-P1`
  目标：主人 2026-11-25 05:1x「派worker查，修改这个问题。」——主会话每次调用 `understand_user`（无参数）都报 `tool "understand_user" returned invalid output: value is not lossless JSON`。定位：`plugins/dsh-daily/user-insight.js` 的 `status()` 把两种条目形状（Gmail 有 `url` 无 `location`、桌面/工作区有 `location` 无 `url`）统一重建成固定六键，于是缺失字段变成 `undefined`；宿主 `snapshotJsonValue()` 拒绝 `undefined`（`JSON.stringify` 却会静默丢掉，所以面板一直正常）。修法：在构造处只写实际存在的字符串字段，缺的键不出现；不写通用 deep-clean 兜底。
  状态：done（**要重启一次宿主才生效**）｜ owner：today-genui ｜ 开始：2026-11-25 05:14 ｜ 完成：2026-11-25 05:3x ｜ Scope：plugins/dsh-daily/user-insight.js、plugins/dsh-daily/index.js、tests/user-insight.test.mjs、tests/user-insight-tool.test.mjs、TODOLIST.md、docs/logs/2026-11-insight/v0.1.0-lossless-tool-payload/
  进度：`status()` 的条目光构造改成「六个键里只放字符串字段」；`index.js` 工具 `run` 的组合句加 `?.items ?? []`（`status()` 为 null 时不再抛 TypeError）。HTTP 路由同用 `status()`，以前 JSON 里也没有这两个键，前端行为不变。
  验证：`node --test tests/user-insight.test.mjs tests/user-insight-tool.test.mjs` **6/6**（新增协议级用例：按宿主无损规则校验工具载荷 + 旧形状必失败对照）；daily/insight 五个文件 **36/36**；`npm test` **1577/1567/0/10，exit 0**（上一轮同树 1566/1556/0/10，本轮 +11 里 +1 为本次新增）；变异检查：回退修复 → 2 条必红，恢复 → 6/6 绿；主人真实 `user-insight.json` 的 4 条观察：旧映射 `lossless=false`（坏键 `location`），修复后 `true`。
  未验证：重启后真宿主里的工具调用（本轮没重启 3082）；宿主校验器本体未 import，用的是照抄 `deepseek-harness/packages/util/values/src/index.ts` 的等价规则。
  下一步：主人 `npm run stop && npm start` 后，在主会话调用 `understand_user` 应直接返回观察列表；面板「个人助手」观察条目显示应与以前一致。
  日志：docs/logs/2026-11-insight/v0.1.0-lossless-tool-payload/
  备注：两个插件文件与两个测试文件都未被根仓库跟踪，回滚用 `.artifacts/insight-lossless-revert.mjs`（副本在 `.artifacts/insight-lossless-backup/`）；回滚只还原代码，观察数据不用动。
  阻塞：无


- [x] **DV-PROXY-016 本机代理端口更新** ｜ done ｜ owner: codex-proxy ｜ http://127.0.0.1:7890 → http://127.0.0.1:7892，hongmoCore监听、代理访问HTTP204通过；下次启动生效。日志 docs/logs/2026-11-runtime/v0.5.0-proxy-7892/


- [x] **DV-DEV-PORT-002 just dev 自动替换旧实例** ｜ done ｜ Windows 进程归属识别、停止旧开发树、端口释放等待已实现；两次真实启动替换通过，新实例 HTTP 401 可响应。日志 docs/logs/2026-11-runtime/v0.3.0-dev-auto-replace/` 的两条完整条目
  下一步：`npm run stop && npm start` → 语音页「总览」应显示「网关已就绪」→ 试听应出声 → 「识别」选「世界网关（千问）」→ 麦克风说话出文字。
  日志：docs/logs/2026-11-world-gateway/v0.2.0-capability-service-asr/（能力服务）、v0.2.1-gateway-default/（默认值 A 策略）


- [x] **DV-DEV-PORT-001 开发启动重复占端口诊断** ｜ done ｜ scripts/dev.mjs 构建前探测服务端口；重复启动立即提示。复现 EADDRINUSE，既有实例 HTTP 401 可响应。空闲端口完整启动未复验。日志 docs/logs/2026-11-runtime/v0.2.0-dev-port-check/


- [x] **DV-PENS-001 stage-app 迁入 PENS（立项后的首个应用）** `sev-P2`
  状态：done（已推送到 `ProjectViVy/pens` main `4bcfa7e`；diva-dsh 侧一行未改）｜ owner: lead ｜ 开始: 2026-11-21 16:5x ｜ 完成: 2026-11-21 17:2x ｜ Scope: `.workspace/pens/apps/stage-app/`、`.workspace/pens/README.md`、`.workspace/pens/docs/DECISIONS.md`、docs/logs/2026-11-pens/v0.1.0-stage-app-migration/、TODOLIST.md
  目标：主人 2026-11-21「正式进行 https://github.com/ProjectViVy/pens 系统的立项，并且将 stage-app 迁移到这里面去……到时候 diva-dsh 引用一下 pens 系统的目录。本机不再保存 dsh-live2d 等资源。」——本轮只做迁移。
  进度：`git subtree add` 从本地源仓（`vivy-dsh/dsh-stage-app`，`828bf5c3`）导入 39 个文件到 `apps/stage-app/` 并保留 3 条历史；pens README 加 Applications 段；`docs/DECISIONS.md` 加 D-007（迁入、引用方向、资源清退方向，后两条标注为方向非已完成）；专有资产（Cubism Core、Hiyori、角色模型）照旧不入库；推送 `bf76d55..4bcfa7e  main -> main`。
  验证：源/导入 blob 哈希 39/39 一致；16 个 JS `node --check` 全过；`ls-remote origin main` = 本地 HEAD `4bcfa7e`。详见 verification.md。
  下一步（待主人拍板）：①diva-dsh 怎么引用 pens——把 `stage-app` 子模块换成 pens 子模块，还是 setup 时按路径解析；②本机 `dsh-live2d` 类资源（模型、Cubism Core、`plugins/dsh-live2d` 里 `../../../stage-app/...` 的导入）怎么清退；③双份代码期间的分叉风险（源仓 `vivy-dsh/dsh-stage-app` 去留）。
  未验证：舞台在 `apps/stage-app/` 下没启动过（本机缺 Cubism Core 与模型）；两仓不会自动同步。
  日志：docs/logs/2026-11-pens/v0.1.0-stage-app-migration/


- [ ] **DV-PENS-003 PENS UI 导入 pens 仓并推送（apps/pens-ui）** `sev-P2`
  状态：done（已推送 `8208303`；**Electron 窗口与交互都没跑**）｜ owner: lead ｜ 开始: 2026-11-22 01:26 ｜ 完成: 2026-11-22 01:44 ｜ Scope: .workspace/pens/apps/pens-ui/、.workspace/pens/README.md、.workspace/pens/docs/DECISIONS.md、docs/logs/2026-11-pens/v0.3.0-pens-ui-import/、TODOLIST.md
  结果：Open Design 的 `pens-demo` 四个源文件**字节一致**导入 `apps/pens-ui/`（只把 `package.json` 的 name 改成 `pens-ui`），补 `.gitignore` 与 README；pens 仓 README 加 Applications 条目、DECISIONS 加 D-008，写明「不是 PEN 包、没接 stage、Electron 壳不构成 D-001 拍板」。提交 `8208303`，推送 `4bcfa7e..8208303 main`，GitHub raw 已复核。
  验证：SHA-256 4/4 一致；`node --check` 两个壳脚本通过；Chrome headless 1440×900 渲染成功（12 个应用有实现、4 个占位：数字人/语音伙伴/小游戏/数独）；pens 工作树干净。
  未验证：Electron 窗口没跑（源 `node_modules` 缺 electron 二进制、本机没装），`npm install`/`npm start`/`package:win` 全部未执行；交互与 `localStorage` 持久化未实测。
  下一步：主人本地 `npm install && npm start` 跑一次，写一条笔记重开验证持久化；若要把数字人/语音页接到 `apps/stage-app/`，说一声开新条目。
  日志：docs/logs/2026-11-pens/v0.3.0-pens-ui-import/


- [ ] **DV-PENS-004 面板提到 pens 仓库根（已合入 main `b41adc1`）** `sev-P3`
  状态：done（主人 2026-11-22 02:1x 选「合进 main」；已 fast-forward `8208303..b41adc1` 并删除试验分支）｜ owner: lead ｜ 开始: 2026-11-22 01:50 ｜ 完成: 2026-11-22 02:19 ｜ Scope: .workspace/pens/（根 5 文件 + README + docs）、docs/logs/2026-11-pens/v0.4.0-panel-at-root/、TODOLIST.md
  结果：按主人建议试「UI 为主仓、stage-app 只作 apps 下一目录」——`index.html`/`main.cjs`/`package-win.cjs`/`package.json`/`.gitignore` 用 `git mv` 从 `apps/pens-ui/` 移到根，面板说明转 `docs/UI.md`，README 加 Layout/Running，DECISIONS 新增 D-009 并给 D-008 加迁移注；`apps/stage-app/` 未动；`apps/` 下现只剩 stage-app。
  验证：6 条 rename 全部保留历史；四个代码/配置文件 diff 为空；`node --check` 通过；迁移后 `index.html` 的 Chrome 渲染与迁移前 **SHA-256 完全一致**；远端 `main` 已复核为 `b41adc1`。
  未验证：Electron 仍未实跑（无二进制）；根目录 `npm start` / `package:win` 未执行。
  下一步：要接 stage-app（数字人/语音页起舞台）就单开条目；壳选型 D-001 仍等拍。
  日志：docs/logs/2026-11-pens/v0.4.0-panel-at-root/


- [ ] **DV-PENS-005 数字人接线：独立子窗 + 真舞台，去掉全部占位** `sev-P2`
  状态：done（已提交并推送：`4e302ec` `f5640a6` `81780fa` `dfe964f`，`main` = `dfe964f`）｜ owner: lead ｜ 开始: 2026-11-22 01:37 ｜ 完成: 2026-11-22 09:35 ｜ Scope: .workspace/pens/（index.html、main.cjs、preload.cjs、stage-session.cjs、stage-window.cjs、package-win.cjs、tools/smoke/、apps/stage-app/、README.md、docs/）、docs/logs/2026-11-pens/v0.5.0-digitalhuman-window/、TODOLIST.md
  结果：点「数字人」→ 舞台进程独立起在随机 loopback 端口，另开标题「数字人」的 BrowserWindow（独立 session partition、sandbox、无 preload、backgroundThrottling off、禁导航）；面板删掉语音伙伴/小游戏/数独与「游戏」页，13 项 / 3 页；面板「停止」关子窗；退出面板停舞台进程。
  验证：真 Electron 冒烟（`tools/smoke`）——子窗 `require`/`process` 均 undefined，canvas 964×721 渲出 Haru 待机，面板可见 61 fps、隐藏 61 fps，点停止后窗口归 1；`node --check` 6 个文件通过。
  未验证：普通桌面 `npm start`（本会话提权 + `%APPDATA%` 不可写，必须 `--no-sandbox --user-data-dir`）、`npm run package:win`、缺模型/缺 Core 表现、子窗鼠标交互、面板右侧滚动条。
  下一步：把 agent 控制舞台（说话/唤醒/停止）单开条目；`package-lock.json` 是否入库待定。
  日志：docs/logs/2026-11-pens/v0.5.0-digitalhuman-window/


- [ ] **DV-PENS-006 产品改名 DIVA-OLV（备注原 PENS）** `sev-P2`
  状态：done（已推送 `6a42311`）｜ owner: lead ｜ 开始: 2026-11-22 09:36 ｜ 完成: 2026-11-22 11:05 ｜ Scope: .workspace/pens/（index.html、main.cjs、package.json、package-win.cjs、README.md、docs/DECISIONS.md、docs/UI.md）
  结果：面板可见处全部改名为 DIVA-OLV（标题、wordmark、桌面 aria-label、应用页 hint、设置、随笔、画作文件名、打包产物名 `DIVA-OLV-win32-x64` / `DIVA-OLV-Demo-Windows-x64.zip`）；`package.json` 改 `diva-olv` / `DIVA-OLV` / `0.2.0`；README 抬头标注「原名 PENS」；D-011 记录「改产品名、不改项目词汇与 `window.pens` 桥」。
  验证：真 Electron 冒烟读到 `panel title=DIVA-OLV`，面板截图 wordmark 为 DIVA-OLV，`index.html` 里 `PENS` 出现次数 0。
  未验证：`npm run package:win` 未跑（产物名只在代码里改了）。
  下一步：无。
  日志：docs/logs/2026-11-pens/v0.6.0-diva-olv/


- [ ] **DV-PENS-007 移植 lobe-vidol 成 DivaVidol，进数字人板块** `sev-P2`
  状态：done（已推送 `0a19c2b` `6a42311` `87764a9`）｜ owner: lead ｜ 开始: 2026-11-22 09:38 ｜ 完成: 2026-11-22 11:05 ｜ Scope: .workspace/pens/（apps/diva-vidol/、app-window.cjs、vidol-session.cjs、vidol-window.cjs、preload.cjs、main.cjs、index.html、package-win.cjs、tools/smoke-vidol/、README.md、docs/）
  结果：`apps/diva-vidol/` = `lobehub/lobe-vidol` 0.30.0 快照（`fa50051`，`git archive` 取被跟踪文件，Apache-2.0 LICENSE 保留）；`vidol-session.cjs` 在随机 loopback 端口起 `next dev` 并等页面应答；窗口走新的公共件 `app-window.cjs`（独立 partition `persist:pens-vidol`、sandbox、无 preload、禁导航、固定标题 DivaVidol）；数字人页两张卡；面板「停止」关窗、退出面板停进程；依赖缺 `node_modules/next` 时明确报错而不是偷偷装。
  验证：面板实测两张卡、`panel tiles` 含 `vidol`；`tools/smoke` 重跑通过（数字人仍 61/61 fps，重构到 `app-window.cjs` 未回退）；DivaVidol 窗口端到端待依赖装完（npm 走公网，本例每个 tarball 300s+）。
  未验证：DivaVidol 端到端启动时长与页面截图、`npm run package:win`、无 Key 时聊天的表现。
  下一步：装完依赖后跑 `tools/smoke-vidol`，补日志与提交。
  日志：docs/logs/2026-11-pens/v0.6.0-diva-olv/（**内容已被 DV-PENS-008 取代**）


- [ ] **DV-PENS-008 DivaVidol 换成主人自己的 VRM 舞台（diva-stage-vrm）** `sev-P1`
  状态：done（已推送 `28a94ff`；**同步方向待主人定**）｜ owner: lead ｜ 开始: 2026-11-22 11:02 ｜ 完成: 2026-11-22 11:12 ｜ Scope: .workspace/pens/（apps/diva-vidol/、README.md、docs/DECISIONS.md、docs/UI.md、tools/smoke-vidol/main.js）、docs/logs/2026-11-pens/v0.6.1-diva-vidol-vrm/、TODOLIST.md
  结果：确认上一版传错项目（上游 lobe-vidol 快照 → 实为 `Desktop\diva-stage-vrm` 的工作副本，396 文件相对上游有真实改动、3D 教室 + VRM 角色）。`git rm` 掉 1113 个上游文件，换上 882 个源码文件；`public/assets|environments|vrma`（246 MB）本地复制并 gitignore；`node_modules` 做 junction 指向源项目；`IMPORT.md` 重写，D-013 记录、D-012 标记作废。
  验证：`tools/smoke-vidol` 通过——25s 冷启动、窗口标题 DivaVidol、canvas 1184×801、页面读出七个场景、`require`/`process` undefined、面板停止关窗后窗口归 1；`next dev` 日志 `Compiled / in 21.2s (17711 modules)` 无编译错误；远端复核 assets/node_modules 均 404。
  未验证：舞台互动（摸头/换场景/换动作/语音/换角色）、`npm run package:win`、生产构建、换机器从零装依赖、普通桌面 `npm start`。
  下一步：主人定「以后在 pens 里改」还是「在 diva-stage-vrm 改完再同步」；定了再决定 junction 是否换独立安装。
  日志：docs/logs/2026-11-pens/v0.6.1-diva-vidol-vrm/


- [ ] **DV-PENS-009 DivaVidol 设置里支持导入 VRM 人物** `sev-P1`
  状态：done（代码 + 端到端实测；**未提交**）｜ owner: lead ｜ 开始: 2026-11-22 12:24 ｜ 完成: 2026-11-22 13:05 ｜ Scope: .workspace/pens/apps/diva-vidol/（src/libs/localVrm/、src/store/character/、src/features/Stage/、src/features/CharacterViewer/、src/constants/characters.ts、src/locales/default/chat.ts、IMPORT.md）、README.md、docs/DECISIONS.md
  结果：设置抽屉「人物」页新增「导入 VRM」；模型存浏览器 IndexedDB（`diva-local-vrm`：meta 列表 + blobs 本体），`modelUrl` 用 `local:<id>`，加载前换 blob URL；导入即上台，下面「本机导入」可逐条删除，删当前人物退回莉莉娅；刷新后仍在。顺手补上一直缺的 `info.character` 文案（设置第一页签原来显示字面量）。D-014 记录「为什么存浏览器而不是 public/assets」。
  验证：`tsc --noEmit` exit 0；ESLint 无报错；Electron + CDP 真文件端到端通过（本地库 0→1、抽屉出现「本机导入」、`loadedCharacterId` 变 `local-…`、刷新后仍 `local-…`）；测完清掉 3 份测试模型，复核人物数回到「共 7 个」、默认人物正常。
  未验证：主人本人点系统文件对话框、超大模型/配额不足、导入人物的触摸与动作、打包版与普通浏览器里的持久化。
  追加（同日 19:00）：主人反馈导入的 `汐_VRM修正版_v4.vrm` 背对镜头、倒着走。根因是它是 VRM 1.0，而 `Model.loadVRM` 在 `VRMUtils.rotateVRM0` 之后又无条件写了 `scene.rotation.y = Math.PI`：对 VRM0 是重复赋值（无害），对 VRM1 多转 180°。删掉那次赋值即修复（VRM0 路径不变）。实测：汐 facingZ −0.0543 → +0.0541，walkTo 位移与朝向夹角余弦 +0.943（forward）；莉莉娅仍 +0.0201 / +0.943。见 D-015 与日志 `summary.md` 的「追加修复」、`verification.md` 第 5 节。
  追加（同日 19:50）：主人反馈「膝关节好像映射有点问题」。根因在 `StageJointLimits` 拿**髋骨局部 X 轴**当膝关节铰链轴——VRM0 与 VRM1 的髋骨静止朝向正好差 180°（实测莉莉娅髋骨局部 X/Z 在世界里是 (−1,0,0)/(0,0,−1)，汐是 (+1,0,0)/(0,0,+1)），于是汐的正常屈膝被读成反关节，限位每帧把胫骨掰回 3° 边界（`clamped` 恒为 2）；`forceKneeDeg` 正角在莉莉娅身上朝后、在汐身上朝前，直接证明轴反了。新增 `libs/emoteController/bodyFrame.ts`：用两条大腿的**世界位置**算身体右方向与前方（右腿−左腿、world up × 右方向），膝限位铰链轴与足底 IK 极点向量都改用它。修后两侧待机膝角 −3~−10°、走路深屈到 −55°，`clamped` 均为 0，膝盖恒朝前，`tsc` exit 0。见 D-016 与日志 `summary.md` / `verification.md` 第 6 节。
  下一步：等主人说提交；之后再考虑缩略图（加载后截一帧存进 meta）与导入进度提示。
  追加（同日 20:0x）：主人反馈「身高太高」。实测（世界包围盒，1 单位 = 1 米）：汐 总高 1.836 m（眼高 1.593、头顶骨 1.521、髋骨 1.148），莉莉娅 1.616 m（眼高 1.437、髋骨 0.894）——汐比内置人物高 22 cm，房间层高 3.21 m 属正常，所以是她本身高，不是房间小了。舞台目前没有身高/缩放入口，要不要给导入人物加一个「缩放到目标身高」的选项（例如 1.62 m ⇒ scale 0.88）等主人定。
  日志：docs/logs/2026-11-pens/v0.6.2-vrm-import/


- [x] **DV-ASSIST-005 首个真实消息来源 Gmail（done，2026-11-24）**。用户验收原话：「gmail验收接入通过，todolist可以关了」。授权与同步配置在「技能与连接器 → 内置能力」，轮询及匹配规则在「Superagent → 来源 → Gmail」。[Google OAuth 自助测试](docs/google-oauth-testing.md)。Slack、Teams 等后续来源仍按[个人助手设计](docs/personal-assistant-design.md)单独验收。


- [x] **DV-ASSIST-002 完整助手类 agent 横向差距盘点（历史研究已交付）** `sev-P1`
  目标：主人 2026-11-23 18:46「上次我们梳理出来了一批他们 openbot 之类的特性。你再去调研一下，为了实现一个完整的助手类agent，我们还差多少？」——按今天真实状态重算 11-05 那批 OpenDots/OpenBot 特性，并用 2026-11 八家主力的公开能力面当基准。
  状态：done（研究交付；2026-11-24 起按 DV-ASSIST-003 及其后续条目推进）｜ owner：本会话 ｜ 开始：2026-11-23 18:46 ｜ Scope：docs/research/assistant-agent-gap.md（新建）、docs/logs/2026-11-assistant-agent-gap/v0.1.0/、TODOLIST.md
  结论：**「有没有」不再是差距，差的是接线与产品面。**①13 条特性：Spaces ❌、每 Dot 电脑 ❌、每 Dot MCP + 写操作审批 ❌、Composio 外部账号 ❌；语音通话/具名伙伴权限/审批卡/形象 🟡；记忆、定时、QQ 渠道、自进化、genui 卡 ✅（部分更强）。②三条主链缺：**工具生态**（`dsh-mcp-client` 有包，base 只挂 `mcp-resources`，profile 一条没加）、**电脑操作**（browser-use ×3 + computer-use ×2 全未启用）、**主动开口**（只有到点梳理，没有「该不该说」与审批卡）。③距离（推断）：功能面 ≈75%、可用面 ≈60%；干活 ≈90%、代办 ≈40%、陪伴 ≈55%、常驻 ≈35%。④卡点：K1 MCP 谁批、K2 Windows 无真沙箱、K3 Spaces 撞唯一事实源、K4 主动撞「不打扰」哲学、K5 `benchmark/` 不存在没有评测。
  候选：D1 MCP 先接 1 个只读服务器（推荐）/ 3 个含写 / 不接；D2 浏览器只在独立 profile 开（推荐）/ 主 profile / 不开；D3 桌面 cua 二期（推荐）；D4 主动规则归 Superagent Policy、`dsh-daily` 只产候选（推荐）；D5 Spaces 以原文件系统为事实源（推荐）；D6 先做半双工按住说话（推荐）；D7 先塞 5 条 `harness_benchmark` 用例（推荐）。
  下一步：旧 D1–D7 保留为横向备选。本轮能力切片见 DV-ASSIST-004 至 010。
  验收：报告 §0 可独立判断先做哪三条；§3 每行能对到 §2 证据；§4 百分比明确标为估算；acceptance.md 的 B 组三条（MCP / 浏览器 / Spaces）主人已确认与认知一致。
  未验证：DSH browser-use / computer-use 在 Windows 能否跑；MCP 接上后的工具名与上下文占用；六家的 URL 是只读汇总未逐页复核；75%/60% 是估算。
  阻塞：无；历史候选若进入后续项目，再按具体依赖评估。
  日志：docs/logs/2026-11-assistant-agent-gap/v0.1.0/、报告 docs/research/assistant-agent-gap.md

- [ ] **DV-EVO-015 进化面板把 AutoDream（人格链）塞进「白日梦」（能力链）：两条链被读成一条** `sev-P2`
  状态: **done（2026-12-05 12:45 重启后核对 bundle）**｜ owner: lead ｜ 开始: 2026-12-05 11:35 ｜ 完成: 2026-12-05 12:45 ｜ Scope: plugins/dsh-evolution/src/client.js、tests/{evolution,evolution-daydream-panel}.test.mjs、docs/dream.md、TODOLIST.md、docs/logs/2026-12-evolution-dream-queue/v0.0.3-ui-split/
  来源：主人 2026-12-05「现在和白日梦跑到一起去了……白日梦指的是进化板块，只管能力；autodream指的是仅改变人格的链路。我感觉可能ui放置有点问题。」
  问题：v2 的「最近的梦」+「做梦提示词」被放进「白日梦」页，和 continual-harness 的能力数据同页，既没有边界说明也没有独立入口。
  修复：新增「AutoDream」tab（概览 / 白日梦 / AutoDream / 审批 / 条目 / 基准 / 设置）。人格链独占：边界说明 + 最近的梦 + 现在做一次梦 + 做梦提示词 + 旧请求归档；「白日梦」只留能力三卡（运行状态 / 最近精炼 / 已发布技能）+ 旧窗口归档，并加一行指向 AutoDream。DreamTab 自读 `/dream` + `/daydream`（归档失败不拖垮页面）；状态行改「冷却 12h / 空梦 2h」。
  验证：根仓 evolution/daydream 相关 **115/115**（新用例：白日梦切片不得含 `/dream`、`DreamPromptCard`、`最近的梦`；DreamTab 必须含 `/dream/run`）；插件 **37/37**；`node --check` 通过。
  已验证（重启后）：`dsh-evolution/client.js&rev=` 由 `ee8908…` 变 `eb8c1b9…`，bundle 内含 `['dream','AutoDream']`、`DreamTab` 与边界文案。视觉观感待主人看一眼；若仍觉得它不该在「进化」里，可升为独立侧栏页或搬进「人格」（跨插件，另立条目）。
  日志：docs/logs/2026-12-evolution-dream-queue/v0.0.3-ui-split/

- [ ] **DV-EVO-014 空梦仍被 12 小时冷却压住：2 小时短冷却被 `lastCompletedAt` 吃掉** `sev-P1`
  状态: **done（2026-12-05 12:45 重启后验证）**｜ owner: lead ｜ 开始: 2026-12-05 10:31 ｜ 完成: 2026-12-05 12:45 ｜ Scope: plugins/dsh-evolution/{src/dream.mjs,tests/dream.test.mjs}、docs/dream.md、TODOLIST.md、docs/logs/2026-12-evolution-dream-queue/v0.0.2-empty-cooldown/
  现象：主人 10:30 重启后，「进化 → 白日梦」显示「冷却中（一次完整的梦之后默认等 12 小时）」，下一次 20:22；而 08:22 的空梦按设计只该等 2 小时（10:22 早就过了）。
  根因：`settle()` 对所有非失败结局都写 `lastCompletedAt`（空梦/跳过同时写 `lastEmptyAt`，两者相同）；`dreamGate` 的 12h 分支只看 `lastCompletedAt` → 2h 一过又被 12h 关上。单测构造的 `lastEmptyAt` 状态没有同时带 `lastCompletedAt`，所以一直绿。
  修复：`dreamGate` 增 `empty`/`spent`——只有最近一次完成晚于最近一次空梦（真的出过提案）才吃 12h；空梦/跳过走 2h。单测补两断言（3h 前空梦 → eligible；3h 前出提案 → cooldown）；`docs/dream.md` 触发表同步。
  验证：插件 37/37；10:30 真机 `lastCheck.reason=cooldown` 与新判定离线复算 `eligible` 对照见日志；10:33 手动梦真机跑通（6 会话/33 条、12-02~05、empty、无候选）。
  已验证（重启后）：12:36:32 自动梦在 10:33 空梦后 2h 触发（旧 gate 会等到 22:33）；那次模型调用 `Request timed out.` 失败，12:44 手动重试成功（4 会话/52 条、`empty`），`consecutiveFailures` 归零。12:36 的失败是上游一次性超时，与 gate 无关。
  日志：docs/logs/2026-12-evolution-dream-queue/v0.0.2-empty-cooldown/
