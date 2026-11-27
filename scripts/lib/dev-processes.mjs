import { execFileSync } from 'node:child_process'

const normalize = value => String(value ?? '').replaceAll('\\', '/').toLowerCase()

export function previousDevProcesses(rows, root, profile, currentPid) {
  const project = normalize(root).replace(/\/$/, '') + '/'
  const byPid = new Map(rows.map(row => [row.ProcessId, row]))
  const targets = new Set()
  for (const row of rows) {
    const command = normalize(row.CommandLine)
    if (row.ProcessId === currentPid || !command.includes(project + 'deepseek-harness/')
      || !command.includes('/apps/cli/src/bin.ts')
      || !new RegExp('--profile\\s+' + profile + '(?:\\s|$)').test(command)) continue
    const parent = byPid.get(row.ParentProcessId)
    const dev = normalize(parent?.CommandLine)
    const isDev = /(?:^|[\s"/])scripts\/dev\.mjs(?:["\s]|$)/.test(dev)
    targets.add(isDev && parent.ProcessId !== currentPid ? parent.ProcessId : row.ProcessId)
  }
  return [...targets]
}

export function stopPreviousDev(root, profile, currentPid = process.pid) {
  if (process.platform !== 'win32') return
  const output = execFileSync('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-Command',
    "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Select-Object ProcessId,ParentProcessId,CommandLine | ConvertTo-Json -Compress",
  ], { encoding: 'utf8', windowsHide: true })
  const rows = output.trim() ? JSON.parse(output) : []
  for (const pid of previousDevProcesses(Array.isArray(rows) ? rows : [rows], root, profile, currentPid)) {
    console.log('正在停止旧 DIVA 开发实例，PID ' + pid)
    execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
  }
}