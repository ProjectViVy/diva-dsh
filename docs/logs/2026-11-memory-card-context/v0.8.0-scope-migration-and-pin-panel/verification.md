# 验证记录 — DV-MEM-009

所有命令在仓库根目录执行。时间：2026-11-30 09:00–09:10 UTC（17:00 +0800）。

## 1. 全局 git 凭据（主人第 3 项决策）

根因不是「没登录」，是全局配置里有一行空值把 helper 链清空了：

```sh
$ git config --global --list | grep credential
2:credential.helper=          # ← 空值 = 清空 helper 链
$ git config --system --list | grep credential
1:credential.helper=osxkeychain   # ← 系统级本来有，但被上面那行抹掉
$ printf 'protocol=https\nhost=github.com\n\n' | git credential-osxkeychain get
password=<已设置>
username=mastwet              # ← 凭据一直都在 keychain 里
```

修复与验证（不带一次性覆盖）：

```sh
$ git config --global credential.helper osxkeychain
$ git -C plugins/memory push --dry-run origin main
Everything up-to-date          # ← 通过
```

## 2. 迁移前判据（dry-run）

```sh
$ node scripts/migrate-scope.mjs --dry-run
卡内记录 63 条；命中迁移判据（scope=qq 且 conversationKey 为空）59 条。
  · 2026-11-04T19:17:15.646Z  event  目标：用 recap 插件替代压缩调参…
  · 2026-11-04T20:03:32.957Z  event  目标：删掉「初次相遇」的自动指定…
  · 2026-11-04T21:45:45.050Z  event  目标：厘清 superagent/session 分工…
  · 2026-11-04T22:17:16.315Z  event  目标：由 dsh-local-memory 统一注入…
  · 2026-11-04T22:21:50.454Z  event  目标：让 QQ 链路在 Mac 上接入 DSH…
  … 其余 54 条略
--dry-run：未写任何文件。
```

## 3. 迁移执行

```sh
$ node scripts/migrate-scope.mjs --apply
备份 → .artifacts/dsh-home/memory/backups/memory-card-2026-11-30T09-03-31-405Z-5e4430e7-….json
迁移完成：59 条 → local。复查 scope 分布 {"local":62,"qq":1}；残留未迁移 0 条。
派生文件已按同一套原子写重写（memory-card.md / memory-card-prompt-qq.md / memory-card-prompt-bili.md）。
```

派生渲染复核：

```sh
$ ls -la .artifacts/dsh-home/memory/data/memory-card-prompt-*.md
     0B  memory-card-prompt-bili.md
  4133B  memory-card-prompt-qq.md        # 迁移前 1420B

$ head -6 .artifacts/dsh-home/memory/data/memory-card-prompt-qq.md
【记忆卡 · 你自己的记忆】
## 最近记得的
- 2026-11-30 [清楚] 六处提交已完成：三个子仓与根仓各两次…
```

未迁移的那条确认是有 key 的：

```
owner | key: "private:1136523089" | 你现在是哪条链路回复的？主session还是子session还是什么
```

`meta` 审计字段：

```json
{"at":"2026-11-30T09:03:31.408Z","from":"qq","to":"local","count":59,
 "reason":"legacy recap 无 conversationKey，QQ 侧不可达；主人 2026-11-30 决定全部迁移",
 "recordIds":"(59 ids)"}
```

## 4. 锚点漏洞的现场证据

```sh
$ node -e '...统计 provenance.externalId 前缀...'
锚点类型: {"manual:":62,"17bd2188-…:":1}
pinned 数: 0
anchors 数: 0
```

零条 `session:`。修复前 `tools.mjs` 全部是 `async execute(args)`，`grep -n "sessionId" src/tools.mjs` 无任何命中。

## 5. 测试

```sh
$ node --test tests/memory-card-tools.test.mjs
✔ remember stamps the calling session, so the entry traces back to that conversation
✔ remember degrades to a content hash when no usable session id is available
ℹ tests 14 | pass 14 | fail 0

$ node --test tests/memory-plugin.test.mjs
✔ the panel can list and decide permanent-pin proposals, but cannot mint one
ℹ tests 235 | pass 235 | fail 0

$ node --test tests/memory-*.test.mjs tests/actmem-*.test.mjs tests/mempalace*.test.mjs
ℹ tests 508 | pass 508 | fail 0
```

全量：

```sh
$ npm test
ℹ tests 1831 | suites 10 | pass 1824 | fail 0 | cancelled 0 | skipped 7
```

基线 1828/1821/0/7 → 新增 3 条用例（2 条锚点 + 1 条面板路由），0 回归。

## 6. 语法

```sh
$ node --check src/client.js && node --check src/http.mjs && node --check src/tools.mjs
全部 OK
```

## 7. 一次自己造成的返工（记录在案）

给 `http.mjs` 插入新路由时，第一次 `edit` 把 `owner-alert` 的整个处理体替换掉了，只剩一行 `if`。`node --check` 不会报（语法本身合法），是靠回读上下文发现的，随后同一次会话内补回并加了注释。教训：改这种密集 `if` 链，`old_string` 只取「锚点行」而不是「整块」，或者改完立刻回读该区域。
