const { contextBridge, ipcRenderer } = require('electron');

const appApi = Object.freeze({
  getAppInfo: () => ipcRenderer.invoke('app:get-info')
});

contextBridge.exposeInMainWorld('smAutomation', appApi);
