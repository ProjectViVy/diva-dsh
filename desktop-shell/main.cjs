'use strict'
// Independent Chrome-tab desktop shell for agent-diva-dsh:
// - Native Windows titleBarStyle:'hidden' + titleBarOverlay (full DWM shadow/snap/animation)
// - Pinned Tab 0: DIVA (DSH) with instant loading screen & auto-boot + token URL discovery
// - Pinned Tab 1: PENS launcher (lazy-loaded on first click to keep startup snappy)
// - Dynamic Tabs: PENS apps (lossless WebContentsView detach/reattach)
// - Standalone Satellite Window: Pet / Stage mode
// - Lifecycle boundary: destroying MainWindow destroys all satellite windows.

const { app, BrowserWindow, WebContentsView, ipcMain, Menu, shell, Tray, nativeImage } = require('electron')
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..')
const TABBAR_HEIGHT = 40
const DETACHED_BAR_HEIGHT = 34
const PENS_DIR = process.env.DIVA_SHELL_PENS_DIR
  || (app.isPackaged ? path.join(process.resourcesPath, 'pens') : null)
  || (fs.existsSync(path.join(__dirname, 'pens', 'index.html')) ? path.join(__dirname, 'pens') : path.join(ROOT, '.workspace', 'pens'))
const BRANDING_DIR = process.env.DSH_DESKTOP_BRANDING_DIR
  || (app.isPackaged ? path.join(process.resourcesPath, 'branding') : path.join(ROOT, 'desktop-branding'))
const PROFILE = 'superagent-local'
const LOCAL_BASE_URL = 'http://127.0.0.1:3082'

let pensStage = null
let pensVidol = null
function loadPensModules() {
  if (!fs.existsSync(PENS_DIR)) return
  try { pensStage = require(path.join(PENS_DIR, 'stage-session.cjs')) } catch { /* optional */ }
  try { pensVidol = require(path.join(PENS_DIR, 'vidol-session.cjs')) } catch { /* optional */ }
}

function resolveStageModelsDir() {
  if (process.env.PENS_STAGE_MODELS) return process.env.PENS_STAGE_MODELS
  if (pensStage?.STAGE_DIR) {
    const local = path.join(pensStage.STAGE_DIR, 'models')
    if (fs.existsSync(local)) return local
  }
  const dshModels = path.join(ROOT, '.artifacts', 'dsh-home', 'live2d', 'models')
  return fs.existsSync(dshModels) ? dshModels : undefined
}

function probeHttp(url, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      res.resume()
      resolve(res.statusCode !== undefined && res.statusCode < 500)
    })
    req.on('error', () => resolve(false))
    req.on('timeout', () => { req.destroy(); resolve(false) })
  })
}

/** Read the latest tokenized panel URL from vivy-dsh service logs in .artifacts/. */
function readTokenizedPanelUrl() {
  const artifactsDir = path.join(ROOT, '.artifacts')
  if (!fs.existsSync(artifactsDir)) return undefined
  const prefix = `vivy-dsh-${PROFILE}-`
  const candidates = fs.readdirSync(artifactsDir)
    .filter((name) => name.startsWith(prefix) && name.endsWith('.log'))
    .map((name) => {
      const full = path.join(artifactsDir, name)
      try { return { full, mtime: fs.statSync(full).mtimeMs } } catch { return null }
    })
    .filter(Boolean)
    .sort((a, b) => b.mtime - a.mtime)

  for (const { full } of candidates.slice(0, 3)) {
    try {
      const match = /^dsh web: (\S+)\s*$/m.exec(fs.readFileSync(full, 'utf8'))
      if (!match) continue
      const url = new URL(match[1])
      if (url.origin === new URL(LOCAL_BASE_URL).origin && url.searchParams.has('token')) {
        return url.href
      }
    } catch { /* ignore */ }
  }
  return undefined
}

