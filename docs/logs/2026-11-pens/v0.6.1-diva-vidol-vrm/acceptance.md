# 验收 v0.6.1

> 换对了：数字人页的 DivaVidol 现在开的是你自己的 VRM 舞台，不是 LobeVidol 的聊天界面。

## 你会看到

点面板「数字人」页的 **DivaVidol**：

1. 先弹一个 1200×840 的独立窗口，约 20–25 秒（首次编译）出现画面；
2. 画面是动漫教室，教室中间站着一个 VRM 角色，底部「说点什么…」输入框，右侧一排控制；
3. 点「场景」能切七个地方：动漫教室、公寓户型、温馨阁楼、日本教室、低多边形餐厅、乡村卧室、小咖啡馆，还有「空舞台」；
4. 面板「停止」关掉这个窗口，数字人那边不受影响。

截图见 `vidol-vrm.png`（子窗冷启动后）、`stage-probe.png`（热态全尺寸）。

## 这台机器现在能直接跑

已经替你做了两件事（都是本地操作，没进仓库）：

- `apps/diva-vidol/node_modules` 是指向 `Desktop\diva-stage-vrm\node_modules` 的 **junction**，
  省了一次 1.5 GB 安装。想让它独立：删掉这个 junction，`npm install --legacy-peer-deps`。
- `public/assets`、`public/environments`、`public/vrma`（约 246 MB）从源项目复制过来了；
  它们在仓库里被 `.gitignore` 挡住，和 Live2D 模型同规则。

也就是说：**改了源码要两边同步**。现在 `apps/diva-vidol/` 是一份快照，不会跟着
`Desktop\diva-stage-vrm` 自动更新。要长期在一个地方开发，得定一个方向（见下）。

## 一件必须你决定的事

现在有两份代码：

| 位置 | 用途 |
| --- | --- |
| `Desktop\diva-stage-vrm` | 你一直在改的那份（有自己的 .git、.next、日志） |
| `pens\apps\diva-vidol` | 我导入的快照（面板打开的是这份） |

接下来要么「以后就在 pens 里改」，要么「继续在 diva-stage-vrm 改，改完我再同步过来」。
这两个方向决定了要不要把 node_modules junction 换成独立安装。

## 没验的

- 舞台里的互动（摸头、换动作、语音、换角色）我没逐个点过，只确认渲染与场景清单。
- 打包（`npm run package:win`）没跑，DivaVidol 进不进发行包没定。
- 冷启动那一次 Next 的 dev 徽标报过「1 error」，热态复测没有；服务器日志无编译错误。
- 字体（HarmonySans）从 npmmirror 拉，本机网络经常失败，只影响字体外观。
