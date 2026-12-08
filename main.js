const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 700,
    title: 'Facebook Lite Multi-Session Automation',
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      webviewTag: true // WAJIB AKTIF agar bisa menggunakan <webview> di index.html
    }
  });

  mainWindow.loadFile('index.html');
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});