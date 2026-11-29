# 决策记录：多 Agent 人格发布用 git 承担清单、历史与回滚

- 日期：2026-11-21（Asia/Shanghai）
- 性质：**决策记录**。未改任何代码、未创建仓库、未配置远程、未实施。
- 触发：主人 2026-11-21「发布清单历史回滚很简单，我建议你用 git 来做」；前序讨论为「多 agent 接线时，每个项目的人格/灵魂文件格式都不一样，我们可能的差异点是自动更新这些文件」。
- 关联：`agent-memory-wiring-and-representations.md`（同日记忆系统结论，§12）、`~/Desktop/laputa-garden/README.md`（契约层三缺口）、skill `garden-laputa-architecture`（跨宿主被显式推迟的条款）、`laputa-persona-contract.md`（DIVA 时代七件套语义）。

---

## 0. 结论

**git 承担「产物清单 + 历史 + 回滚 + 漂移检测」，我们的追加账本承担「授权、审批、证据」。两者用一个 pin 文件连接。**

三条理由：

1. **回滚不需要自造逆操作**。一次发布 = 一个 commit；回滚 = `git revert`（干净时）或按 blob 恢复（脏时拒绝）。原设计想要的 `commit{ops, inverse, checks}`（`laputa-garden/README.md` 已把它列为缺口）可以不再实现。
2. **漂移检测本来就是 git 的强项**：人改了目标文件 → `git status` 立刻可见，比我们自建的 digest 文件更直接。
3. **但审批不能进 git**。commit 可被 rebase / amend / force-push / gc 改写，而「谁批准了这次人格变更」必须不可改写——这条只能留在我们自己的追加账本（Evolution records / persona history 的既有位）。

一句话：**git 记字节，账本记授权；pin 把两者钉在一起。**

---

## 1. 要解决的问题与既有覆盖度

### 1.1 问题

多 agent 接线时，每个宿主的人格载体不同（Hermes 是 `SOUL.md`，Codex 是 `AGENTS.md`，Claude Code 是 `CLAUDE.md`，OpenClaw / DSH superagent 各有各的），且**同一个人的多个人格项目之间格式也各不相同**。于是需要的不是「一份人格文件」，而是：

```
规范源（正文不透明、按 file key 授权）
   → 宿主适配器（目标路径 / 允许形状 / 生效边界 / 可写性）
   → 发布（历史、回滚、漂移）
```

### 1.2 既有设计覆盖了什么（引原文位置）

| 事项 | 是否覆盖 | 证据 |
| --- | --- | --- |
| 人格源正文不透明、靠正文之外的 file key 授权、确定性装配成宿主原生文件 | **有** | skill `garden-laputa-architecture`:17 |
| `personas/<persona_id>/` 角色目录 + 绑定 revision + 未知键/路径逃逸/版本漂移 fail closed | **有** | 同上:17、:41 |
| 保护文件（MISSION / REDLINE）不得被自动改写；一次只替换一个可自动写文件 | **有** | 同上:41 |
| **跨宿主框架 / 第二宿主可移植性** | **明确推迟** | 同上:15「Do not lead with … a cross-host framework」；:58「Defer general interfaces and second-host portability until a real consumer justifies them」 |
| **自动更新别的项目的人格文件** | **无** | 全仓无对应决策；与「不做第二真相源」「变更要人审」两条红线冲突，需新决策 |
| 人格格式被写死为七件套（IDENTITY/RELATIONSHIP/REDLINE/USER/WORLD/DREAM/DARK + 字数上限 + history） | 有（历史语义） | `laputa-persona-contract.md` §Storage layout、§Contract numbers |

结论：**机制种子有，跨宿主接线没有，自动写别家仓库没有。**

---

## 2. 决策