async function resolveDshUrl() {
  if (process.env.DIVA_SHELL_DSH_URL) return process.env.DIVA_SHELL_DSH_URL
  if (await probeHttp(LOCAL_BASE_URL)) {
    return readTokenizedPanelUrl() || LOCAL_BASE_URL
  }
  // Launch vivy-dsh using real Node (or Electron RunAsNode), NEVER raw electron.exe!
  const launcher = path.join(ROOT, 'scripts', 'vivy-dsh.mjs')
  if (fs.existsSync(launcher)) {
    const nodeCmd = process.platform === 'win32' ? 'node.exe' : 'node'
    const child = spawn(nodeCmd, [launcher, 'start'], {
      cwd: ROOT,
      stdio: 'ignore',
      detached: true,
      windowsHide: true,
    })
    child.on('error', () => {
      // Fallback: Electron RunAsNode if system node is not in PATH.
      const fallback = spawn(process.execPath, [launcher, 'start'], {
        cwd: ROOT,
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
        stdio: 'ignore',
        detached: true,
        windowsHide: true,
      })
      fallback.unref()
    })
    child.unref()

    const deadline = Date.now() + 60_000
    while (Date.now() < deadline) {
      if (await probeHttp(LOCAL_BASE_URL, 1000)) {
        const tokenized = readTokenizedPanelUrl()
        if (tokenized) return tokenized
      }
      await new Promise((r) => setTimeout(r, 700))
    }
  }
  return readTokenizedPanelUrl() || LOCAL_BASE_URL
}

function resolveIconPath(name) {
  const candidate = path.join(BRANDING_DIR, name)
  return fs.existsSync(candidate) ? candidate : undefined
}

// ---- State ----
let mainWindow = null
let tray = null
let activeTabId = 'diva'
let shuttingDown = false
let pensLoaded = false

/** @type {Map<string, { id: string, title: string, kind: 'diva'|'pens'|'app', pinned: boolean, detachable: boolean, view: WebContentsView, detachedWindow: BrowserWindow | null, onClose?: () => void }>} */
const tabs = new Map()
const satelliteWindows = new Set()
let stagePetWindow = null

function publicState() {
  const list = []
  for (const tab of tabs.values()) {
    if (tab.detachedWindow !== null) continue
    list.push({
      id: tab.id,
      title: tab.title,
      kind: tab.kind,
      pinned: tab.pinned,
      detachable: tab.detachable,
    })
  }
  return { activeId: activeTabId, tabs: list }
}

function broadcastState() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('shell:state-changed', publicState())
  }
}

function layoutActiveTab() {
  if (!mainWindow || mainWindow.isDestroyed()) return
  const [width, height] = mainWindow.getContentSize()
  const bounds = { x: 0, y: TABBAR_HEIGHT, width, height: Math.max(0, height - TABBAR_HEIGHT) }
  for (const tab of tabs.values()) {
    if (tab.detachedWindow !== null) continue
    const isActive = tab.id === activeTabId
    tab.view.setVisible(isActive)
    if (isActive) tab.view.setBounds(bounds)
  }
}

