'use strict';
const { ipcRenderer } = require('electron');

window.addEventListener('DOMContentLoaded', async () => {
  const byId = id => document.getElementById(id);
  const input = byId('secret');
  const status = byId('status');
  const confirm = byId('confirm');
  let session;
  const cancel = () => window.close();
  byId('cancel').addEventListener('click', event => { if (event.isTrusted) cancel(); });
  window.addEventListener('keydown', event => { if (event.isTrusted && event.key === 'Escape') cancel(); });
  byId('enrollment').addEventListener('submit', async event => {
    event.preventDefault();
    if (!event.isTrusted || !session || confirm.disabled) return;
    confirm.disabled = true;
    const payload = { action: 'confirm', token: session.token, accountId: session.accountId };
    if (session.mode === 'manual') payload.secret = input.value;
    try {
      const result = await ipcRenderer.invoke('sm-totp:enrollment-action', payload);
      if (!result.ok) {
        status.textContent = result.error;
        if (result.invalid) { input.setAttribute('aria-invalid', 'true'); input.focus(); }
      }
    } catch (_) { status.textContent = 'Penyiapan gagal. Tutup lalu buka kembali.'; }
    finally { confirm.disabled = false; }
  });
  input.addEventListener('input', () => { input.removeAttribute('aria-invalid'); status.textContent = ''; });
  try {
    session = await ipcRenderer.invoke('sm-totp:enrollment-read');
    if (!session.ok) throw new Error();
    byId('account').textContent = `Akun: ${session.accountId}`;
    byId(session.mode).hidden = false;
    if (session.mode === 'generated') byId('qr').src = session.qr;
    else input.focus();
    confirm.disabled = false;
  } catch (_) { status.textContent = 'Penyiapan tidak tersedia. Tutup lalu buka kembali.'; }
});