| # | 决策 | 说明 |
| --- | --- | --- |
| **D1** | git 是**产物账本** | 每次发布一个 commit；历史、diff、blame、回滚、漂移检测都用 git，不另建存储 |
| **D2** | 我们的追加账本是**授权账本** | 记录：谁批的、基于哪批 evidence refs、checks 结果、pin 的摘要。**不进 git** |
| **D3** | 用 `publication pin` 做 CAS | 每目标文件记 `path / blob_sha / last_commit / approval_ref`；写入前比对磁盘当前 blob 与 pin，不一致 → `drift`，拒绝覆盖 |
| **D4** | 一次发布 = 一个 commit；跨宿主 = N 个 commit + 一条汇总 | 单仓原子，跨仓**不原子**；部分成功必须如实上报（沿用 generated / applied / persisted / effective 四态区分） |
| **D5** | 只在本机 commit，**不自动 push**；写别人的仓库要 per-repo 显式授权 | 沿用既有「自动 commit 不 push」的约定；push 与 commit 是两个独立事实 |
| **D6** | **发布与回退只能由人在管理页面手动点击**；agent 不获得 publish / rollback 能力，工具面也不注册 | 主人 2026-11-21「这些内容最好都是在管理页面手动点击才能够操作的，特别是涉及到回退之类的东西就不开放权限给 agent」 |

---

## 3. 具体机制（实施时照此做）

### 3.1 commit 形状

```
persona(<persona_id>): publish 3 file(s) from source rev <rev>

Persona-Id: songbai
Persona-Role-Dir: personas/songbai
Source-Digests: identity.md=sha256:…, relationship.md=sha256:…
Target-Paths: SOUL.md, HOST.md
Approval-Ref: evo_pub_<id>
Checks: provenance,diff,rollback
Tool: garden-publisher/0.1.0
```

trailer 字段是机器可读部分；**人类可读的一句话在最上面**。审批号只是引用，审批内容不进来。

### 3.2 不改用户工作区的写法（需要时）

当目标是**别人的仓库**、且不想动对方的 index / 工作区时，用 plumbing 而不是 `git commit`：

```bash
GIT_INDEX_FILE=/tmp/pub.idx git read-tree HEAD
BLOB=$(git hash-object -w --path <path> <file>)
GIT_INDEX_FILE=/tmp/pub.idx git update-index --index-info   # 100644 <blob> <path>
TREE=$(GIT_INDEX_FILE=/tmp/pub.idx git write-tree)
COMMIT=$(git commit-tree "$TREE" -p HEAD -F /tmp/msg.txt)
git update-ref refs/heads/<branch> "$COMMIT" <old-head>      # CAS：old-head 不匹配即失败
```

`update-ref` 的第三个参数就是天然的 CAS 闸门。之后由**人**或显式步骤把工作区同步到新 HEAD；我们绝不替人 checkout。

### 3.3 字节一致性（否则 digest 会骗人）

- 人格文件必须钉住换行：目标仓 `.gitattributes` 加 `<persona glob> -text`（或直接以 **git blob sha** 作为 digest 源，而不是工作区字节）。
- 现状参考：DSH 仓 `.gitattributes` 只有 `patches/*.patch -whitespace`；`laputa-garden` **没有** `.gitattributes`；本机 `core.autocrlf` 未设置（默认 false）。跨平台（Windows 侧仓库）必须显式钉住。
- persona 契约本来就要 CRLF→LF + NFC 归一化（`laputa-persona-contract.md` §Contract numbers），git 层不钉住就会在 Windows 上产生假 drift。

### 3.4 漂移检测（三方差）

| 比较 | 含义 | 处置 |
| --- | --- | --- |
| 磁盘 blob ≠ pin.blob | 有人改了目标文件（或我们上次没写全） | 报 `drift`，拒绝发布，等人确认 |
| HEAD ≠ pin.last_commit | 目标仓有了新提交（人或别的 agent） | 报 `behind/ahead`，不自动合并 |
| commit 内 blob ≠ 磁盘 blob | 写完但工作区没同步（plumbing 路径） | 报 `applied-pending-sync`，不谎称生效 |

### 3.5 回滚

- **干净**（磁盘 == HEAD == pin.base 之后无新提交）→ `git revert <commit>`，产生新 commit，历史只增不减。
- **脏或已前进** → **拒绝**，上报冲突点。**不做三路合并、不 `checkout --force`**：回滚人格文件不能顺手丢掉人刚写的东西。