const PENS_RESPONSIVE_CSS = `
html, body {
  height: 100% !important;
  overflow: hidden !important;
}
.screen {
  height: 100vh !important;
  min-height: 0 !important;
  overflow: hidden !important;
  display: flex !important;
  flex-direction: column !important;
}
.status {
  flex: none !important;
  padding: clamp(10px, 1.8vh, 20px) clamp(20px, 3vw, 40px) !important;
}
.workspace {
  flex: 1 1 0 !important;
  min-height: 0 !important;
  width: min(1320px, 100%) !important;
  margin: 0 auto !important;
  padding: clamp(10px, 2vh, 28px) clamp(20px, 3vw, 44px) clamp(8px, 1.2vh, 16px) !important;
  display: flex !important;
  flex-direction: column !important;
  overflow-y: auto !important;
}
#desktop {
  flex: 1 1 0 !important;
  min-height: 0 !important;
  display: flex !important;
  flex-direction: column !important;
}
.home-content {
  flex: 1 1 0 !important;
  min-height: 0 !important;
  align-items: stretch !important;
}
.app-column, .sidebar {
  min-height: 0 !important;
  height: 100% !important;
}
.page-viewport {
  flex: 1 1 0 !important;
  min-height: 0 !important;
  overflow-y: auto !important;
}
.sidebar-body {
  min-height: 0 !important;
  overflow-y: auto !important;
}
.app-view {
  flex: 1 1 0 !important;
  min-height: 0 !important;
  width: 100% !important;
  display: flex !important;
  flex-direction: column !important;
}
.app-body {
  flex: 1 1 0 !important;
  min-height: 0 !important;
  overflow-y: auto !important;
}
.bottom {
  flex: none !important;
  margin-top: 0 !important;
  padding: clamp(8px, 1.5vh, 18px) 24px clamp(8px, 1.2vh, 14px) !important;
}
`

function ensurePensLoaded() {
  if (pensLoaded) return
  const pensTab = tabs.get('pens')
  if (!pensTab) return
  pensLoaded = true
  pensTab.view.webContents.on('dom-ready', () => {
    pensTab.view.webContents.insertCSS(PENS_RESPONSIVE_CSS).catch(() => {})
    layoutActiveTab()
  })
  const pensHtml = path.join(PENS_DIR, 'index.html')
  if (fs.existsSync(pensHtml)) {
    pensTab.view.webContents.loadFile(pensHtml).catch((err) => {
      console.error('[desktop-shell] failed to load PENS:', err)
    })
  } else {
    pensTab.view.webContents.loadURL(
      `data:text/html;charset=utf-8,${encodeURIComponent('<body style="font-family:sans-serif;padding:32px;background:#fffdfa"><h2>PENS 未找到</h2><p>请设置 DIVA_SHELL_PENS_DIR 或检出 .workspace/pens。</p></body>')}`,
    )
  }
}

function activateTab(id) {
  const tab = tabs.get(id)
  if (!tab) return
  if (tab.detachedWindow && !tab.detachedWindow.isDestroyed()) {
    if (tab.detachedWindow.isMinimized()) tab.detachedWindow.restore()
    tab.detachedWindow.focus()
    return
  }
  if (id === 'pens') ensurePensLoaded()
  activeTabId = id
  layoutActiveTab()
  broadcastState()
}

function bindShellShortcuts(webContents) {
  webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.isAutoRepeat) return
    if (input.key === 'F12' || (input.control && input.shift && input.key.toLowerCase() === 'i')) {
      event.preventDefault()
      if (webContents.isDevToolsOpened()) webContents.closeDevTools()
      else webContents.openDevTools({ mode: 'detach' })
      return
    }
    if (input.control && !input.alt && !input.shift) {
      if (input.key === '1') { event.preventDefault(); activateTab('diva'); return }
      if (input.key === '2') { event.preventDefault(); activateTab('pens'); return }
      if (input.key.toLowerCase() === 'w') {
        const current = tabs.get(activeTabId)
        if (current && !current.pinned) { event.preventDefault(); closeTab(current.id) }
      }
    }
  })
}

function createView({ partition, preload, backgroundColor = '#fffdfa' } = {}) {
  const view = new WebContentsView({
    webPreferences: {
      preload,
      partition,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: true,
    },
  })
  view.setBackgroundColor(backgroundColor)
  view.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  bindShellShortcuts(view.webContents)
  return view
}

function attachTabToMain(tab) {
  if (!mainWindow || mainWindow.isDestroyed()) return
  tab.detachedWindow = null
  mainWindow.contentView.addChildView(tab.view)
  activeTabId = tab.id
  layoutActiveTab()
  broadcastState()
}

