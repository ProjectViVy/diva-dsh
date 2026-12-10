# dsh-msp 0.5.0 安装进本机 DSH（superagent-local）

## 目标

主人 2026-11-27 17:22：「安装这个插件进入dsh：https://github.com/msp-world/dsh-msp」。

仓库说明：MSP 网络（本机 `<home>/.msp/nodes` 下的节点宣告文件）里每个节点的工具与
原生 `msp/a2a` 技能，投影成 DSH 工具；附带一个左栏 MSP 面板页、通知三条开关与
signals 入会话。MIT、零 npm 依赖、`lib/` 已预编译（安装不需要构建链）。

## 实际做法（与本仓三档规则的关系）

装法用 DSH 自带的 `plugin_manager install_bundle`，spec `dsh-msp@0.5.0`（npm 正式包，
正是该 GitHub 仓恢复的那个版本；仓 README 的首选命令也是从 npm 装）。

没有走本仓 `third-party/` 档：那一档的检查器（`scripts/lib/third-party.mjs`）要求包自己
声明 `dsh.compatibility.dshReleases` 或 `engines.dsh`，dsh-msp 两个都没写，登记会被判
`compatibility: the package declares no ...` 拒掉。也没有塞进 `user-plugins/`：那是给
「只给自己用的私有插件」的档位，dsh-msp 是公开社区插件，且它已有可用的 npm 包。

落点只有 profile（`.artifacts/dsh-home/profiles/superagent-local`，不入库）：

- `package.json`：`dependencies["dsh-msp"] = "0.5.0"`，`dsh.profile.bundles` 末尾追加 `dsh-msp`
- `pnpm-lock.yaml` 与 `node_modules/dsh-msp` 同步写入
- 本仓 `scripts/` 一行没改；`npm run setup` 只在 profile 清单缺失时才重建配置
  （`scripts/setup.mjs`），已有 profile 会保留这条依赖，所以日常重跑 setup 不会把它冲掉

配置取包自带 `cordis.patch.yml` 的默认值，要点：

- `nodesDir: ~/.msp/nodes`（实测解析成 `C:\Users\Administrator\.msp\nodes`，目录不存在时容忍）
- `notifyNode: notchpeninsula`，`notifyOn{Approval,Question,TurnEnd}: true`——通知要有节点且该节点宣告
  `notify` 工具才会真的弹；本机现在零节点
- `a2aEnabled: true`——目前没有对端宣告 `msp/a2a`，所以没有 `*_a2a_*` 工具
- `signals.inbound` 默认关

## 结果（二分之一已生效，二分之一等刷新）

宿主半边当场生效，`application: applied`、`warnings: []`：

- 四条路由在线：`GET /msp/state`、`GET /msp/graph`（都回 200，`registrationErrors: []`），
  `POST /msp/node`（空 body 回 400，不是崩溃）、`POST /msp/notify`
- 三个工具已注册进 Agent：`msp_status`、`msp_call_wait`、`msp_a2a`；实调都正常
- 插件以 `dsh-msp-8f781fc9` 这个进程内唯一 id 加入网络（README 解释了为什么不能固定 id）

客户端半边（左栏 MSP 图标 + 面板页）不在当前页面的 slot 树里：`/plugins/dsh-msp/client.js`
仍是 404，说明页面拿到的模块表还是安装前那份。宿主侧的 client-modules 服务是按 Loader
条目增量对账的，所以先试 Ctrl+F5；刷新后仍没有图标，就按包 README 的说法重启宿主
（`npm run stop && npm start`，会打断当前会话，这一步留给主人）。

## 与既有记录的关系

同一天 16:4x 的 `../dsh-msp-recovery/` 记的是「这个包怎么来的」：原仓与原提交 404，从 MIT 的
npm 0.5.0 恢复出 `msp-world/dsh-msp`，并在隔离 `DSH_HOME` 里用 DSH `0.2.1-rc.2` 装过一次
（`dump-config` 里有 `id: dsh-msp`），当时明确留了「真实节点、设备、浏览器页面未实测」。

本轮是同一件事的下一步：把 0.5.0 装进**真的 profile**（`superagent-local`，DSH `0.2.1-rc.5`），
宿主半边当场验到，客户端半边仍未实测——和上一轮留的口子一致。

## 下一步（owner）

1. Ctrl+F5 → 左栏应出现 MSP 图标 → 点开看「节点/工具图（只有自己一个点）、权限与工具（空）、
   三条通知开关、最近调用（空）、发现目录（空/目录不存在）」
2. 仍无图标 → `npm run stop && npm start`，重启后再看一次
3. 想验证真能力：在 `~/.msp/nodes` 落一个节点的宣告文件（或起一个 MSP 节点），
   工具应在 `discoveryMs` 内以 `msp_<node>_<tool>` 出现，面板权限行可启停

## 未验证

- 面板页的真实观感与交互（当前浏览器没有加载新模块）
- 任何真实 MSP 节点、工具调用、`msp_call_wait` 的完成信号/轮询、A2A 技能投影
- 通知三条通道（需要 `notify` 节点的 `notchpeninsula` 或替代节点）
- signals 入会话（默认关，且没有真实信号源）
- 重启后宿主能否正常加载本插件的客户端半边（声明合法、`lib/client.js` 语法检查通过，
  但真宿主加载未验）
