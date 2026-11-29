# v0.6.2 台上人物的 VRM 导入

- 状态：done（代码 + 实测；**未提交**，等主人发话）
- 开始：2026-11-22 12:24 ｜ 完成：2026-11-22 13:05 ｜ owner: lead
- 主人原话：「diva-stage-vrm，还缺一个台上人物的导入。要么在设置里面做页面支持vrm导入」

## 做了什么

设置抽屉的「人物」页加了导入：右上角「导入 VRM」→ 选 `.vrm` → 存进浏览器 IndexedDB → 立刻上台。
下面多一块「本机导入（存在浏览器里，不进仓库）」，逐条可删。

| 文件 | 改动 |
| --- | --- |
| `src/libs/localVrm/index.ts` | 新增。IndexedDB 两个 store：`meta`（列表用，不读模型本体）+ `blobs`；`resolveModelUrl` 把 `local:<id>` 换成缓存过的 blob URL |
| `src/store/character/index.ts` | 新增 `localVrm` / `hydrateLocalVrm` / `importLocalVrm` / `deleteLocalVrm`；选人校验覆盖本地库；删掉当前人物退回默认 |
| `src/constants/characters.ts` | `LOCAL_VRM_PREFIX`、`localVrmToCharacter`（用名字首字生成占位头像） |
| `src/features/Stage/Settings/CharacterList/index.tsx` | 两个来源合成一张表、导入按钮、错误提示、本机导入的删除列表 |
| `src/features/CharacterViewer/index.tsx` | 加载前 `await resolveModelUrl(...)` |
| `src/features/Stage/index.tsx` | 挂载时读一次本地库（不然刷新后会被打回默认人物） |
| `src/locales/default/chat.ts` | `character.*` 文案；顺手补上一直缺的 `info.character`（设置抽屉第一个页签原来显示字面量 `info.character`） |

## 为什么存浏览器（D-014）

舞台是纯前端应用，没有写磁盘的接口。走 Next 路由写 `public/assets/agents` 只在 dev server 跑着、
且服务端能写仓库工作区时成立，还要加一次清单重扫；存 IndexedDB 不需要服务端、刷新重启都在，
也不把用户的模型放进仓库（和 Live2D 模型同规则）。代价：每台机器一份、不带缩略图、触摸按女性处理。

## 验证

- `tsc --noEmit` 通过；ESLint 对改动文件无报错（`src/libs` 本来就在 `.eslintignore` 里）。
- 真 Electron 窗口端到端（CDP 把真文件塞进 `input[type=file]`，走用户同一条 change 路径）：
  默认人物上台 → 打开设置 → 导入 `vidol-agent-klee/model.vrm` → 本地库 0→1 → 抽屉出现「本机导入」
  → 关抽屉后 `viewer.loadedCharacterId = local-…` → 刷新后仍是同一个 `local-…`。
  日志与截图见本目录。
- 测完把三份测试模型从 profile 里清掉了，复核：人物数回到「共 7 个」、无「本机导入」区块、
  默认人物 `vidol-agent-lilia` 正常上台。

## 未验证

- 主人本人手点文件选择框（我只用 CDP 注入文件，等价于选择之后的 change 事件）。
- 大模型（>100 MB）导入耗时与内存；IndexedDB 配额打满时的报错文案。
- 导入的人物做触摸/换动作/跳舞、嘴唇同步等（只验证了加载与上台）。
- 打包后的发行版里 IndexedDB 是否随 profile 一起持久（预期是，未实测）。
- 浏览器（Chrome/Edge）里同样流程（只在 Electron 里跑过）。

## 追加修复（同日晚上）：导入的 VRM 1.0 人物背对镜头、倒着走

主人反馈：从桌面导入的 `汐_VRM修正版_v4.vrm` 站着是背对观众，走路也反着走。

**根因**：这个文件是 **VRM 1.0**（`VRMC_vrm`，`specVersion 1.0`），而仓库自带的 7 套是 **VRM 0.x**（`VRM`）。
两种规范的模型「脸朝哪边」不同：

| | 文件里脸的朝向 | `VRMUtils.rotateVRM0` 之后 | 再被旧代码强转 180° 之后 |
| --- | --- | --- | --- |
| VRM 0.x（自带 7 套） | −Z | +Z ✅ | +Z（同一个值再赋一遍，无害） |
| VRM 1.0（汐） | +Z | +Z（helper 对 VRM1 不动） | −Z ❌ 背对镜头 |

`Model.loadVRM` 在 `rotateVRM0(vrm)` 之后又无条件写了 `vrm.scene.rotation.y = Math.PI`。
对 VRM0 这是重复赋值（helper 刚设过同一个值），对 VRM1 却是多转 180°。
走位沿着 `navRoot` 的 yaw 前进，视觉朝向反了，就成了「倒着走」。

