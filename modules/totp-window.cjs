'use strict';

const { ipcRenderer } = require('electron');

function formatSecret(value) {
  const compact = value.trim().replace(/^2FA(?:\s*:\s*|\s+)/i, '').replace(/\s/g, '');
  if (!/^[a-zA-Z2-7]{16,128}$/.test(compact)) return null;
  return compact.toUpperCase().match(/.{1,4}/g).join(' ');
}

window.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('manual');
  const secret = document.getElementById('secret');
  const generate = document.getElementById('generate');
  const reset = document.getElementById('reset');
  const code = document.getElementById('code');
  const countdown = document.getElementById('countdown');
  const copy = document.getElementById('copy');
  const status = document.getElementById('status');
  let busy = false;
  let manual = false;
  let copying = false;
  let refreshTimer;
  let displayRequest = 0;

  async function refresh(shouldCopy = false) {
    if (busy || copying) return;
    copying = manual && shouldCopy;
    clearTimeout(refreshTimer);
    const request = ++displayRequest;
    try {
      const current = await ipcRenderer.invoke('sm-totp:display', shouldCopy);
      if (request !== displayRequest) return;
      if (!current) throw new Error('Display closed');
      if (current.manual) {
        manual = true;
        copy.hidden = true;
        form.hidden = false;
        countdown.textContent = '';
        secret.focus();
        return;
      }
      copy.hidden = false;
      code.textContent = current.code;
      countdown.textContent = `Berganti dalam ${current.seconds} detik`;
      if (shouldCopy) status.textContent = current.copyFailed
        ? 'Kode gagal disalin. Coba lagi.' : 'Kode disalin.';
      copy.disabled = false;
      refreshTimer = setTimeout(() => void refresh(), 1000 - Date.now() % 1000);
    } catch {
      if (request !== displayRequest) return;
      if (manual && shouldCopy) {
        status.textContent = 'Kode gagal disalin. Coba lagi.';
        refreshTimer = setTimeout(() => void refresh(), 1000 - Date.now() % 1000);
        return;
      }
      copy.disabled = true;
      code.textContent = '------';
      countdown.textContent = 'Kode tidak tersedia.';
      status.textContent = '';
    } finally {
      if (shouldCopy) copying = false;
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || secret.readOnly) return;
    const formatted = formatSecret(secret.value);
    if (!formatted) {
      status.textContent = 'Masukkan 16–128 karakter Base32 (A–Z, 2–7).';
      secret.focus();
      return;
    }
    busy = true;
    generate.disabled = true;
    secret.readOnly = true;
    status.textContent = '';
    const accepted = await ipcRenderer.invoke('sm-totp:submit-local', formatted).catch(() => false);
    busy = false;
    generate.disabled = false;
    if (!accepted) {
      secret.readOnly = false;
      status.textContent = 'Kode tidak dapat dibuat.';
      secret.focus();
      return;
    }
    secret.value = formatted;
    secret.setSelectionRange(0, 0);
    generate.hidden = true;
    reset.hidden = false;
    reset.focus();
    void refresh();
  });
  reset.addEventListener('click', async () => {
    if (busy || copying || !secret.readOnly) return;
    busy = true;
    ++displayRequest;
    clearTimeout(refreshTimer);
    secret.value = '';
    code.textContent = '------';
    countdown.textContent = '';
    status.textContent = '';
    copy.disabled = true;
    copy.hidden = true;
    const cleared = await ipcRenderer.invoke('sm-totp:reset-local').catch(() => false);
    busy = false;
    if (!cleared) {
      status.textContent = 'Kunci tidak dapat dihapus. Tutup jendela untuk menghapusnya.';
      return;
    }
    reset.hidden = true;
    generate.hidden = false;
    secret.readOnly = false;
    secret.focus();
  });
  copy.addEventListener('click', event => {
    if (event.isTrusted && !copy.disabled && !copy.hidden) void refresh(true);
  });
  document.getElementById('close').addEventListener('click', () => window.close());
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape') window.close();
  });
  void refresh();
});
