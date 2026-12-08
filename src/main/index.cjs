const { app, BrowserWindow, ipcMain, session } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const APP_ORIGIN = pathToFileURL(path.join(__dirname, '..', 'renderer', 'index.html')).href;
const IPC_CHANNELS = Object.freeze({ getAppInfo: 'app:get-info' });

function isAppDocument(candidate) {
  try {
    const actual = new URL(candidate);
    const expected = new URL(APP_ORIGIN);
    return actual.protocol === 'file:' && actual.href === expected.href;
  } catch {
    return false;
  }
}

function registerIpcHandlers() {
  ipcMain.handle(IPC_CHANNELS.getAppInfo, (event) => {
    if (event.sender !== BrowserWindow.getAllWindows().find((window) => window.webContents === event.sender)?.webContents ||
        !isAppDocument(event.senderFrame.url) ||
        event.senderFrame !== event.sender.mainFrame) {
      throw new Error('Unauthorized IPC sender');
    }
    return Object.freeze({ name: app.getName(), version: app.getVersion() });
  });
}

function applyNavigationPolicy(contents) {
  contents.on('will-navigate', (event, destination) => {
    if (!isAppDocument(destination)) event.preventDefault();
  });
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 720,
    minHeight: 560,
    title: 'SM Automation',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'index.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webviewTag: false
    }
  });

  applyNavigationPolicy(window.webContents);
  window.webContents.on('will-attach-webview', (event) => event.preventDefault());
  window.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  return window;
}

app.whenReady().then(() => {
  registerIpcHandlers();
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  app.on('web-contents-created', (_event, contents) => applyNavigationPolicy(contents));
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('will-quit', () => {
  ipcMain.removeHandler(IPC_CHANNELS.getAppInfo);
});
