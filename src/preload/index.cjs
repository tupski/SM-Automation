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
  }),
  proxies: Object.freeze({
    getCapabilities: () => ipcRenderer.invoke('proxies:capabilities'),
    list: () => ipcRenderer.invoke('proxies:list'),
    create: (input) => ipcRenderer.invoke('proxies:create', input),
    update: (input) => ipcRenderer.invoke('proxies:update', input),
    delete: (input) => ipcRenderer.invoke('proxies:delete', input),
    assign: (input) => ipcRenderer.invoke('proxies:assign', input),
    unassign: (input) => ipcRenderer.invoke('proxies:unassign', input),
    listAssignments: () => ipcRenderer.invoke('proxies:assignments-list'),
    history: (input) => ipcRenderer.invoke('proxies:history', input),
    test: (input) => ipcRenderer.invoke('proxies:test', input)
  })
});

contextBridge.exposeInMainWorld('smAutomation', appApi);
