# 验证 v0.1.0（阶段 A 纯函数）

> 每条都是实际跑过的命令与输出。没有输出的结论不写在本文件里。

## 一、纯函数测试

```
$ node --test tests/heartflow-*.test.mjs
ℹ tests 69
ℹ pass 69
ℹ fail 0
ℹ skipped 0
ℹ duration_ms ~120
```

分文件：

```
$ for f in tests/heartflow-*.test.mjs; do node --test "$f" | grep -E "^ℹ pass"; done
tests/heartflow-decide.test.mjs: ℹ pass 16
tests/heartflow-entry.test.mjs:  ℹ pass 15
tests/heartflow-ledger.test.mjs: ℹ pass 13
tests/heartflow-pool.test.mjs:   ℹ pass 25
```

## 二、全量回归

```
$ npm test
ℹ tests 1888
ℹ suites 10
ℹ pass 1881
ℹ fail 0
ℹ cancelled 0
ℹ skipped 7
ℹ todo 0
ℹ duration_ms 7659.79
```

7 个跳过里含一个 Windows-only 用例（`Windows executable lookup finds .exe files...`），
与本次改动无关，改动前就跳过。

## 三、新插件「挂着但不注册」是零风险态

这不是推断，是读源码 + 跑测试确认的：

```
$ sed -n '13,21p' tests/component-setup.test.mjs
  for (const directory of readdirSync(join(root, 'plugins'), { withFileTypes: true })) {
    if (!directory.isDirectory() || directory.name === 'surfcore') continue
    ...
    if (manifest.dsh?.bundle) assert.equal(registered.get(manifest.name), target, ...)
```

只对 `dsh.bundle` 存在的目录断言 —— 新插件没有这个字段，断言自动跳过。

```
$ node --test tests/component-setup.test.mjs tests/component-boundaries.test.mjs
ℹ tests 10
ℹ pass 10
ℹ fail 0
```

另外 `scripts/lib/component-setup.mjs:176` 的 `componentPackages()` 数组里不含
`dsh-heartflow`（本批没改这个文件），所以 `npm run setup` 不会把它接进 profile。

## 四、submodule 挂载状态

```
$ git submodule status plugins/dsh-heartflow
 d326289ad9a5dfd5ce1262f044beed563912a047 plugins/dsh-heartflow (heads/main)

$ cd plugins/dsh-heartflow && git log --oneline -1
d326289 feat(heartflow): land the pure world-pool, ledger and decision contracts

$ git status --short
（空 = 工作区干净）

$ git remote -v
origin	https://github.com/vivy-dsh/dsh-heartflow.git (fetch)
origin	https://github.com/vivy-dsh/dsh-heartflow.git (push)
```

`.gitmodules` 新增条目（已 stage）：

```
$ git diff --cached .gitmodules
+[submodule "plugins/dsh-heartflow"]
+	path = plugins/dsh-heartflow
+	url = https://github.com/vivy-dsh/dsh-heartflow.git
```

## 五、上游 sha256 与行数（重算，不使用文档里的旧值）

```
$ cd plugins/surfcore
$ for f in kernel/purpose/index.js kernel/attention/turn-guard.js kernel/closure/index.js \
           kernel/conversation/index.js kernel/conversation/summary.js kernel/senses/schema.js; do
    printf "%s  %6s  %s\n" "$(git show e0c591e:$f | shasum -a 256 | cut -d' ' -f1)" \
                          "$(git show e0c591e:$f | wc -l | tr -d ' ')" "$f"
  done
3377aa3a91607475fb4be3faa6466c19be510a27b6235a681a8e1d4fe79e6d9d     221  kernel/purpose/index.js
ab983432b4707957f6398c88876d423d850dc4e79fface1a988ef135b5341b95      64  kernel/attention/turn-guard.js
52cb17a5016a53efd0c113eb3872fcfdea6dc3076865aaafc89766b07990c867     100  kernel/closure/index.js
d4ad149bdabc6c0897648abdb4e5bc08eb6edba0a1f1445aaab667cf60e034d8     200  kernel/conversation/index.js
61fd5a8c47d9ba94a4d2701621fb41d04a6b6e282f12ece2c29361bcf82432ce      93  kernel/conversation/summary.js
045469d0c1c48ada2338e12e3c49e5cb473f9d2d962c8e65e90a0402b106fe88      47  kernel/senses/schema.js
```

