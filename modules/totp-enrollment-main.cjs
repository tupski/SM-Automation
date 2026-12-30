'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { matchesTrustedFileUrl } = require('./trusted-file-url.cjs');
const { randomBytes } = require('node:crypto');
const { generateSecret, decodeBase32, buildOtpAuthUri, renderQrDataUrl } = require('./totp.js');
const file = path.join(__dirname, 'totp-enrollment.html');
const url = pathToFileURL(file).href;

module.exports = function register({ ipcMain, BrowserWindow, safeStorage, session, getParent, rejectUntrustedTotpSender, getTotpPaths, pendingTotpFiles, discardPendingTotp }) {
  let current;
  const denied = { ok: false, error: 'Permintaan TOTP ditolak.' };
  const cancelled = { ok: false, error: 'Penyiapan dibatalkan. Buka kembali untuk mencoba lagi.' };
  const failed = { ok: false, error: 'TOTP tidak tersimpan. Periksa sesi Facebook dan enkripsi OS, lalu coba lagi.' };
  async function eligible(id) {
    if (typeof id !== 'string' || !/^acc_[a-z0-9_-]{1,80}$/.test(id)) return false;
    const cookies = await session.fromPartition(`persist:fb_session_static_${id}`).cookies.get({ url: 'https://www.facebook.com/', name: 'c_user' });
    return cookies.some(cookie => /^\d+$/.test(cookie.value));
  }
  function finish(tx, result) {
    if (current !== tx) return false;
    current = undefined;
    clearTimeout(tx.timer);
    for (const [target, name, callback] of tx.listeners) target.removeListener(name, callback);
    const dirty = !discardPendingTotp(tx.id);
    tx.preview = undefined;
    if (tx.window && !tx.window.isDestroyed()) tx.window.destroy();
    tx.resolve(dirty ? { ok: false, error: 'Pembersihan TOTP gagal. Mulai ulang aplikasi.' } : result);
    return dirty;
  }
  function stage(tx, secret) {
    const { root, pending } = getTotpPaths(tx.accountId, tx.id);
    fs.mkdirSync(root, { recursive: true });
    const ciphertext = safeStorage.encryptString(secret);
    const fd = fs.openSync(pending, 'wx', 0o600);
    pendingTotpFiles.set(tx.id, { accountId: tx.accountId, file: pending });
    try { fs.writeFileSync(fd, ciphertext); } finally { fs.closeSync(fd); }
  }
  ipcMain.handle('sm-totp:enroll', async (event, payload) => {
    const { accountId, mode } = payload || {};
    if (current || rejectUntrustedTotpSender(event) || !['manual', 'generated'].includes(mode)) return denied;
    const tx = { accountId, mode, id: randomBytes(16).toString('hex'), listeners: [], expires: Date.now() + 300000 };
    const result = new Promise(resolve => { tx.resolve = resolve; });
    current = tx;
    const cancel = () => finish(tx, cancelled);
    const listen = (target, name, callback) => {
      target.on(name, callback);
      tx.listeners.push([target, name, callback]);
    };
    try {
      tx.timer = setTimeout(cancel, 300000);
      tx.timer.unref();
      listen(event.sender, 'destroyed', cancel);
      listen(event.sender, 'did-start-navigation', (_event, _url, _same, top) => { if (top) cancel(); });
      if (!await eligible(accountId) || current !== tx || rejectUntrustedTotpSender(event) || !safeStorage.isEncryptionAvailable()) {
        finish(tx, failed);
        return result;
      }
      const window = tx.window = new BrowserWindow({ parent: getParent(), modal: true, show: false, width: 420, height: 500, autoHideMenuBar: true,
        webPreferences: { preload: path.join(__dirname, 'totp-enrollment.cjs'), partition: 'totp-enrollment', sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: false } });
      listen(window, 'closed', cancel);
      listen(window, 'ready-to-show', () => window.show());
      const wc = window.webContents;
      wc.setWindowOpenHandler(() => ({ action: 'deny' }));
      for (const name of ['will-navigate', 'will-redirect']) listen(wc, name, navigation => { navigation.preventDefault(); cancel(); });
      listen(wc, 'did-start-navigation', (_event, target, same, top) => {
        if (!top) return;
        if (target !== url || same || tx.started) cancel();
        tx.started = true;
      });
      listen(wc, 'render-process-gone', cancel);
      if (mode === 'generated') {
        const secret = generateSecret();
        const uri = buildOtpAuthUri(secret, accountId);
        tx.preview = { qr: renderQrDataUrl(uri) };
        stage(tx, secret);
      }
      void window.loadFile(file).catch(cancel);
    } catch (_) { finish(tx, failed); }
    return result;
  });
  function authorized(event) {
    const tx = current;
    if (!tx || !tx.window || tx.window.isDestroyed() || event.sender !== tx.window.webContents ||
        !event.senderFrame || event.senderFrame !== event.sender.mainFrame ||
        !matchesTrustedFileUrl(event.senderFrame.url, url)) return;
    if (Date.now() >= tx.expires) { finish(tx, cancelled); return; }
    return tx;
  }
  ipcMain.handle('sm-totp:enrollment-read', event => {
    const tx = authorized(event);
    return tx ? { ok: true, accountId: tx.accountId, token: tx.id, mode: tx.mode, ...tx.preview } : denied;
  });
  ipcMain.handle('sm-totp:enrollment-action', async (event, payload) => {
    const tx = authorized(event);
    const { accountId, token, action, secret } = payload || {};
    if (!tx || tx.accountId !== accountId || tx.id !== token) return denied;
    if (action === 'cancel') { finish(tx, cancelled); return { ok: true }; }
    if (action !== 'confirm' || tx.confirming) return denied;
    if (tx.mode === 'manual') {
      try {
        if (typeof secret !== 'string' || secret.length > 256) throw new Error();
        decodeBase32(secret);
      } catch (_) { return { ok: false, invalid: true, error: 'Masukkan secret Base32 yang valid dari penyedia akun.' }; }
    } else if (secret !== undefined) return denied;
    tx.confirming = true;
    try {
      if (!await eligible(accountId) || authorized(event) !== tx || !safeStorage.isEncryptionAvailable()) throw new Error();
      if (tx.mode === 'manual') stage(tx, secret.toUpperCase().replace(/[=\s-]/g, ''));
      const staged = pendingTotpFiles.get(token);
      decodeBase32(safeStorage.decryptString(fs.readFileSync(staged.file)));
      fs.renameSync(staged.file, getTotpPaths(accountId, token).active);
      pendingTotpFiles.delete(token);
      finish(tx, { ok: true });
      return { ok: true };
    } catch (_) { finish(tx, failed); return failed; }
  });
  return { cancelAccount(id) { return current && current.accountId === id.toLowerCase() ? finish(current, cancelled) : false; } };
};
