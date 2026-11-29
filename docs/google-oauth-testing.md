# AgentDiva Google OAuth 自助测试

这份流程用于在本机测试 DIVA 的 Gmail 只读同步和 Google Calendar 主日历忙闲查询。两项能力共用一次 Google 授权，入口在「技能与连接器 → 内置能力」。

> **由测试用户自行处理**
> 用你自己的 Google 账号完成 Cloud 项目配置、添加测试邮箱，并在浏览器里亲自选账号和同意授权。项目已有桌面客户端时可以复用。客户端 JSON 留在本机，不要发到聊天或提交到仓库。浏览器跳回本机后直接返回 DIVA，无需复制回调链接。

## 1. 在 Google Cloud 准备测试项目

1. 打开 [Google Cloud Console](https://console.cloud.google.com/)，选择已有测试项目或新建一个。本次联调用的项目叫 `My First Project`，授权页应用名叫 `AgentDiva`。你可以使用自己的项目名。
2. 在同一个项目启用 [Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com) 和 [Google Calendar API](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com)。进入各自的详情页，确认显示「API 已启用」。
3. 在 [Google Auth Platform → Branding](https://console.cloud.google.com/auth/branding) 填写应用名、用户支持邮箱和联系人邮箱。在 [Audience](https://console.cloud.google.com/auth/audience) 选择 **External（外部）**，保持 **Testing（测试）**。
4. 在 Audience 的「测试用户」点击「添加用户」。填写**真正要在授权页面选中的 Google 邮箱**。如果填写后出现待添加条目，按 Enter 确认，再点 Save。保存后重新打开页面，确认邮箱确实出现在列表里。Chrome 有多个 Google 账号时，控制台账号和授权页选中的账号可能不同。
5. 在 [Data Access](https://console.cloud.google.com/auth/scopes) 点击「添加或移除范围」，加入下面两项。使用手动输入时，先点「添加到表」，再点「更新」，然后确认两项都已显示在权限表里。
6. 打开 [Clients](https://console.cloud.google.com/auth/clients)，检查是否已有 **Desktop app（桌面应用）** 客户端。没有就点「创建客户端」，类型选「桌面应用」，名称可填 `AgentDiva Desktop Test`。创建后点击「下载 JSON」。这里的「桌面应用」是 OAuth 客户端类型，不会安装其他应用。[Google 授权页面设置](https://developers.google.com/workspace/guides/configure-oauth-consent) · [Google 桌面 OAuth](https://developers.google.com/identity/protocols/oauth2/native-app)

| 权限 | 用途 |
| --- | --- |
| `https://www.googleapis.com/auth/gmail.readonly` | 同步收件箱并读取邮件 |
| `https://www.googleapis.com/auth/calendar.freebusy` | 查询主日历的忙闲时间 |

## 2. 让本地 DIVA 读取客户端配置

如果安装包已经提供 Google OAuth 客户端配置，可以直接打开 DIVA 连接。源码环境也可以用下载的 JSON 启动一次测试。先在 PowerShell 进入 `diva-dsh` 项目目录，替换下面的文件路径。若 DIVA 正在运行，先正常停止现有进程，再用这个窗口启动，让新进程读到配置。

```powershell
$agentDivaGoogleClientPath = 'C:\path\to\downloaded-client.json'
$agentDivaGoogleDesktop = (Get-Content -LiteralPath $agentDivaGoogleClientPath -Raw | ConvertFrom-Json).installed
if (-not $agentDivaGoogleDesktop.client_id -or -not $agentDivaGoogleDesktop.client_secret) {
  throw '请选择 Google Cloud 下载的桌面 OAuth 客户端 JSON'
}

$env:DIVA_GOOGLE_CLIENT_ID = $agentDivaGoogleDesktop.client_id
$env:DIVA_GOOGLE_CLIENT_SECRET = $agentDivaGoogleDesktop.client_secret
npm start
```

这两个环境变量只在当前窗口及其启动的进程内有效。之后如果从新窗口启动源码版，需要再次提供同一个客户端配置。用户完成授权后，刷新令牌由 DIVA 的宿主凭据服务管理。

## 3. 在 DIVA 验收

1. 打开「技能与连接器 → 内置能力」，点「连接 Google」。DIVA 会打开默认浏览器。选择测试名单中的账号，同意 Gmail 只读和 Calendar 忙闲权限。浏览器提示返回 DIVA 后，回到页面确认两项能力都显示已授权。
2. 在 Gmail 卡点「立即同步」，确认显示最近成功时间。首次同步建立最近七天、最多 50 封的基线。首次同步新增数为 0 可以是正常结果。要测增量，先完成基线，再从另一测试账号发一封测试邮件。同步两次，确认只在第一次看到这一封新增。
3. 在 Google Calendar 卡点「检查今日忙闲」，核对主日历上当天已知的忙碌时段。当天没有忙碌时段时，页面应显示空结果。暂停 Gmail 后，日历仍应能查。
4. 用同一个 DIVA 数据目录和客户端配置重启，检查两项授权是否保留，并验证 Gmail 自动同步可以继续从原游标读取。

本次已用真实测试账号通过 OAuth 回调、Gmail 首次同步和 Calendar 查询。第 2 步的新邮件增量去重和第 4 步的宿主重启续读仍需在 DIVA 面板验收。

## 常见问题

- **Google 显示「禁止访问」或「仅供已获批准的测试人员使用」**。核对授权页显示的邮箱是否与同一项目的测试名单完全一致。确认名单已保存后，回到 DIVA，重新点「连接 Google」发起一次新授权。
- **DIVA 显示缺少 Google OAuth 桌面客户端配置**。检查下载文件顶层是否有 `installed`，并确认是从配置了两项 API 的同一个项目创建的。已运行的宿主需要重新启动才能读取启动环境中的配置。
- **测试账号用了几天后需要重新授权**。Google 对 External + Testing 且请求 Gmail 或 Calendar 权限的应用发出的刷新令牌会在七天后过期。届时回到 DIVA 重新连接。[Google 刷新令牌有效期](https://developers.google.com/identity/protocols/oauth2#expiration)
