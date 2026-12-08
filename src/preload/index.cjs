const { contextBridge, ipcRenderer } = require('electron');

const appApi = Object.freeze({
  getInfo: () => ipcRenderer.invoke('app:get-info'),
  getVersion: () => ipcRenderer.invoke('app:get-version'),
  getHealth: () => ipcRenderer.invoke('app:get-health'),
  accounts: Object.freeze({
    getCapabilities: () => ipcRenderer.invoke('accounts:capabilities'),
    list: () => ipcRenderer.invoke('accounts:list'),
    create: (input) => ipcRenderer.invoke('accounts:create', input),
    update: (input) => ipcRenderer.invoke('accounts:update', input),
    delete: (input) => ipcRenderer.invoke('accounts:delete', input),
    beginTotpSetup: (input) => ipcRenderer.invoke('accounts:totp-begin', input),
    confirmTotpSetup: (input) => ipcRenderer.invoke('accounts:totp-confirm', input),
    verifyTotp: (input) => ipcRenderer.invoke('accounts:totp-verify', input)
  })
});

contextBridge.exposeInMainWorld('smAutomation', appApi);
