# v0.1.0 dsh-im 源码级实装：fork 检出 + 两处检查缺陷根治

- 状态：已交付（源码级检出、构建、pin、检查器修复、测试）；**未注册进 profile、未重启**，故面板与运行期行为零变化
- 范围：`third-party/dsh-im`（新 submodule，pin `c4b1aa1` / `v5.12.0`）、`third-party/pins.json`、`scripts/lib/third-party.mjs`、`scripts/setup-third-party.mjs`、`tests/third-party-setup.test.mjs`、`README.md`、`AGENTS.md`、`TODOLIST.md`
- 验证：根仓 `tests/third-party-setup.test.mjs` **19/19**；反向对照（回退 `third-party.mjs`）同一文件 **16/19**，失败的正是本轮新增的三条；`setup-third-party.mjs --check` 三插件逐项就绪（`dsh-im` 仅差「未注册」）；dsh-im 自身 `npm test` **5304/5306**（2 项为环境所致，见下）；源码构建字节与上游发布 `lib/` 一致
- 未验证：装进 profile 后的真实装配（需 `npm run stop` + `npm run setup:third-party` + `npm start`）；QQ/飞书真实链路；面板侧渲染
- 下一步：主人自行停服 → `npm run setup:third-party` → `npm start`，按 `acceptance.md` 验收
- 回滚：`git submodule deinit -f third-party/dsh-im && git rm -r --cached third-party/dsh-im`，并从 `pins.json` 删掉 `dsh-im` 条目；检查器改动是纯增量，可单独回退

## 改了什么

### 1. dsh-im 进了第三方源码级档（不是新造安装器）

`third-party/` 本来就是「社区插件源码级 + 版本锚定」档：submodule 检出、`pins.json` 钉 tag、`setup-third-party.mjs` 装依赖并构建、最后 `dsh plugin add link:` 注册进 profile。
dsh-im 需要的正是这同一套，所以复用，不新建第二套安装路径（多快好省里的「先复用、再新增」）。

fork `vivy-dsh/dsh-im` 检出到 **upstream release commit `c4b1aa1`（v5.12.0）**，不是 fork 的 `main`（`9642128`）。
理由：fork `main` 比 v5.12.0 多 1 个提交、25 个文件、+1372/−427 行，且 `package.json` 版本号仍是 5.12.0 —— 一个「版本号没变的未发布改动」是最难追的状态。pin 到发布点，将来要跟进再单独升级。

### 2. 精确版本键被误判（真缺陷，已修）

dsh-im 的兼容声明是**精确列表**：`{"0.2.0-rc.2", "0.2.1-rc.2", "0.2.2-rc.5", "0.2.3-alpha.3"}`，没有 `+`。
而 `satisfiesRelease()` 原先只认 `x.y.z+` 形式，**裸版本号直接抛错**，于是 dsh-im 会被判成「不兼容」。

修法：`+` 仍是下界，裸版本按**精确匹配**。这不只是为了让 dsh-im 通过——把裸键当下界会反过来声称兼容从未测试过的版本，方向错得更危险。

### 3. ESM-only 依赖被误报缺失（真缺陷，已修）

`@tencent-connect/qqbot-nodejs` 的 `exports` 只有 `import` 条件、没有 `require`，于是 `createRequire().resolve()` 抛 `ERR_PACKAGE_PATH_NOT_EXPORTED`，检查器把**已装好的**依赖报成「未安装」，setup 会在此中断。

修法：仅在该错误码下改用 `findPackageJSON()` 判断「包是否在盘上」。这里要回答的问题是「装没装」，不是「CJS 出口能不能用」——后者是插件自己的运行期问题。

### 4. 锁文件决定包管理器（真缺陷，已修）

dsh-im 只带 `package-lock.json`，而 setup 里写死 `pnpm install --frozen-lockfile`，会直接 `ERR_PNPM_NO_LOCKFILE`。
修法：先看目录里的锁文件，`package-lock.json` 走 `npm ci --ignore-scripts`（同样冻结、且与本仓「不跑安装钩子」一致），`pnpm-lock.yaml` 走原路径。

## 影响面

- **用户可见行为：无。** 没有注册进 profile，3082 不加载 dsh-im。
- **数据：无写入。** 只在 submodule 内 `node_modules/` 与 `lib/`（后者被上游跟踪，构建后字节一致）。
- **性能：无。**
- **依赖方：** `setup-third-party.mjs` 的下一次运行会首次为 dsh-im 装依赖（126 MB `node_modules`）并构建（约 11 s）。
- **重启要求：** 本轮无。要真正加载需主人停服后注册再启动。

## 未验证

1. **真实装配**：`ctx.inject(['connection','credentials','typertGateway'])` 三个服务在 `superagent-local` 是否都在。已确认 DSH 本体提供后两者（`packages/credentials/credentials`、`packages/api/gateway`），但**没有在真宿主里装过一次**。
2. **面板渲染**：`dsh.client.inject` 列了 5 个客户端包，当前 profile 的 `node_modules/@deepseek-ai` 是**空目录**（0 项），client 侧注入能否解析未验证。
3. **QQ 入站**：dsh-im 的 `consumeInbound` 在 v5.12.0 仍**只有飞书**（`multi-bot-controller.mjs:617`，别处零实现）。所以「dsh-im 的 QQ 收消息交给编排器」这件事**依旧做不到**，与 2026-11-10 调研结论一致，不是本轮引入的问题。
4. **dsh-im 自身测试 2 项失败**，均为本机环境而非代码：
   - `switching workspace…`：`TMPDIR` 过长（`.artifacts` 启动器把 tmp 指到 `diva-dsh-tmp/<hash>`），路径被测试自身截断比较；`TMPDIR=/tmp` 复跑 **26/26** 通过。
   - `Feishu verification…HTTPS_PROXY`：宿主环境有 `NO_PROXY=…,127.0.0.1,…`，代理测试走不到代理；`env -u NO_PROXY -u no_proxy -u NODE_USE_ENV_PROXY` 复跑 **5/5** 通过。

## 备注

**备选方案与取舍**：也可以把 dsh-im 放进 `user-plugins/`（私有档，不入库）。没选它，因为 dsh-im 不是「只给自己用的实验」，它需要版本锚定与可复现构建——那正是 `third-party/` 存在的理由；放 `user-plugins/` 就等于失去 pin，下次 clone 拿到的是 `main`。

**为什么不挂到 `plugins/`**：那是「我们自己的仓」，dsh-im 是上游 fork，按 AGENTS §1 的分档应该留在 `third-party/`。

**Submodule 的 tag 是外部事实**：fork 里**没有** `v5.12.0` 这个 ref（`git ls-remote --tags` 为空），`pins.json` 的 `tag` 记的是上游发布点，`why` 字段已写明这一点，避免下一个人以为 `git describe` 应该能解析。