合计 **725 行**。`design.md` 原写「约 800 行」、§8.1 写 purpose「305 行」，均已改为实测值。

## 六、LICENSE 比较（更正一处旧说法）

```
$ cd plugins/surfcore && git show e0c591e:LICENSE | shasum -a 256
8a1bf35a46adba79049ab26d69b6b0f1e02c358e0a043f4aa7be533a2d82beef  -
$ wc -c /tmp/surfcore-LICENSE.txt
   13085

$ shasum -a 256 plugins/memory/LICENSE      # 相对仓根
4f6e6af70a3c1cfc06ad3c9fe09abfb142d02d99abae28b0b22128b7a2d90e39  plugins/memory/LICENSE
$ wc -c plugins/memory/LICENSE
   12934

$ tr -d '\r' < /tmp/surfcore-LICENSE.txt > /tmp/a.txt
$ tr -d '\r' < plugins/memory/LICENSE > /tmp/b.txt
$ diff /tmp/a.txt /tmp/b.txt && echo identical
identical
$ wc -l /tmp/a.txt /tmp/b.txt
     151 /tmp/a.txt
     151 /tmp/b.txt
```

结论：**正文 151 行一致，行尾不同（CRLF vs LF）**，sha256 因此不同。
旧说法「逐字相同」若按字节理解是错的，已改为「正文一致、行尾不同」，权威记录在
`plugins/dsh-heartflow/PROVENANCE.md` §2.2。

## 七、submodule 计数（更正 AGENTS.md §0）

脚本按 `.gitmodules` 分类核过：

```
total 27
upstream 3   ['deepseek-harness', 'plugins/surfcore', 'superagent']
third    2   ['third-party/dsh-context', 'third-party/genui']
pens     1   ['desktop-shell/pens']
own     21   (vivy-dsh/* 其余，含新增 plugins/dsh-heartflow)
check   27 ✓
```

另核 `third-party/dsh-oil-ui` 已不是 submodule：

```
$ git ls-files --stage third-party/ | head
160000 a37a72cb... 0	third-party/dsh-context
160000 92209256... 0	third-party/genui
100644 3f62479a... 0	third-party/pins.json
```

只有两个 gitlink，没有 `dsh-oil-ui`；它只是 `.gitignore` 里保留的本地检出。

## 八、三条测试先红后绿的记录（防「改测试迁就实现」）

| 现象 | 当时的判断 | 处置 |
| --- | --- | --- |
| `who.room: 88123456` 被丢弃 | 这是实现错，不是测试错：QQ 群号常是数字，丢掉它等于丢掉「哪个群」 | 改 `normalizeWho` 接受数字 |
| `isExpired` 把 `staleAfterMs` 也当淘汰窗口 | 我读错了设计：§3.2 说「渲染时标 stale **并写进题面**」，没说淘汰 | 拆成 `isExpired`（ttlMs）与 `isStale`（staleAfterMs），改实现 |
| `[{"choice":"idle"}]` 被当合法输入 | 剥壳等于偷偷支持第二种格式，而协议里没写 | 改解析器判 `bad-shape`，不剥壳 |

三次都是改实现或补齐两条并存语义，**没有一次把断言改宽松来迁就代码**。

## 九、未验证（逐条列出，不得默认通过）

1. **真实模型产出合法 JSON 的比例 —— 零样本。** 本批只测了解析器对构造输入的行为。
2. **`capability-hub` 的 `decision` 插槽**：仍然只有声明，无 adapter、无 `/decision` 路由。
3. **真机独立 session 可见性**：本批无相关代码。
4. **`pool.prune` 的 `maxEntries` 分支**只在临时目录（3–6 个文件）测过，未在几百文件的真实目录观察。
5. **跨时区**：`design.md` §2.1 说安静时段按宿主本地时区，本批无时钟代码，未验。
