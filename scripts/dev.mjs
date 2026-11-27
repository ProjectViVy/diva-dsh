#!/usr/bin/env node
// Project-local entry point for the upstream web development loop.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createServer } from 'node:net'
import { createInterface } from 'node:readline'
import { join } from 'node:path'
import { ROOT, PROFILE, SERVICE_URL, processes, clearStaleLock, recordPid } from './lib/vivy.mjs'
import { localEnvironment, prepareLocalDirectories, sourceRuntimeInvocation } from './lib/source.mjs'
import { resolveProxy, serviceEnvironment } from './lib/proxy.mjs'

import { stopPreviousDev } from './lib/dev-processes.mjs'

const args = process.argv.slice(2)

if (args.includes('--help')) {
  console.log(`DSH 开发服务器使用教程

在项目根目录打开终端后执行：
  npm run setup           首次安装依赖和配置（已安装可跳过）
  just dev 会自动停止本仓库的旧开发实例
  just dev                构建、监听并启动开发服务器
  just dev --skip-build   已有构建产物时跳过首次构建

保持终端打开，面板地址以启动输出为准；按 Ctrl+C 停止。
使用项目内 DSH_HOME 和 ${PROFILE} profile，无需全局 pnpm。
本地插件需要各自构建；监听期间不要同时执行 setup 或另一轮构建。

更多用法：
  just                    显示本教程
  just dev --help         显示本教程
  just dev --poll=1000    调整源码轮询间隔（毫秒）
  node scripts/dev.mjs    直接启动，无需 just
其他参数转交 DSH。`)
} else {
  try {
    const harness = join(ROOT, 'deepseek-harness')
    const pnpm = join(ROOT, '.artifacts', 'tools', 'node_modules', 'pnpm', 'bin', 'pnpm.cjs')
    if (!existsSync(pnpm) || !existsSync(join(harness, 'node_modules', 'tsx'))) {
      throw new Error('Development dependencies are missing; run npm run setup first.')
    }
    stopPreviousDev(ROOT, PROFILE)
    if (processes().length > 0) {
      const stopped = spawnSync(process.execPath, [join(ROOT, 'scripts', 'vivy-dsh.mjs'), 'stop', '--stop-timeout', '5'], {
        cwd: ROOT, stdio: 'inherit', windowsHide: true,
      })
      if (stopped.error) throw stopped.error
      if (stopped.status !== 0) throw new Error('旧 DIVA 服务停止失败')
    }
    const address = new URL(SERVICE_URL)
    const deadline = Date.now() + 10_000
    for (;;) {
      try {
        await new Promise((resolve, reject) => {
          const probe = createServer()
          probe.once('error', reject)
          probe.listen(Number(address.port), address.hostname, () => probe.close(resolve))
        })
        break
      } catch (error) {
        if (error.code !== 'EADDRINUSE') throw error
        if (Date.now() >= deadline) {
          throw new Error('DIVA 开发端口仍被占用：' + address.origin + '。请检查占用此端口的其他程序。')
        }
        await new Promise(resolve => setTimeout(resolve, 250))
      }
    }
    recordPid(undefined)
    if (process.platform === 'win32') await clearStaleLock({ maxAgeMs: 0, live: false })
    prepareLocalDirectories(ROOT)
    const env = localEnvironment(ROOT)
    const proxy = resolveProxy({ root: ROOT, env })
    const childEnv = serviceEnvironment(ROOT, env, proxy)
    if (process.platform === 'win32') {
      const preload = join(ROOT, 'scripts', 'lib', 'esbuild-pipe.cjs')
      childEnv.NODE_OPTIONS = [childEnv.NODE_OPTIONS, `--require ${JSON.stringify(preload)}`].filter(Boolean).join(' ')
    }
    if (!args.includes('--skip-build')) {
      const build = spawnSync(process.execPath, [pnpm, 'run', 'build:artifacts'], {
        cwd: harness, env: childEnv, stdio: 'inherit',
      })
      if (build.error) throw build.error
      if (build.status !== 0) process.exit(build.status ?? 1)
    }
    const runtime = sourceRuntimeInvocation(ROOT, ['--profile', PROFILE, ...args.filter(arg =>
      arg !== '--skip-build' && arg !== '--poll' && !arg.startsWith('--poll='))])
    const children = []
    let stopping = false
    let welcomeTimer
    const stop = (code) => {
      if (stopping) return
      stopping = true
      clearTimeout(welcomeTimer)
      process.exitCode = code
      for (const child of children) {
        if (!child.pid) continue
        if (process.platform === 'win32') {
          spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
        } else {
          try { process.kill(-child.pid, 'SIGTERM') } catch { /* already exited */ }
        }
      }
    }
    process.on('SIGINT', () => stop(130))
    process.on('SIGTERM', () => stop(0))
    let server
    let frontendBuilt = false
    let welcomeShown = false
    const printWelcome = () => {
      if (stopping || welcomeShown || !server || !frontendBuilt) return
      welcomeShown = true
          console.log([
            '',
            '  DDDD   III  V   V   A       DDDD   SSSS  H   H',
            '  D   D   I   V   V  A A      D   D S      H   H',
            '  D   D   I   V   V AAAAA --- D   D  SSS   HHHHH',
            '  D   D   I    V V  A   A     D   D     S  H   H',
            '  DDDD   III    V   A   A     DDDD  SSSS   H   H',
            '',
            '  DIVA-DSH 开发服务器已启动',
            '  服务器  ' + server.origin,
            '  面板    ' + server.href,
            '  Profile ' + PROFILE,
            '  按 Ctrl+C 停止开发服务器',
            '',
          ].join('\n'))
    }
    const launch = (argv, cwd, environment, runtimeOutput = false) => {
      const child = spawn(process.execPath, argv, {
        cwd, env: environment, stdio: ['inherit', 'pipe', 'pipe'], detached: process.platform !== 'win32',
      })
      for (const [stream, output] of [[child.stdout, process.stdout], [child.stderr, process.stderr]]) {
        const lines = createInterface({ input: stream })
        lines.on('line', line => {
          output.write(line + '\n')
          const clean = line.replace(/\x1b\[[0-9;]*m/g, '')
          if (runtimeOutput) {
            const match = clean.match(/^dsh web:\s+(https?:\/\/\S+)/)
            if (match) {
              try { server = new URL(match[1]) } catch { /* wait for a valid runtime URL */ }
            }
          } else if (!frontendBuilt && /^(?:[✓✔]\s*)?built in \d+(?:\.\d+)?m?s\.?\s*$/i.test(clean.trim())) {
            frontendBuilt = true
            // The browser handoff belongs to the host: start it only after dist is complete.
            if (!stopping) launch(runtime.args, runtime.cwd, { ...runtime.env, ...childEnv }, true)
          }
          if (!welcomeShown && server && frontendBuilt) {
            clearTimeout(welcomeTimer)
            welcomeTimer = setTimeout(printWelcome, 1000)
          }
        })
      }
      children.push(child)
      child.on('error', error => { console.error(error.message); stop(1) })
      child.on('exit', code => stop(code ?? 1))
    }
    // Upstream's serving stage hardcodes the web profile; use only its watchers.
    launch([pnpm, 'run', 'dev:web', '--skip-build', '--no-serve', ...args.filter(arg =>
      arg === '--poll' || arg.startsWith('--poll='))], harness, childEnv)
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
