'use strict'
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('tabbar', {
  getState: () => ipcRenderer.invoke('shell:state'),
  activate: (id) => ipcRenderer.invoke('shell:activate', id),
  closeTab: (id) => ipcRenderer.invoke('shell:close-tab', id),
  detachTab: (id, screenX, screenY) => ipcRenderer.invoke('shell:detach-tab', { id, screenX, screenY }),
  windowAction: (action) => ipcRenderer.invoke('shell:window-action', action),
  onState: (listener) => {
    const handler = (_event, state) => listener(state)
    ipcRenderer.on('shell:state-changed', handler)
    return () => ipcRenderer.removeListener('shell:state-changed', handler)
  },
})
