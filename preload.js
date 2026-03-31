const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  validateAndStart: (data) => ipcRenderer.invoke('validate-and-start', data),
});
