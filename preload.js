const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  version: ipcRenderer.sendSync('get-version'),
  validateAndStart: (data) => ipcRenderer.invoke('validate-and-start', data),
});
