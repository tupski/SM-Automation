const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');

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

function createWindow() {
  registerMediaStorageIpc();
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 700,
    title: 'Facebook Lite Multi-Session Automation',
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      preload: path.join(__dirname, 'preload.js'),
      webviewTag: true // WAJIB AKTIF agar bisa menggunakan <webview> di index.html
    }
  });

  mainWindow.loadFile('index.html');
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

module.exports = { getMediaStoragePaths, isWithin, collectMediaFiles, validateMediaEntries, readMediaMetadata, registerMediaStorageIpc };
