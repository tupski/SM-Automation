'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function expose(name, api) {
  Object.freeze(api);
  if (process.contextIsolated) contextBridge.exposeInMainWorld(name, api);
  else window[name] = api;
}

expose('smMediaStorage', {
  load() {
    return ipcRenderer.sendSync('sm-media-storage:load');
  },
  save(items) {
    return ipcRenderer.sendSync('sm-media-storage:save', items);
  }
});

expose('smTotp', {
  openLocal() {
    return ipcRenderer.invoke('sm-totp:open-local');
  },
  enroll(accountId, mode) {
    return ipcRenderer.invoke('sm-totp:enroll', { accountId, mode });
  },
  code(accountId) {
    return ipcRenderer.sendSync('sm-totp:code', { accountId });
  },
  remove(accountId) {
    return ipcRenderer.sendSync('sm-totp:remove', { accountId });
  }
});

expose('smMarketplace', {
  setFileInputFiles(webContentsId, files) {
    return ipcRenderer.invoke('sm-marketplace:set-file-input-files', { webContentsId, files });
  }
});
