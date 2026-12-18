const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ml', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  setMode: (mode) => ipcRenderer.invoke('mode:set', mode),
  getStatus: () => ipcRenderer.invoke('status:get'),
  onSettings: (cb) => ipcRenderer.on('settings:changed', (event, s) => cb(s)),
  onStatus: (cb) => ipcRenderer.on('status:update', (event, s) => cb(s)),
  onAudioRetry: (cb) => ipcRenderer.on('audio:retry', () => cb()),
  reportStatus: (s) => ipcRenderer.send('overlay:status', s),
  setIdle: (idle) => ipcRenderer.send('overlay:idle', idle),
  openPanel: () => ipcRenderer.send('panel:open'),
  retryAudio: () => ipcRenderer.send('audio:retry'),
  logError: (msg) => ipcRenderer.send('log:error', msg)
});
