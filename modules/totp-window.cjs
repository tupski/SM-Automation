'use strict';

const { ipcRenderer } = require('electron');

window.addEventListener('DOMContentLoaded', () => {
  const code = document.getElementById('code');
  const countdown = document.getElementById('countdown');
  const copy = document.getElementById('copy');
  const status = document.getElementById('status');
  let pending = false;

  async function refresh(shouldCopy = false) {
    if (pending) return;
    pending = true;
    copy.disabled = true;
    try {
      const current = await ipcRenderer.invoke('sm-totp:display', shouldCopy);
      if (!current) throw new Error('Display closed');
      code.textContent = current.code;
      countdown.textContent = `Berganti dalam ${current.seconds} detik`;
      if (shouldCopy) status.textContent = 'Kode disalin.';
      copy.disabled = false;
    } catch {
      code.textContent = '------';
      countdown.textContent = 'Kode tidak tersedia.';
      status.textContent = '';
    } finally {
      pending = false;
    }
  }

  copy.addEventListener('click', () => void refresh(true));
  document.getElementById('close').addEventListener('click', () => window.close());
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape') window.close();
  });
  void refresh();
  setInterval(() => void refresh(), 250);
});
