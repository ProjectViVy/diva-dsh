/**
 * 隔离宿主的起停与访问（个人助手验收用）。
 *
 * 为什么要有这个模块：看板实例（`assist-board-instance.mjs`）与派工验收
 * （`assist-e7-inputs.mjs`）都要在**独立 home + 独立端口**里起一个真宿主，不能碰用户的 3082。
 * 两边各写一套的后果是「profile 复制漏 node_modules」「日志 token 取到上一次的」这类事故会被修两次，
 * 所以这里只留一份。
 *
 * 三条必须保留的做法（都是踩过的坑）：
 * 1. **连 `node_modules` 一起复制**：隔离 home 里的 profile 没有安装记录，dsh 会报
 *    `skipping profile bundle`——页面四个页签都不会出现；符号链接用 junction 重建。
 * 2. **token 只从本次启动之后的日志段取**（`logOffset`）：日志是追加写的，取到旧 token 就登录失败。
 * 3. **强杀后清掉 `<home>/state/<profile>.lock`**：强杀不走清理，下次启动会
 *    `Lock file is already being held`，编排服务缺席。真宿主用 `npm run stop` 不需要这一步。
 * @module scripts/lib/isolated-host
 */

import { spawn } from 'node:child_process'
import {
  copyFileSync, cpSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, readlinkSync,
  realpathSync, rmSync, statSync, symlinkSync, writeFileSync,
} from 'node:fs'
import { join, dirname, resolve } from 'node:path'

import { sourceRuntimeInvocation } from './source.mjs'

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

/**
 * 强杀一个进程树，跨平台。
 *
 * 这里原本硬编码 `taskkill /T /F`，在 macOS/Linux 上 spawn 直接 ENOENT，于是
 * `stopHost()` 报错、`--stop` 完全不可用（实测：隔离实例只能靠手动 `kill` 收尾）。
 * Windows 用 taskkill 才能带 /T 杀整棵树；POSIX 用负 pid 杀进程组，失败再退到单 pid。
 * @param {number} pid 目标进程。
 * @returns {Promise<void>}
 */
function killTree(pid) {
  return new Promise(resolve => {
    const command = process.platform === 'win32' ? 'taskkill' : 'kill'
    const args = process.platform === 'win32'
      ? ['/PID', String(pid), '/T', '/F']
      : ['-TERM', `-${pid}`]
    const killer = spawn(command, args, { stdio: 'ignore' })
    killer.on('exit', code => {
      // POSIX 上进程组不存在时再按单 pid 试一次，然后放弃（进程可能已经退出）。
      if (process.platform !== 'win32' && code !== 0) {
        spawn('kill', ['-KILL', String(pid)], { stdio: 'ignore' }).on('exit', () => resolve())
        return
      }
      resolve()
    })
    killer.on('error', resolve)
  })
}

/**
 * 复制一棵目录树；符号链接/目录联接按 junction 目标重建。
 * @param {string} from 源目录。
 * @param {string} to 目标目录。
 * @returns {void}
 */
export function copyTree(from, to) {
  mkdirSync(to, { recursive: true })
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    // pnpm 的隔离区不参与解析。
    if (entry.name === '.ignored') continue
    const source = join(from, entry.name)
    const target = join(to, entry.name)
    if (entry.isSymbolicLink()) {
      let link
      try {
        link = readlinkSync(source)
      } catch {
        // 有的重解析点读不出链接目标，退化成指向真实路径的 junction。
        link = realpathSync(source)
      }
      /* 悬空链接（例如已退役的 dsh-live2d）不能重建：Windows 建 junction 指向不存在的
         目录会 ENOENT。宿主本来也会跳过缺失 bundle，所以复制时跳过、不伪造目标。 */
      if (!existsSync(resolve(dirname(source), link))) {
        console.log(`== 跳过悬空链接：${source} → ${link}`)
        continue
      }
      symlinkSync(link, target, 'junction')
      continue
    }
    if (entry.isDirectory()) {
      copyTree(source, target)
      continue
    }
    copyFileSync(source, target)
  }
}

