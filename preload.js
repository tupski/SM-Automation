'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('smMediaStorage', Object.freeze({
  load() {
    return ipcRenderer.sendSync('sm-media-storage:load');
  },
  save(items) {
    return ipcRenderer.sendSync('sm-media-storage:save', items);
  }
}));