### 3.6 面板操作与权限分层（D6 的落地）

**能做的分工**

| 角色 | 可以做 | 不可以做 |
| --- | --- | --- |
| agent（模型） | 产出候选：读源、算 digest、生成目标文件字节、渲染 diff、提出发布建议 | apply / publish / revert / push，**任何写目标文件或改指针的动作** |
| 人在面板 | 预览 diff、看 pin 与 drift 状态、点「发布」、点「回退」 | —— |

**四条硬要求**

1. **工具面不注册**：`publish` / `rollback` / `push` 不出现在 agent 的工具清单里。这是第一层，不是全部。
2. **服务端校验 principal**：光靠「不注册工具」挡不住——DSH agent 有 `terminal` / `browser`，能直接打 loopback HTTP。所以面板路由必须要求 operator 能力（本地 capability token 或等价物），agent 的 token 拿不到该 scope。**前端不显示按钮 ≠ 权限边界。**
3. **回退比发布更严**：多一道强确认（输入确认词或勾选「我知道会丢失哪些未提交改动」），并强制显示目标 commit 与将被覆盖的文件。发布可以一键，回退不行。
4. **审计记人**：`actor = user` + 面板会话标识 + 目标 commit + 理由；不写「agent 决定发布」。

**既有先例与它的不足**

- 已有：审批页 `/decide` 与 `/rollback` 已经带 `confirm: true`（`plugins/dsh-evolution/src/client.js:822`、`:834`）；`/rollback` 要求 `skillId` + `confirm`；memory 面板的破坏性动作走 `window.confirm`（`plugins/memory/src/client.js:182` 起多处）。
- 不足：evolution HTTP 的守卫只有**同源 + loopback host + `connection.requestRejection`**（`plugins/dsh-evolution/src/http.mjs:222`、`:228-231`），**没有 operator 主体概念**。今天任何能连到 loopback 且拿到有效连接的调用方都能 POST `/decide`——这正是 1.2 节记的「`X-Garden-Actor` 只是审计字段，不是授权」同一种病。
- 所以 D6 的真正工作量不在按钮，在**补一个 operator 能力层**。

**对上一轮说法的影响**

「自动更新每个项目的人格文件」这个差异化描述要改写：**不是 agent 自己去改，而是「人一键发布到 N 个目标」**。自动化的部分是「装配 + 计算 + diff + 提交」，不是「决定要不要改」。

---

## 4. 陷阱与对策（每条都会真的踩到）

| # | 陷阱 | 后果 | 对策 |
| --- | --- | --- | --- |
| 1 | git 历史**不是**不可变的（rebase / amend / force-push / `gc --prune` / shallow clone / reflog 过期） | 把「可回滚」建立在 git 上，等于假设别人不改历史 | 保护分支 + 禁 force-push + pin 里记 HEAD；被改写时靠 pin 不匹配报警，而不是假装没发生 |
| 2 | `core.autocrlf` / 编辑器改换行 / BOM | digest 与磁盘不一致，产生假 drift；跨平台尤甚 | `.gitattributes -text`，或一律以 blob sha 为 digest 源 |
| 3 | index 脏、git hook 改写文件、filter/smudge | 提交进去的字节 ≠ 我们以为写进去的字节 | 提交后**回读 blob 校验**，不信「写成功」 |
| 4 | 跨仓无事务 | A 仓成功 B 仓失败 | 每仓独立 commit + 汇总记录 + 四态上报；**绝不声称跨仓原子** |
| 5 | 目标仓工作区脏 | 我们一 checkout 就覆盖别人的未提交工作 | 脏则拒绝（fail closed），只报状态 |
| 6 | 把审批写进 commit | 审批可被改写 = 审计失效 | 审批留在追加账本，commit 只引用 `Approval-Ref` |
| 7 | 子模块 / 忽略规则 | 目标文件可能被 ignore 或属于 submodule，提交不进主仓 | 发布前校验 `git check-ignore` 与 `git ls-files --error-unmatch` |

---

## 5. 被否决的方案