function detachTab(id, screenX, screenY) {
  const tab = tabs.get(id)
  if (!tab || tab.pinned || !tab.detachable || tab.detachedWindow) return false
  if (!mainWindow || mainWindow.isDestroyed()) return false

  mainWindow.contentView.removeChildView(tab.view)
  if (activeTabId === id) {
    const fallback = [...tabs.values()].find((t) => t.id !== id && t.detachedWindow === null)
    activeTabId = fallback ? fallback.id : 'diva'
  }
  layoutActiveTab()

  const win = new BrowserWindow({
    title: tab.title,
    width: 1180,
    height: 820,
    minWidth: 420,
    minHeight: 360,
    x: Number.isFinite(screenX) ? Math.round(screenX - 240) : undefined,
    y: Number.isFinite(screenY) ? Math.round(screenY - 17) : undefined,
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#f3ebe3', symbolColor: '#3a3028', height: DETACHED_BAR_HEIGHT },
    backgroundColor: '#fffdfa',
    icon: resolveIconPath('icon-windows.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload-detached.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  tab.detachedWindow = win
  satelliteWindows.add(win)

  const layoutDetached = () => {
    if (win.isDestroyed() || tab.detachedWindow !== win) return
    const [w, h] = win.getContentSize()
    tab.view.setVisible(true)
    tab.view.setBounds({ x: 0, y: DETACHED_BAR_HEIGHT, width: w, height: Math.max(0, h - DETACHED_BAR_HEIGHT) })
  }

  win.contentView.addChildView(tab.view)
  layoutDetached()
  win.on('resize', layoutDetached)

  const barUrl = `file://${path.join(__dirname, 'detached-bar.html').replaceAll('\\', '/')}?id=${encodeURIComponent(tab.id)}&title=${encodeURIComponent(tab.title)}`
  win.loadURL(barUrl)

  win.on('closed', () => {
    satelliteWindows.delete(win)
    if (tab.detachedWindow === win) {
      tab.detachedWindow = null
      tabs.delete(tab.id)
      try { tab.view.webContents.close() } catch { /* ignore */ }
      try { tab.onClose?.() } catch { /* ignore */ }
      broadcastState()
    }
  })

  broadcastState()
  return true
}

function reattachTab(id) {
  const tab = tabs.get(id)
  if (!tab || !tab.detachedWindow) return false
  const win = tab.detachedWindow
  tab.detachedWindow = null
  if (!win.isDestroyed()) {
    try { win.contentView.removeChildView(tab.view) } catch { /* ignore */ }
    satelliteWindows.delete(win)
    win.destroy()
  }
  attachTabToMain(tab)
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  }
  return true
}

function closeTab(id) {
  const tab = tabs.get(id)
  if (!tab || tab.pinned) return false
  if (tab.detachedWindow && !tab.detachedWindow.isDestroyed()) {
    tab.detachedWindow.close()
    return true
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    try { mainWindow.contentView.removeChildView(tab.view) } catch { /* ignore */ }
  }
  tabs.delete(id)
  try { tab.view.webContents.close() } catch { /* ignore */ }
  try { tab.onClose?.() } catch { /* ignore */ }
  if (activeTabId === id) {
    const fallback = [...tabs.values()].find((t) => t.detachedWindow === null)
    activeTabId = fallback ? fallback.id : 'diva'
  }
  layoutActiveTab()
  broadcastState()
  return true
}

function destroyAllSatellites() {
  for (const win of [...satelliteWindows]) {
    satelliteWindows.delete(win)
    if (!win.isDestroyed()) {
      try { win.destroy() } catch { /* ignore */ }
    }
  }
  stagePetWindow = null
  try { pensStage?.stopStage?.() } catch { /* ignore */ }
  try { pensVidol?.stopVidol?.() } catch { /* ignore */ }
}

async function openOrFocusAppTab({ id, title, url, partition, onClose }) {
  const existing = tabs.get(id)
  if (existing) {
    activateTab(id)
    return { ok: true, mode: existing.detachedWindow ? 'detached' : 'tab' }
  }
  const view = createView({ partition, backgroundColor: '#121318' })
  const tab = { id, title, kind: 'app', pinned: false, detachable: true, view, detachedWindow: null, onClose }
  tabs.set(id, tab)
  attachTabToMain(tab)
  await view.webContents.loadURL(url)
  return { ok: true, mode: 'tab' }
}

async function openStagePetWindow() {
  if (stagePetWindow && !stagePetWindow.isDestroyed()) {
    if (stagePetWindow.isMinimized()) stagePetWindow.restore()
    stagePetWindow.focus()
    return { ok: true, mode: 'pet-window' }
  }
  if (!pensStage?.ensureStage) throw new Error('PENS stage-session is unavailable')
  const { url } = await pensStage.ensureStage({ modelsDir: resolveStageModelsDir() })
  const win = new BrowserWindow({
    title: 'DIVA 数字人（桌宠）',
    width: 460,
    height: 620,
    minWidth: 280,
    minHeight: 360,
    alwaysOnTop: true,
    backgroundColor: '#14161c',
    icon: resolveIconPath('icon-windows.png'),
    webPreferences: {
      partition: 'persist:pens-stage',
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  stagePetWindow = win
  satelliteWindows.add(win)
  win.setMenuBarVisibility(false)
  win.on('closed', () => {
    satelliteWindows.delete(win)
    if (stagePetWindow === win) stagePetWindow = null
    try { pensStage?.stopStage?.() } catch { /* ignore */ }
  })
  await win.loadURL(url)
  return { ok: true, mode: 'pet-window' }
}

function registerIpc() {
  ipcMain.handle('shell:state', () => publicState())
  ipcMain.handle('shell:activate', (_e, id) => { activateTab(id); return true })
  ipcMain.handle('shell:close-tab', (_e, id) => closeTab(id))
  ipcMain.handle('shell:detach-tab', (_e, { id, screenX, screenY }) => detachTab(id, screenX, screenY))
  ipcMain.handle('shell:reattach-tab', (_e, id) => reattachTab(id))
  ipcMain.handle('shell:window-action', (_e, action) => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    if (action === 'minimize') mainWindow.minimize()
    else if (action === 'maximize') {
      if (mainWindow.isMaximized()) mainWindow.unmaximize()
      else mainWindow.maximize()
    } else if (action === 'close') mainWindow.close()
  })
  ipcMain.handle('shell:detached-action', (_e, { id, action }) => {
    const win = tabs.get(id)?.detachedWindow
    if (!win || win.isDestroyed()) return
    if (action === 'minimize') win.minimize()
    else if (action === 'maximize') {
      if (win.isMaximized()) win.unmaximize()
      else win.maximize()
    } else if (action === 'close') win.close()
  })

  ipcMain.handle('vidol:open', async () => {
    if (!pensVidol?.ensureVidol) throw new Error('PENS vidol-session is unavailable')
    const { url } = await pensVidol.ensureVidol()
    return openOrFocusAppTab({
      id: 'vidol',
      title: 'DivaVidol',
      url,
      partition: 'persist:pens-vidol',
      onClose: () => { try { pensVidol?.stopVidol?.() } catch { /* ignore */ } },
    })
  })
  ipcMain.handle('vidol:close', () => {
    closeTab('vidol')
    try { pensVidol?.stopVidol?.() } catch { /* ignore */ }
    return { ok: true }
  })
  ipcMain.handle('stage:open', () => openStagePetWindow())
  ipcMain.handle('stage:close', () => {
    if (stagePetWindow && !stagePetWindow.isDestroyed()) stagePetWindow.close()
    try { pensStage?.stopStage?.() } catch { /* ignore */ }
    return { ok: true }
  })
}

async function createMainWindow() {
  mainWindow = new BrowserWindow({
    title: 'agent-diva-dsh',
    width: 1400,
    height: 920,
    minWidth: 720,
    minHeight: 520,
    show: false,
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#f3ebe3', symbolColor: '#3a3028', height: TABBAR_HEIGHT },
    backgroundColor: '#fffdfa',
    icon: resolveIconPath('icon-windows.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload-tabbar.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  bindShellShortcuts(mainWindow.webContents)
  const scheduleLayout = () => {
    layoutActiveTab()
    setImmediate(layoutActiveTab)
    setTimeout(layoutActiveTab, 60)
  }
  mainWindow.once('ready-to-show', () => {
    scheduleLayout()
    mainWindow.show()
  })
  mainWindow.on('resize', layoutActiveTab)
  mainWindow.on('maximize', scheduleLayout)
  mainWindow.on('unmaximize', scheduleLayout)
  mainWindow.on('restore', scheduleLayout)
  mainWindow.on('enter-full-screen', scheduleLayout)
  mainWindow.on('leave-full-screen', scheduleLayout)
  mainWindow.on('closed', () => {
    shuttingDown = true
    destroyAllSatellites()
    mainWindow = null
    app.quit()
  })

  await mainWindow.loadFile(path.join(__dirname, 'tabbar.html'))

  // Pinned Tab 0: DIVA (DSH) — show instant loading screen while backend wakes up
  const divaView = createView({ partition: 'persist:diva-dsh', backgroundColor: '#fffdfa' })
  const divaTab = { id: 'diva', title: 'DIVA', kind: 'diva', pinned: true, detachable: false, view: divaView, detachedWindow: null }
  tabs.set('diva', divaTab)
  mainWindow.contentView.addChildView(divaView)

  // Pinned Tab 1: PENS — lazy-loaded on first click to avoid competing with DIVA startup
  const pensView = createView({
    partition: 'persist:pens-launcher',
    preload: path.join(__dirname, 'preload-pens.cjs'),
    backgroundColor: '#e8f3fa',
  })
  const pensTab = { id: 'pens', title: 'PENS', kind: 'pens', pinned: true, detachable: false, view: pensView, detachedWindow: null }
  tabs.set('pens', pensTab)
  mainWindow.contentView.addChildView(pensView)

  activeTabId = 'diva'
  layoutActiveTab()
  broadcastState()

  // Show loading screen immediately, then boot/connect DSH asynchronously without blocking UI.
  await divaView.webContents.loadFile(path.join(__dirname, 'loading.html'))
  resolveDshUrl().then((dshUrl) => {
    if (!divaView.webContents.isDestroyed()) {
      divaView.webContents.loadURL(dshUrl).catch((err) => {
        console.error('[desktop-shell] failed to load DSH URL:', err)
      })
    }
  }).catch((err) => {
    console.error('[desktop-shell] failed to resolve DSH URL:', err)
  })

  const trayIcon = resolveIconPath('tray-windows.ico')
  if (trayIcon) {
    try {
      tray = new Tray(nativeImage.createFromPath(trayIcon))
      tray.setToolTip('agent-diva-dsh')
      tray.on('click', () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          if (mainWindow.isMinimized()) mainWindow.restore()
          mainWindow.show()
          mainWindow.focus()
        }
      })
      tray.setContextMenu(Menu.buildFromTemplate([
        { label: '打开 agent-diva-dsh', click: () => mainWindow?.show() },
        { label: '退出 agent-diva-dsh', click: () => mainWindow?.close() },
      ]))
    } catch {
      // Headless / non-interactive session may disallow tray creation.
    }
  }
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.show()
      mainWindow.focus()
    }
  })
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null)
    loadPensModules()
    registerIpc()
    return createMainWindow()
  })
  app.on('before-quit', () => {
    if (!shuttingDown) destroyAllSatellites()
  })
  app.on('window-all-closed', () => {
    destroyAllSatellites()
    app.quit()
  })
}
