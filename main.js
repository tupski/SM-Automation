const { app, BrowserWindow, clipboard, ipcMain, safeStorage, webContents } = require('electron');
const fs = require('fs');
const path = require('path');
const { generateTotp, decodeBase32 } = require('./modules/totp.js');
const { matchesTrustedFileUrl } = require('./modules/trusted-file-url.cjs');

let mainWindow;
const MEDIA_STORAGE_DIR = 'media-library';
const MEDIA_METADATA_FILE = 'metadata-v1.json';
const MEDIA_THUMBS_DIR = 'thumbnails';
const MEDIA_THUMB_PATTERN = /^med_[a-z0-9_-]+\.(?:jpg|png|webp)$/i;

function getMediaStoragePaths() {
  const root = path.resolve(app.getPath('userData'), MEDIA_STORAGE_DIR);
  return { root, metadata: path.join(root, MEDIA_METADATA_FILE), thumbs: path.join(root, MEDIA_THUMBS_DIR) };
}

function isWithin(parent, target) {
  const relative = path.relative(parent, target);
  return relative === '' || (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative));
}

function readMediaMetadata() {
  const { root, metadata } = getMediaStoragePaths();
  if (!isWithin(root, metadata)) throw new Error('Invalid media metadata path.');
  try {
    const parsed = JSON.parse(fs.readFileSync(metadata, 'utf8'));
    if (!Array.isArray(parsed)) throw new Error('Stored media metadata is invalid.');
    return parsed;
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

function collectMediaFiles(items) {
  const files = new Set();
  for (const item of Array.isArray(items) ? items : []) {
    for (const field of ['thumb', 'dataUrl']) {
      const ref = item && item[field];
      if (ref && typeof ref === 'object' && typeof ref.__mediaThumb === 'string' && MEDIA_THUMB_PATTERN.test(ref.__mediaThumb)) files.add(ref.__mediaThumb);
    }
  }
  return files;
}

function validateMediaEntries(items) {
  if (!Array.isArray(items) || items.length > 100000) throw new Error('Invalid media metadata payload.');
  return items.map(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item) || typeof item.id !== 'string' || !/^med_[a-z0-9_-]+$/i.test(item.id)) throw new Error('Invalid media entry.');
    const safe = { ...item };
    const images = [
      ['thumb', safe.thumb],
      ['dataUrl', safe.dataUrl]
    ];
    for (const [field, value] of images) {
      if (typeof value !== 'string' || !value.startsWith('data:')) continue;
      const match = value.match(/^data:image\/(jpeg|png|webp);base64,([a-z0-9+/=]+)$/i);
      if (!match || match[2].length > (field === 'thumb' ? 8 : 20) * 1024 * 1024) throw new Error(`Invalid media ${field}.`);
      const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
      const filename = `${safe.id}-${field}.${ext}`;
      if (!MEDIA_THUMB_PATTERN.test(filename)) throw new Error('Invalid media filename.');
      safe[field] = { __mediaThumb: filename, __mime: `image/${match[1].toLowerCase()}` };
      safe[`__${field}Data`] = match[2];
    }
    for (const field of ['thumb', 'dataUrl']) {
      const value = safe[field];
      if (value && typeof value === 'object' && (!value.__mediaThumb || !MEDIA_THUMB_PATTERN.test(value.__mediaThumb) || !/^image\/(?:jpeg|png|webp)$/.test(value.__mime || ''))) throw new Error(`Invalid ${field} reference.`);
    }
    return safe;
  });
}

