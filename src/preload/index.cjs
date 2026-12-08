const { contextBridge, ipcRenderer } = require('electron');

const appApi = Object.freeze({
  getInfo: () => ipcRenderer.invoke('app:get-info'),
  getVersion: () => ipcRenderer.invoke('app:get-version'),
  getHealth: () => ipcRenderer.invoke('app:get-health')
});

contextBridge.exposeInMainWorld('smAutomation', appApi);
