'use strict'
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('detachedBar', {
  reattach: (id) => ipcRenderer.invoke('shell:reattach-tab', id),
  windowAction: (id, action) => ipcRenderer.invoke('shell:detached-action', { id, action }),
})