**修法（一行删除）**：去掉那次无条件赋值，朝向只由认识规范的 `rotateVRM0` 决定，
`ModelRoot` 外壳只负责位置与转身。VRM0 的代码路径完全没变（同一个值），VRM1 恢复正常。

**量出来的证据**（世界里「两眼中点 − 头」的 Z 分量，正值 = 脸朝 +Z = 朝镜头）：

| 模型 | 修前 | 修后 |
| --- | --- | --- |
| 莉莉娅（VRM0，自带） | +0.0214（本就没问题） | +0.0201（不变） |
| 汐（VRM1，导入） | −0.0543（背对） | +0.0541（朝镜头） |

走路方向（`navigator.walkTo` 沿 +Z 走，比较位移方向与视觉朝向的夹角余弦）：

| 模型 | 修后 cos | 判定 |
| --- | --- | --- |
| 莉莉娅 | +0.943 | forward |
| 汐 | +0.943 | forward |

截图：`facing-before.png`（修前，背影）、`facing-after.png`（修后，正脸上台）。
日志：`walktest-lilia.log`、`walktest-xishi.log`。决定记录：D-015。
## 追加修复（同日 19:40 之后）：导入的 VRM 1.0 人物膝关节反了

主人反馈：膝关节映射好像有问题。

**根因**：`StageJointLimits` 拿**髋骨的局部 X 轴**当膝关节铰链轴：

```ts
const hipsQ = hipsNode.getWorldQuaternion(...);
this.axisWorld.set(1, 0, 0).applyQuaternion(hipsQ).normalize();
```

「髋骨局部 X = 身体侧向轴」这条只在 VRM0（VRoid 那套静止朝向）上成立。汐是 VRM1（VRM0 与 VRM1 的髋骨静止朝向差 180°），
实测两者的髋骨世界轴正好相反：

| 模型 | 髋骨局部 X 在世界里 | 髋骨局部 Z 在世界里 |
| --- | --- | --- |
| 莉莉娅（VRM0） | (−1, 0, 0) | (0, 0, −1) |
| 汐（VRM1） | (+1, 0, 0) | (0, 0, +1) |

轴一翻，`hingeAngle()` 的正负就翻：正常屈膝被读成「反关节」，限位于是每帧把她的胫骨掰回 3° 边界。

**实测（联调开关 `forceKneeDeg`，正角在代码里定义为反关节）**：

| 指令 | 莉莉娅 | 汐（修前） | 汐（修后） |
| --- | --- | --- | --- |
| 待机（deg=0） | 角 −2.2°，clamped 0 | **角 +4.6°，clamped 2（每帧都在掰）** | 角 −4.6°，clamped 0 |
| +60° | 膝盖朝后 −1.0 | **膝盖朝前 +1.0（轴反了）** | 膝盖朝后，与莉莉娅一致 |
| −60° | 膝盖朝前 +0.82 | 膝盖朝后 −0.88 | 与莉莉娅同向 |

**修法**：新增 `src/libs/emoteController/bodyFrame.ts` 的 `updateBodyFrame()`——用**两条大腿的世界位置**算身体坐标
（右腿减左腿得右方向，右方向 × 世界上方向得前方），完全不读骨骼旋转。膝限位与足底 IK 都改用它：

- `stageJointLimits`：铰链轴 = 身体右方向（对 VRM0 与修前完全一致，对 VRM1 从反的掰正）；
- `stageLegIk`：极点向量 = 身体前方（原来读髋骨局部 +Z，对 VRM0 其实是**后方**，改了之后与代码注释里写的意图一致）。

**修后实测**（连续 8 帧待机 + 10 帧走路）：

| | 待机膝角 | 走路膝角 | clamped | 膝盖朝向 kneeZ |
| --- | --- | --- | --- | --- |
| 莉莉娅 | −3.2 ~ −4.2 / −7.5 ~ −8.0 | 深屈 −54，无卡壳 | 0 | +0.91 ~ +0.99（朝前） |
| 汐 | −5.8 ~ −7.6 / −10.0 ~ −10.3 | 深屈 −54.8 | **0**（修前恒为 2） | +0.92 ~ +0.99（朝前） |

截图：`knee-lilia-idle.png`、`knee-xishi-idle.png`、`knee-xishi-walk.png`。
日志：`kneetest-lilia.log`、`kneetest-xishi-before.log`、`kneetest-xishi-after.log`、`kneeseries-*.log`。
决定记录：D-016。`tsc --noEmit` exit 0。