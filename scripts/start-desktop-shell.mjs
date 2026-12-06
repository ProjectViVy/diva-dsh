#!/usr/bin/env node
// Launch the independent Chrome-tab desktop-shell (DIVA + PENS) using the locally prepared Electron binary.

import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { DSH_DIR, ROOT } from './lib/vivy.mjs'

const candidates = [
  process.env.ELECTRON_EXEC_PATH,
  join(DSH_DIR, 'apps', 'desktop', '.desktop-build', 'targets', 'win-x64', 'electron', 'electron.exe'),
  join(DSH_DIR, 'apps', 'desktop', '.desktop-build', 'targets', 'win-x64', 'unsigned-artifacts', 'win-unpacked', 'agent-diva-dsh.exe'),
].filter(Boolean)

const electronExe = candidates.find((p) => existsSync(p))
if (!electronExe) {
  throw new Error('No Electron binary found. Run "npm run build:desktop -- --dir" first or set ELECTRON_EXEC_PATH.')
}

const shellDir = join(ROOT, 'desktop-shell')
const child = spawn(electronExe, [shellDir], {
  cwd: ROOT,
  env: {
    ...process.env,
    ELECTRON_RUN_AS_NODE: '',
  },
  stdio: 'inherit',
})
child.on('exit', (code) => process.exit(code ?? 0))