| 方案 | 否决理由 |
| --- | --- |
| 自造 `commit{ops, inverse, checks}` 账本（`laputa-garden` 原缺口） | 逆操作要逐个操作用手写，等价于重造一个更差的 git；回滚、diff、三方检测都得自己实现 |
| 纯 DB 账本、不用 git | 拿不到 diff/blame/工具生态；仍要自己实现「多文件原子 + 回滚」 |
| git 当**唯一**账本（审批也进去） | commit 可被改写，授权链失效 |
| 直接覆盖目标文件、靠备份目录 | 无历史、无粒度回滚、无漂移检测 |

---

## 6. 与既有缺口的关系

1. **`laputa-garden` 契约层**：`README.md` 列的第三缺口「缺 `commit{ops, inverse, checks}`」在 D1 之后**不需要实现**；契约层只需一个窄接口：

   ```rust
   trait PublicationTarget {
       fn read_blob(&self, path: &str) -> Result<Option<Vec<u8>>>;
       fn commit(&self, paths: &[(&str, &[u8])], message: &str) -> Result<String>; // 返回 commit sha
       fn head(&self) -> Result<String>;
       fn revert(&self, commit: &str) -> Result<RevertOutcome>;
   }
   ```

   逆操作交给 git，契约只声明「可发布、可回滚、可读回」。
2. **Evolution PublicationRecord**：`owner_ref` 之外增加 `target_commit`（git sha）与 `target_repo`。现有 `records.mjs:70-100` 的 `ownerRefFields` 是白名单，需要扩；这属于 authority 语义改动，**需单独授权**。
3. **人格 history（七件套）**：与 git 并存不冲突——persona history 记「源文件的 rev + 摘要」，git 记「宿主产物的字节历史」。两者都不是对方的重放来源。

---

## 7. 未决（需主人拍，逐条影响设计）

| # | 待拍 | 为什么必须你定 |
| --- | --- | --- |
| Q1 | **目标宿主清单与生效边界** | 决定适配器表结构。Hermes 主 profile 已知需新 session 生效；子 profile / Codex / Claude Code / OpenClaw / DSH superagent 均未实测，不能猜 |
| Q2 | **哪些仓库允许我们 commit** | 写别人的仓库 = 在别人项目里当 writer，必须 per-repo 授权 |
| Q3 | **是否允许 push** | commit 与 push 是两个事实；默认不 push |
| Q4 | **人格源放哪** | 共享目录 vs `personas/<id>/`；决定 pin 的归属与权限边界 |
| Q5 | **跨 agent 的审批域** | 改 A 的宿主人格该由谁批；现有 `personas/<id>` + binding 可承载，但审批归属未定义 |
| Q6 | **operator 能力层怎么做** | D6 的成败在这：本地 capability token / 系统登录 / 本地文件令牌，三选一。现有 evolution 守卫只有同源 + loopback，没有主体 |

---

## 8. 本次不做什么

- 不建仓库、不配 remote、不写任何目标文件
- **不把 `publish` / `rollback` / `push` 注册成 agent 工具**（D6），也不在面板之外提供任何写入口
- 不改 `laputa-garden` 代码（`PublicationTarget` 只是本文的接口建议）
- 不改 Evolution 的 `ownerRefFields`（属 authority 语义，等授权）
- 不做 watcher / daemon（沿用「不做 fs.watch」的既有取舍）
- 不自动 push

---

## 9. 证据索引

- 既有设计条款：skill `garden-laputa-architecture` 第 15 / 17 / 41 / 58 行
- 人格七件套与 history 语义：skill reference `laputa-persona-contract.md`（§Storage layout、§Contract numbers）
- 契约层三缺口：`~/Desktop/laputa-garden/README.md` §已知缺口
- `OWNERS` 与 `ownerRefFields` 白名单：`plugins/dsh-evolution/src/records.mjs:70-100`
- 字节一致性现状：DSH 仓 `.gitattributes`（仅 patch 规则）、`laputa-garden` 无 `.gitattributes`、本机 `core.autocrlf` 未设置、`git version 2.54.0`
- 同日记忆侧结论（同一条骨架：权限门 + 追加账本 + 人审 + digest）：`docs/research/agent-memory-wiring-and-representations.md` §12
