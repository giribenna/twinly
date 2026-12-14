const { contextBridge, ipcRenderer, webUtils } = require('electron');

const on = (ch) => (cb) => ipcRenderer.on(ch, (_e, m) => cb(m));
contextBridge.exposeInMainWorld('tw', {
  defaults: () => ipcRenderer.invoke('defaults'),
  pickFolders: () => ipcRenderer.invoke('pick-folders'),
  pickFolder: (title) => ipcRenderer.invoke('pick-folder', title),
  countFolder: (p, o) => ipcRenderer.invoke('count-folder', p, o),
  driveInfo: (p) => ipcRenderer.invoke('drive-info', p),
  scanStart: (o) => ipcRenderer.invoke('scan-start', o),
  scanPause: () => ipcRenderer.invoke('scan-pause'),
  scanResume: () => ipcRenderer.invoke('scan-resume'),
  scanCancel: () => ipcRenderer.invoke('scan-cancel'),
  remove: (list, o) => ipcRenderer.invoke('remove', list, o),
  restore: (id) => ipcRenderer.invoke('restore', id),
  purge: (id) => ipcRenderer.invoke('purge', id),
  history: () => ipcRenderer.invoke('history'),
  consolidate: (items, o) => ipcRenderer.invoke('consolidate', items, o),
  search: (q) => ipcRenderer.invoke('search', q),
  showInFolder: (p) => ipcRenderer.invoke('show-in-folder', p),
  openPath: (p) => ipcRenderer.invoke('open-path', p),
  pathForFile: (f) => { try { return webUtils.getPathForFile(f); } catch (_) { return null; } },
  onScan: on('scan'),
  onCat: on('cat'),
  onOp: on('op')
});
