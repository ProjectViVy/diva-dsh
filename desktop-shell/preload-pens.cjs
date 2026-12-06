'use strict'
// Same minimal bridge contract as ProjectViVy/pens preload.cjs.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('pens', {
  openStage: () => ipcRenderer.invoke('stage:open'),
  closeStage: () => ipcRenderer.invoke('stage:close'),
  openVidol: () => ipcRenderer.invoke('vidol:open'),
  closeVidol: () => ipcRenderer.invoke('vidol:close'),
})
