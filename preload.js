const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  detectTools: () => ipcRenderer.invoke('tools:detect'),
  getSetting: (key) => ipcRenderer.invoke('settings:get', key),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSetting: (key, value) => ipcRenderer.invoke('settings:save', key, value),
  selectFolder: () => ipcRenderer.invoke('dialog:select-folder'),
  selectFile: () => ipcRenderer.invoke('dialog:select-file'),
  selectVideo: () => ipcRenderer.invoke('dialog:select-video'),
  validatePath: (filePath) => ipcRenderer.invoke('path:validate', filePath),
  getVideoInfo: (url) => ipcRenderer.invoke('video:get-info', url),
  listFormats: (url) => ipcRenderer.invoke('video:list-formats', url),
  downloadVideo: (params) => ipcRenderer.invoke('video:download', params),
  onDownloadProgress: (callback) => {
    const handler = (_, data) => callback(data);
    ipcRenderer.on('video:download-progress', handler);
    return () => ipcRenderer.removeListener('video:download-progress', handler);
  },
  trimVideo: (params) => ipcRenderer.invoke('video:trim', params),
  onTrimProgress: (callback) => {
    const handler = (_, data) => callback(data);
    ipcRenderer.on('video:trim-progress', handler);
    return () => ipcRenderer.removeListener('video:trim-progress', handler);
  }
});