function registerMediaStorageIpc() {
  ipcMain.on('sm-media-storage:load', event => {
    try {
      const { thumbs } = getMediaStoragePaths();
      const items = readMediaMetadata().map(item => {
        for (const field of ['thumb', 'dataUrl']) {
          const reference = item[field];
          if (!reference || typeof reference !== 'object') continue;
          const imagePath = path.resolve(thumbs, reference.__mediaThumb);
          if (!isWithin(thumbs, imagePath) || !MEDIA_THUMB_PATTERN.test(path.basename(imagePath))) throw new Error('Invalid media path.');
          try {
            const bytes = fs.readFileSync(imagePath);
            item[field] = `data:${reference.__mime};base64,${bytes.toString('base64')}`;
          } catch (error) {
            if (error.code === 'ENOENT') item[field] = '';
            else throw error;
          }
        }
        return item;
      });
      event.returnValue = { ok: true, items };
    } catch (error) { event.returnValue = { ok: false, items: [], error: error.message }; }
  });

  ipcMain.on('sm-media-storage:save', (event, payload) => {
    const { root, metadata, thumbs } = getMediaStoragePaths();
    const stagedThumbs = [];
    let tempMetadata = '';
    let oldFiles = new Set();
    try {
      const oldItems = readMediaMetadata();
      oldFiles = collectMediaFiles(oldItems);
      const safeItems = validateMediaEntries(payload);
      fs.mkdirSync(thumbs, { recursive: true });
      for (const item of safeItems) {
        for (const field of ['thumb', 'dataUrl']) {
          const data = item[`__${field}Data`];
          if (!data) continue;
          const target = path.resolve(thumbs, item[field].__mediaThumb);
          if (!isWithin(thumbs, target)) throw new Error('Invalid media destination.');
          const temp = `${target}.${process.pid}.${Date.now()}.${stagedThumbs.length}.tmp`;
          fs.writeFileSync(temp, Buffer.from(data, 'base64'), { flag: 'wx' });
          stagedThumbs.push({ target, temp });
        }
      }
      const diskItems = safeItems.map(item => {
        const out = { ...item };
        delete out.__thumbData;
        delete out.__dataUrlData;
        return out;
      });
      fs.mkdirSync(root, { recursive: true });
      tempMetadata = `${metadata}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tempMetadata, JSON.stringify(diskItems), { encoding: 'utf8', flag: 'wx' });
      for (const staged of stagedThumbs) fs.renameSync(staged.temp, staged.target);
      fs.renameSync(tempMetadata, metadata);
      const retained = collectMediaFiles(diskItems);
      for (const filename of oldFiles) {
        if (!retained.has(filename)) {
          try { fs.unlinkSync(path.join(thumbs, filename)); } catch (_) {}
        }
      }
      event.returnValue = { ok: true };
    } catch (error) {
      stagedThumbs.forEach(staged => { try { fs.unlinkSync(staged.temp); } catch (_) {} });
      if (tempMetadata) { try { fs.unlinkSync(tempMetadata); } catch (_) {} }
      event.returnValue = { ok: false, error: error.message || 'Media storage write failed.' };
    }
  });
}

let totpWindow;
let totpSecret;
const pendingTotpFiles = new Map();
const crypto = require('crypto');

function getTotpPaths(accountId, transactionId) {
  const root = path.resolve(app.getPath('userData'), 'totp');
  const active = path.resolve(root, `${accountId}.enc`);
  const pending = path.resolve(root, `${accountId}.${transactionId}.pending`);
  if (!isWithin(root, active) || !isWithin(root, pending)) throw new Error('Invalid TOTP storage path.');
  return { root, active, pending };
}

function rejectUntrustedTotpSender(event) {
  const expectedUrl = require('node:url').pathToFileURL(path.join(__dirname, 'index.html')).href;
  return !mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents ||
    event.senderFrame !== mainWindow.webContents.mainFrame || !event.senderFrame ||
    !matchesTrustedFileUrl(event.senderFrame.url, expectedUrl);
}

function unlinkTotp(file) {
  try { fs.unlinkSync(file); } catch (error) { if (error.code !== 'ENOENT') throw error; }
}

function cleanupPendingTotp(file) {
  try { unlinkTotp(file); return true; } catch (_) { return false; }
}

function discardPendingTotp(transactionId) {
  const pending = pendingTotpFiles.get(transactionId);
  if (!pending) return true;
  if (!cleanupPendingTotp(pending.file)) return false;
  pendingTotpFiles.delete(transactionId);
  return true;
}

function cleanupOrphanTotpFiles() {
  const { root } = getTotpPaths('acc_cleanup', 'cleanup');
  let entries;
  try { entries = fs.readdirSync(root, { withFileTypes: true }); }
  catch (error) { return error.code === 'ENOENT'; }
  let clean = true;
  for (const entry of entries) {
    if (!entry.isFile() || !/^acc_[a-z0-9_-]{1,80}(?:\.[a-f0-9]{32}\.pending|\.enc\.\d+\.(?:[a-f0-9]{32}|\d+)\.tmp)$/i.test(entry.name)) continue;
    if (!cleanupPendingTotp(path.join(root, entry.name))) clean = false;
  }
  return clean;
}

function openTotpWindow(secret) {
  if (totpWindow) totpWindow.destroy();
  const manual = secret === undefined;
  const window = new BrowserWindow({
    parent: mainWindow, modal: !manual, alwaysOnTop: manual,
    show: false, width: 400, height: manual ? 350 : 220,
    backgroundColor: '#0f172a',
    resizable: false, autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'modules', 'totp-window.cjs'),
      partition: 'totp-display', sandbox: true, contextIsolation: true,
      nodeIntegration: false, devTools: false
    }
  });
  totpWindow = window;
  totpSecret = secret;
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.once('ready-to-show', () => window.show());
  window.once('closed', () => {
    if (totpWindow !== window) return;
    totpWindow = undefined;
    totpSecret = undefined;
  });
  void window.loadFile(path.join(__dirname, 'modules', 'totp-window.html')).catch(() => {
    if (!window.isDestroyed()) window.destroy();
  });
}

function isTrustedTotpDisplay(event) {
  const expectedUrl = require('node:url').pathToFileURL(path.join(__dirname, 'modules', 'totp-window.html')).href;
  if (!totpWindow || event.sender !== totpWindow.webContents || !event.senderFrame ||
      event.senderFrame !== event.sender.mainFrame) return false;
  return matchesTrustedFileUrl(event.senderFrame.url, expectedUrl);
}

function registerTotpIpc() {
  const enrollment = require('./modules/totp-enrollment-main.cjs')({ ipcMain, BrowserWindow, safeStorage, session: require('electron').session, getParent() { return mainWindow; }, rejectUntrustedTotpSender, getTotpPaths, pendingTotpFiles, discardPendingTotp });
  let manualWindow;
  ipcMain.handle('sm-totp:open-local', event => {
    if (rejectUntrustedTotpSender(event)) return false;
    openTotpWindow();
    manualWindow = totpWindow;
    manualWindow.once('closed', () => { manualWindow = undefined; });
    return true;
  });
  ipcMain.handle('sm-totp:reset-local', event => {
    if (!isTrustedTotpDisplay(event) || totpWindow !== manualWindow) return false;
    totpSecret = undefined;
    return true;
  });
  ipcMain.handle('sm-totp:submit-local', (event, formatted) => {
    if (!isTrustedTotpDisplay(event) || totpWindow !== manualWindow || totpSecret !== undefined || typeof formatted !== 'string' ||
        formatted.length > 159 || !/^[A-Z2-7]{4}(?: [A-Z2-7]{4})*(?: [A-Z2-7]{1,3})?$/.test(formatted)) return false;
    const secret = formatted.replace(/ /g, '');
    if (secret.length < 16 || secret.length > 128) return false;
    totpSecret = secret;
    return true;
  });
  ipcMain.handle('sm-totp:display', (event, copy) => {
    if (!isTrustedTotpDisplay(event)) return null;
    if (!totpSecret) return { manual: true };
    const now = Date.now();
    const code = generateTotp(totpSecret, now);
    const result = { code, seconds: Math.ceil((30000 - now % 30000) / 1000) };
    if (copy === true) {
      clipboard.writeText(code);
      if (totpWindow === manualWindow && clipboard.readText() !== code) result.copyFailed = true;
    }
    return result;
  });
  ipcMain.on('sm-totp:code', (event, payload) => {
    if (rejectUntrustedTotpSender(event)) { event.returnValue = { ok: false, error: 'Untrusted TOTP sender.' }; return; }
    try {
      const accountId = payload && payload.accountId;
      if (typeof accountId !== 'string' || !/^acc_[a-z0-9_-]{1,80}$/i.test(accountId)) throw new Error('Invalid account ID.');
      const file = path.resolve(app.getPath('userData'), 'totp', `${accountId}.enc`);
      const root = path.resolve(app.getPath('userData'), 'totp');
      if (!isWithin(root, file)) throw new Error('Invalid TOTP storage path.');
      if (!fs.existsSync(file)) throw new Error('No TOTP secret saved for this account.');
      const encryption = safeStorage;
      if (!encryption.isEncryptionAvailable()) throw new Error('OS encryption is unavailable.');
      const secret = encryption.decryptString(fs.readFileSync(file));
      decodeBase32(secret);
      openTotpWindow(secret);
      event.returnValue = { ok: true };
    } catch (_) { event.returnValue = { ok: false, error: 'TOTP generation failed.' }; }
  });
  ipcMain.on('sm-totp:remove', (event, payload) => {
    if (rejectUntrustedTotpSender(event)) { event.returnValue = { ok: false, error: 'Untrusted TOTP sender.' }; return; }
    try {
      const accountId = payload && payload.accountId;
      if (typeof accountId !== 'string' || !/^acc_[a-z0-9_-]{1,80}$/i.test(accountId)) throw new Error('Invalid account ID.');
      const file = path.resolve(app.getPath('userData'), 'totp', `${accountId}.enc`);
      const root = path.resolve(app.getPath('userData'), 'totp');
      if (!isWithin(root, file)) throw new Error('Invalid TOTP storage path.');
      let cleanupPending = enrollment.cancelAccount(accountId);
      for (const [id, staged] of pendingTotpFiles) {
        if (staged.accountId.toLowerCase() === accountId.toLowerCase() && !discardPendingTotp(id)) cleanupPending = true;
      }
      try {
        unlinkTotp(file);
        event.returnValue = { ok: true, cleanupPending };
      } catch (_) { event.returnValue = { ok: false, error: 'TOTP removal failed.', cleanupPending }; }
    } catch (_) { event.returnValue = { ok: false, error: 'TOTP removal failed.' }; }
  });
}

// Upload foto Marketplace lewat Chrome DevTools Protocol.
// DOM.setFileInputFiles menembus value tracker React/Facebook karena bekerja di level browser,
// bukan lewat DataTransfer/JS halaman. Dipanggil hanya untuk webview milik jendela pengirim.
const UPLOAD_IMAGE_EXT = /\.(?:jpe?g|png|webp|gif|bmp)$/i;
const UPLOAD_MAX_BYTES = 25 * 1024 * 1024;

function registerMarketplaceUploadIpc() {
  ipcMain.handle('sm-marketplace:set-file-input-files', async (event, payload) => {
    let attachedHere = false;
    let dispatched = false;
    let target = null;
    try {
      const webContentsId = payload && payload.webContentsId;
      const files = payload && payload.files;
      if (!Number.isInteger(webContentsId)) throw new Error('Invalid webContents id.');
      target = webContents.fromId(webContentsId);
      if (!target || target.isDestroyed()) throw new Error('Target webContents unavailable.');
      // Hanya izinkan guest webview yang benar-benar milik jendela pengirim.
      if (target.hostWebContents !== event.sender) throw new Error('Untrusted upload target.');
      if (!Array.isArray(files) || files.length === 0 || files.length > 10) throw new Error('Invalid file list.');
      const validated = files.map(file => {
        if (typeof file !== 'string' || !path.isAbsolute(file)) throw new Error('Invalid file path.');
        if (!UPLOAD_IMAGE_EXT.test(file)) throw new Error('Unsupported image file.');
        const stat = fs.statSync(file);
        if (!stat.isFile()) throw new Error('Not a regular file.');
        if (stat.size > UPLOAD_MAX_BYTES) throw new Error('Image file too large.');
        return file;
      });
      const debuggerClient = target.debugger;
      attachedHere = !debuggerClient.isAttached();
      if (attachedHere) debuggerClient.attach('1.3');
      await debuggerClient.sendCommand('DOM.enable');
      // depth: 1 cukup; DOM.querySelector mencari ke seluruh subtree tanpa perlu snapshot penuh.
      const doc = await debuggerClient.sendCommand('DOM.getDocument', { depth: 1, pierce: true });
      if (!doc || !doc.root || !doc.root.nodeId) throw new Error('Document root unavailable.');
      const marked = await debuggerClient.sendCommand('DOM.querySelectorAll', {
        nodeId: doc.root.nodeId, selector: 'input[type="file"][data-sm-photo-target="1"]'
      });
      const ids = marked && Array.isArray(marked.nodeIds) ? marked.nodeIds : [];
      if (ids.length !== 1 || !ids[0]) throw new Error('Expected exactly one proven photo input.');
      dispatched = true;
      await debuggerClient.sendCommand('DOM.setFileInputFiles', { nodeId: ids[0], files: validated });
      return { ok: true, count: validated.length };
    } catch (error) {
      return { ok: false, dispatched, error: error && error.message ? error.message : String(error) };
    } finally {
      if (attachedHere && target) {
        try { if (target.debugger.isAttached()) target.debugger.detach(); } catch (_) {}
      }
    }
  });
}

function createWindow() {
  registerMediaStorageIpc();
  registerTotpIpc();
  registerMarketplaceUploadIpc();
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 700,
    title: 'SMM Automation',
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      preload: path.join(__dirname, 'preload.js'),
      webviewTag: true // WAJIB AKTIF agar bisa menggunakan <webview> di index.html
    }
  });

  mainWindow.webContents.once('destroyed', () => {
    for (const transactionId of pendingTotpFiles.keys()) {
      try { discardPendingTotp(transactionId); } catch (_) {}
    }
  });
  return mainWindow.loadFile(path.join(__dirname, 'index.html'));
}

if (process.type === 'browser' || require.main === module) {
  if (!app) throw new Error('Electron app API unavailable. Start with npm start.');
  const ownsInstanceLock = app.requestSingleInstanceLock();
  if (!ownsInstanceLock) {
    app.exit(0);
  } else {
    app.on('second-instance', () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    });
    app.whenReady().then(() => {
      if (!cleanupOrphanTotpFiles()) console.warn('TOTP staging cleanup incomplete.');
      return createWindow();
    }).catch(error => {
      console.error('Electron startup failed:', error);
      app.exit(1);
    });
  }
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}

module.exports = { getMediaStoragePaths, isWithin, collectMediaFiles, validateMediaEntries, readMediaMetadata, registerMediaStorageIpc, registerTotpIpc, registerMarketplaceUploadIpc, setMainWindowForTests: window => { mainWindow = window; } };