/**
 * 建（或复用）隔离 home，并返回访问这个实例的一组函数。
 *
 * 每个实例只碰自己的 `home` / `log` / `pidFile`，不按进程名全杀——那次事故把启动脚本
 * 自己所在的 shell 一起带走了。
 * @param {{root: string, port: number, profile: string, home: string, log: string, pidFile: string, sourceHome: string, pluginDir: string, pluginName: string, assistantConfig?: string}} config 实例配置。
 * @returns {object} 实例句柄。
 */
export function createIsolatedHost(config) {
  const { root, port, profile, home, log, pidFile, sourceHome, pluginDir, pluginName } = config
  const sourceProfile = join(sourceHome, 'profiles', 'superagent-local')
  const profileDir = join(home, 'profiles', profile)
  const assistantDir = config.assistantConfig ?? join(home, 'assistant')
  const base = `http://127.0.0.1:${port}`

  let child
  let cookie = ''
  let logOffset = 0

  /** 写助手配置（`pollMs` 决定 routine 的到期精度）。 */
  const writeConfig = (pollMs) => {
    mkdirSync(assistantDir, { recursive: true })
    writeFileSync(join(assistantDir, 'config.json'), JSON.stringify({ adapter: 'dsh', pollMs }, null, 2))
  }

  /** 复制 profile 并把它接到本插件上（只在 home 还没建时做一次）。 */
  const prepareHome = () => {
    if (!existsSync(profileDir)) {
      console.log(`== 复制 profile：${sourceProfile} → ${profileDir}`)
      copyTree(sourceProfile, profileDir)
      for (const name of ['.env', '.credentials.yaml', '.anonymous-user-id']) {
        if (existsSync(join(sourceHome, name))) copyFileSync(join(sourceHome, name), join(home, name))
      }
      if (existsSync(join(sourceHome, 'connectors'))) cpSync(join(sourceHome, 'connectors'), join(home, 'connectors'), { recursive: true })

      const manifestPath = join(profileDir, 'package.json')
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      manifest.name = `dsh-profile-${profile}`
      manifest.dependencies[pluginName] = `link:${pluginDir}`
      if (!manifest.dsh.profile.bundles.includes(pluginName)) manifest.dsh.profile.bundles.push(pluginName)
      writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
      mkdirSync(join(profileDir, 'node_modules'), { recursive: true })
      const link = join(profileDir, 'node_modules', pluginName)
      if (!existsSync(link)) symlinkSync(pluginDir, link, 'junction')

      const patchPath = join(profileDir, 'cordis.patch.yml')
      writeFileSync(patchPath, readFileSync(patchPath, 'utf8')
        .replace(/port: 3082/, `port: ${port}`)
        .replace(/stateDir: "[^"]*"/, `stateDir: "${join(home, 'state', profile).replaceAll('\\', '/')}"`))
    }
    mkdirSync(assistantDir, { recursive: true })
    writeConfig(5_000)
    console.log(`== home=${home} profile=${profile} port=${port}`)
  }

  const waitToken = async (timeoutMs = 180_000) => {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      const all = existsSync(log) ? readFileSync(log, 'utf8') : ''
      const match = /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=([\w.-]+))/.exec(all.slice(Math.min(logOffset, all.length)))
      if (match !== null) return match[1]
      await sleep(400)
    }
    throw new Error('宿主没打印登录地址')
  }

  const login = async (tokenUrl) => {
    const deadline = Date.now() + 60_000
    let last = 'no attempt'
    while (Date.now() < deadline) {
      try {
        const response = await fetch(tokenUrl, { redirect: 'manual' })
        const cookies = response.headers.getSetCookie().map(part => part.split(';')[0]).join('; ')
        if (cookies !== '') return cookies
        last = `HTTP ${response.status} 没有 Set-Cookie`
      } catch (error) {
        last = String(error?.cause?.code ?? error?.message ?? error)
      }
      await sleep(600)
    }
    throw new Error(`登录失败：${last}`)
  }

  /** 一条助手路由。失败重试 3 次（宿主刚起时偶发连接被拒）。 */
  const api = async (path, init = {}) => {
    const headers = { 'content-type': 'application/json', ...(cookie === '' ? {} : { cookie }), ...(init.headers ?? {}) }
    let last = ''
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const response = await fetch(`${base}${path}`, { ...init, headers })
        const bodyText = await response.text()
        let body
        try {
          body = JSON.parse(bodyText)
        } catch {
          body = { raw: bodyText }
        }
        return { status: response.status, body }
      } catch (error) {
        last = String(error?.cause?.code ?? error?.message ?? error)
        await sleep(500 * attempt)
      }
    }
    return { status: 0, body: { ok: false, code: 'transport_error', message: last } }
  }

  const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body) })

  const waitUp = async (timeoutMs = 180_000) => {
    const deadline = Date.now() + timeoutMs
    let last = 'no attempt'
    while (Date.now() < deadline) {
      try {
        const response = await fetch(`${base}/dsh-assistant/api/state`, { headers: { cookie }, signal: AbortSignal.timeout(2_000) })
        if (response.status === 200) return
        last = `HTTP ${response.status}`
      } catch (error) {
        last = String(error?.cause?.code ?? error?.message ?? error)
      }
      await sleep(600)
    }
    throw new Error(`宿主没就绪：${last}`)
  }

  const startHost = async () => {
    const invitation = sourceRuntimeInvocation(root, ['--profile', profile, '--no-open'])
    const fd = openSync(log, 'a')
    child = spawn(process.execPath, invitation.args, {
      cwd: invitation.cwd,
      env: { ...invitation.env, DSH_HOME: home },
      stdio: ['ignore', fd, fd],
    })
    writeFileSync(pidFile, String(child.pid), 'utf8')
    logOffset = existsSync(log) ? readFileSync(log, 'utf8').length : 0
    const tokenUrl = await waitToken()
    cookie = await login(tokenUrl)
    await waitUp()
    return tokenUrl
  }

  /**
   * 停宿主：先 taskkill 整棵树，等端口释放，再清隔离 home 的目录锁。
   * @returns {Promise<void>}
   */
  const stopHost = async () => {
    const pid = child?.pid ?? (existsSync(pidFile) ? Number(readFileSync(pidFile, 'utf8')) : undefined)
    if (pid !== undefined) {
      await killTree(pid)
      console.log(`== 已停掉 pid=${pid}`)
    }
    child = undefined
    cookie = ''
    const deadline = Date.now() + 30_000
    while (Date.now() < deadline) {
      const busy = await fetch(`${base}/dsh-assistant/api/state`, { signal: AbortSignal.timeout(800) }).then(() => true).catch(() => false)
      if (!busy) break
      await sleep(400)
    }
    const lockDir = join(home, 'state', `${profile}.lock`)
    if (existsSync(lockDir)) {
      rmSync(lockDir, { recursive: true, force: true })
      console.log('== 清掉隔离 home 的残留目录锁（强杀不走清理；真宿主 npm run stop 不需要）')
    }
  }

  /**
   * 清掉本实例残留的宿主进程：只认 pid 文件记下来的进程树。
   *
   * 不按命令行匹配实例名全杀——那样会把启动脚本自己所在的 shell 一起带走。
   * @returns {Promise<void>}
   */
  const killOrphans = async () => {
    if (!existsSync(pidFile)) return
    const pid = Number(readFileSync(pidFile, 'utf8'))
    if (!Number.isFinite(pid) || pid <= 0) return
    await killTree(pid)
    await sleep(1_200)
  }

  /** 找主会话 id（`orchestrator-*`）；还没起来就返回 undefined。 */
  const readSessionId = () => {
    const sessionsRoot = join(home, 'sessions')
    if (!existsSync(sessionsRoot)) return undefined
    for (const bucket of readdirSync(sessionsRoot)) {
      const dir = join(sessionsRoot, bucket)
      if (!statSync(dir).isDirectory()) continue
      const hit = readdirSync(dir).find(session => session.startsWith('orchestrator-'))
      if (hit !== undefined) return hit
    }
    return undefined
  }

  const waitSessionId = async (timeoutMs = 60_000) => {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      const id = readSessionId()
      if (id !== undefined) return id
      await sleep(1_000)
    }
    return undefined
  }

  return {
    base,
    home,
    profile,
    log,
    pidFile,
    profileDir,
    assistantDir,
    prepareHome,
    writeConfig,
    startHost,
    stopHost,
    killOrphans,
    waitToken,
    login,
    waitUp,
    api,
    post,
    readSessionId,
    waitSessionId,
    get cookie() { return cookie },
    get logOffset() { return logOffset },
  }
}
