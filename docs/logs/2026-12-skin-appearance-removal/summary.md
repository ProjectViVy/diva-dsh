# v0.0.1 通用设置里的「外观」卡退场：皮肤体系独占配色入口

- 状态：代码与测试完成，3082 已由浏览器半边自动载入（`rev=e182c00ecfb4`），真机截图验证通过
- 范围：`plugins/dsh-skin-manager/src/client.js`、`tests/skin-manager-appearance.test.mjs`（新建）
- 验证：根仓 `npm test` **1817 项 / 1810 通过 / 0 失败 / 7 跳过**；新测试 4/4；真机截图确认「通用设置」首行已是「权限」，六款皮肤面板完好
- 未验证：无（本轮交付的全部断言都有命令或截图）
- 回滚：删掉 `client.js` 里那条 `settings.general.item` 的 `appearance` 遮蔽注册即可，上游那一行会立刻回到它自己的单元格

## 现象

主人：设置-通用设置有个外观功能卡。我们自己已经有皮肤系统，希望彻底禁用掉这个东西。

截图现状（`evidence/` 之前的状态）：通用设置第一行就是「外观」，三个方块「浅色 / 深色 / 跟随系统」；同时侧栏还有独立的「皮肤」页，六款皮肤里 `diva` 钉死浅色、四款 oh-dsh 各钉死自己的明暗、只有 `vivy` 跟随 shell 偏好。

## 判定：禁用入口，不是禁用服务

`外观` 这一行由 **`ui-theme`** 客户端插件注册（`ui-theme/src/client/index.ts:630`，`id: 'appearance'`，`order: 10`），而 `ThemeRuntime` 这个服务正好是皮肤系统的地基：`dsh-skin-manager/src/client.js:725` 注入 `['slots', 'theme']`，五款皮肤靠 `theme.register()` + `setTheme()` 铺 token，`diva` 的 112 个 token 全靠它。

所以「禁用 `ui-theme` 插件」是错的——那会连带砍掉皮肤。要做的是**只让那一行不再挂载**。

## 方案

`settings.general.item` 是 `list` 槽位（`ui-settings/src/client/contract/slots.ts:100`），`list` 的单元格规则是：同 `id` 的条目按 `priority` 升序，**最小的那条胜出并渲染**。因此在皮肤插件里补一条同 `id: 'appearance'`、`priority: -1`、组件返回 `null` 的注册，上游那条（默认 priority 0）就被遮蔽——**根本不挂载**，不是 CSS 藏起来。

选它而不是另外两条路：

- 打 `patches/` 给 ui-theme 加开关：语义更正，但要长期维护升级锚点，为一个纯 UI 隐藏不值。
- 纯 CSS `display:none`：没有稳定的选择器能只命中这一行，且组件照样挂载、照样能写偏好——是遮不是禁。

代价是这层遮蔽依赖上游继续用 `id: 'appearance'` 这个事实。所以测试里单独钉了一条：**直接读 ui-theme 源码**，若它哪天改名，测试先红，而不是让卡片悄悄回来。

## 取舍（多快好省）

最简方案 + 备选 + 依据都写了。没有新增依赖、没有新配置项、没有碰上游三仓、没引入任何性能机制；改动落在一个文件的一处注册上，失败面是「卡又冒出来」而不是崩溃或皮肤全白。

## 已知后果

外观卡是当前**唯一**能切浅色/深色的界面。删掉后：`diva` 与四款 oh-dsh 无影响（它们本来就接管明暗）；`vivy` 只能跟随系统（`preference: system`），要别的值得改 profile 的 `cordis.patch.yml`。这是主人确认「走 A（只删，不搬）」时接受的取舍，不做补丁。
