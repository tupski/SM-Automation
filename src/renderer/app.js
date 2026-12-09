import { createRuntimeAdapter, createAppClient } from './runtime-adapters.js';
import { renderMediaLibrary } from './media-library.js';
import { renderCalendar } from './calendar.js';
import { renderQueueManager } from './queue-manager.js';
import { renderScheduler } from './scheduler.js';

const content = document.getElementById('page-content');
const runtimeLabel = document.getElementById('runtime-label');
const breadcrumb = document.getElementById('breadcrumb');
const navLinks = [...document.querySelectorAll('[data-page]')];
const pages = Object.freeze({
  dashboard: { title: 'Dashboard', ready: true }, accounts: { title: 'Accounts', ready: true }, proxies: { title: 'Proxies', ready: true },
  'content-manager': { title: 'Content manager', ready: true }, 'media-library': { title: 'Media library', ready: true },
  calendar: { title: 'Content calendar', ready: true }, 'queue-manager': { title: 'Queue manager', ready: true }, scheduler: { title: 'Scheduler', ready: true },
  'posting-history': { title: 'Posting history', ready: false }, analytics: { title: 'Analytics', ready: false }, plugins: { title: 'Plugins', ready: false }, settings: { title: 'Settings', ready: true }
});

function currentPage() { return location.hash.slice(1) || 'dashboard'; }

function renderPage() {
  const key = currentPage();
  const page = pages[key] || pages.dashboard;
  breadcrumb.textContent = `Workspace / ${page.title}`;
  navLinks.forEach((link) => {
    const selected = link.dataset.page === key;
    link.classList.toggle('is-current', selected);
    if (selected && page.ready) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  if (key === 'accounts') renderAccounts();
  else if (key === 'proxies') renderProxies();
  else if (key === 'content-manager') renderContentManager();
  else if (key === 'media-library') void renderMediaLibrary({ content, client: createAppClient(createRuntimeAdapter(window)), escapeHtml, setFeedback });
  else if (key === 'calendar') void renderCalendar({ content, client: createAppClient(createRuntimeAdapter(window)), escapeHtml, setFeedback });
  else if (key === 'queue-manager') void renderQueueManager({ content, client: createAppClient(createRuntimeAdapter(window)), escapeHtml, setFeedback });
  else if (key === 'scheduler') void renderScheduler({ content, client: createAppClient(createRuntimeAdapter(window)), escapeHtml, setFeedback });
  else if (key === 'settings') void renderSettings();
  else content.innerHTML = page.ready ? `
    <section class="intro" aria-labelledby="page-title"><p class="eyebrow">LOCAL WORKSPACE</p><h1 id="page-title">A clear starting point.</h1><p class="intro-copy">Shared desktop and browser shell is ready. Account metadata and local TOTP are available in desktop runtime when storage capabilities are present.</p></section>
    <section class="release-panel" aria-labelledby="release-title"><div class="release-heading"><div><p class="section-kicker">CURRENT FOUNDATION</p><h2 id="release-title">Hybrid application shell</h2></div><span id="runtime-state" class="release-state"><span class="status-dot" aria-hidden="true"></span>Checking runtime</span></div>
      <p class="release-copy">App metadata and health use shared runtime contract. Account features require desktop SQLite and OS-backed encryption. Other workflows remain staged for migration.</p><div class="release-rule"></div><div class="release-meta"><span>Application</span><strong id="app-info" role="status">Loading local application details…</strong></div><div class="release-meta"><span>Version</span><strong id="app-version">Loading…</strong></div></section>
    <section class="scope-section" aria-labelledby="scope-title"><div class="section-head"><div><p class="section-kicker">MIGRATION STATUS</p><h2 id="scope-title">Next work areas</h2></div><p class="section-note">Account records available in Accounts.</p></div>
      <div class="scope-list"><article class="scope-row"><span class="scope-index">01</span><div><h3>Content workflows</h3><p>Drafts, previews, approvals and media</p></div><span class="row-state">Coming soon</span></article><article class="scope-row"><span class="scope-index">02</span><div><h3>Operations</h3><p>Queues, scheduling, history and monitoring</p></div><span class="row-state">Coming soon</span></article></div></section>` : `
    <section class="intro" aria-labelledby="page-title"><p class="eyebrow">ROADMAP DESTINATION</p><h1 id="page-title">${page.title}</h1><p class="intro-copy">This destination is not implemented in current foundation.</p></section>
    <section class="release-panel placeholder-panel"><p class="section-kicker">STATUS</p><h2>Coming soon</h2><p class="release-copy">No ${page.title.toLowerCase()} workflow is connected. This page is a real route placeholder and has no active controls.</p><a class="back-link" href="#dashboard">Return to Dashboard</a></section>`;
  document.getElementById('main-content').focus({ preventScroll: true });
  if (key === 'dashboard') void loadRuntimeStatus();
}

function createAccountClient() { return createAppClient(createRuntimeAdapter(window)); }
function createProxyClient() { return createAppClient(createRuntimeAdapter(window)); }
function setFeedback(element, message, error = false) {
  element.textContent = message;
  element.classList.toggle('error-state', error);
  element.classList.toggle('success-state', !error);
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
}

async function renderSettings() {
  content.innerHTML = `<section class="intro" aria-labelledby="page-title"><p class="eyebrow">LOCAL OPERATIONS</p><h1 id="page-title">Settings</h1><p class="intro-copy">Electron main owns scheduler runtime. UTC instants persist; selected IANA time zone controls display and DST checks.</p></section><section class="release-panel content-panel" aria-labelledby="scheduler-settings-title"><div class="release-heading"><div><p class="section-kicker">SCHEDULER</p><h2 id="scheduler-settings-title">Execution settings</h2></div></div><p id="scheduler-capability" class="account-note" role="status">Loading scheduler…</p><p id="scheduler-feedback" class="account-feedback" role="status" aria-live="polite"></p><form id="scheduler-form"><label for="scheduler-enabled">Scheduler state</label><select id="scheduler-enabled" name="enabled"><option value="true">Enabled</option><option value="false">Paused</option></select><label for="scheduler-interval">Check interval (ms)</label><input id="scheduler-interval" name="intervalMs" type="number" min="250" max="60000" step="250" required><label for="scheduler-zone">Display time zone (IANA)</label><input id="scheduler-zone" name="timeZone" required maxlength="128" autocomplete="off" aria-describedby="scheduler-zone-help"><p id="scheduler-zone-help" class="release-copy">Example: Asia/Jakarta, America/New_York. Concurrency fixed at one worker.</p><div class="dialog-actions"><button class="primary-button" type="submit">Save settings</button></div></form></section>`;
  const client = createAppClient(createRuntimeAdapter(window));
  const capability = await client.scheduler.getCapabilities();
  const status = document.getElementById('scheduler-capability');
  const feedback = document.getElementById('scheduler-feedback');
  if (!capability.ok || !capability.data.available) { setFeedback(status, capability.data?.reason || capability.error?.message || 'Scheduler unavailable.', true); return; }
  const settings = capability.data.settings;
  document.getElementById('scheduler-enabled').value = String(settings.enabled);
  document.getElementById('scheduler-interval').value = String(settings.intervalMs);
  document.getElementById('scheduler-zone').value = settings.timeZone;
  setFeedback(status, `Scheduler ${capability.data.running ? 'running' : 'stopped'}; last tick ${capability.data.lastTickAt || 'not yet recorded'}.${capability.data.lastError ? ` Error: ${capability.data.lastError}` : ''}`, Boolean(capability.data.lastError));
  document.getElementById('scheduler-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!event.currentTarget.reportValidity()) return;
    const result = await client.scheduler.setSettings({ enabled: document.getElementById('scheduler-enabled').value === 'true', intervalMs: Number(document.getElementById('scheduler-interval').value), timeZone: document.getElementById('scheduler-zone').value.trim(), concurrency: 1 });
    if (!result.ok) { setFeedback(feedback, result.error.message, true); return; }
    setFeedback(feedback, 'Scheduler settings saved.');
  });
}

async function renderAccounts() {
  content.innerHTML = `
    <section class="intro" aria-labelledby="page-title"><p class="eyebrow">ACCOUNT REGISTER</p><h1 id="page-title">Accounts</h1><p class="intro-copy">Keep account labels and platform ownership organized locally. Authentication and verification remain user directed.</p></section>
    <section class="release-panel account-panel" aria-labelledby="accounts-title"><div class="release-heading"><div><p class="section-kicker">SUPPORTED PLATFORMS</p><h2 id="accounts-title">Account records</h2></div><button class="primary-button" id="add-account" type="button">Add account</button></div>
      <p id="account-capability" class="account-note" role="status">Checking secure account storage…</p><p id="account-feedback" class="account-feedback" role="status" aria-live="polite"></p>
      <div id="account-list" class="account-list"><p class="loading-state" role="status">Loading accounts…</p></div></section>
    <dialog id="account-dialog" class="account-dialog" aria-labelledby="account-dialog-title"><form id="account-form" method="dialog" novalidate><div class="dialog-heading"><div><p class="section-kicker">ACCOUNT DETAILS</p><h2 id="account-dialog-title">Add account</h2></div><button class="icon-button" type="button" data-close-dialog aria-label="Close account dialog">Close</button></div>
      <input id="account-id" type="hidden"><label for="account-label">Account label</label><input id="account-label" name="label" required maxlength="128" autocomplete="off"><label for="account-platform">Platform</label><select id="account-platform" name="platform" required><option value="facebook">Facebook</option><option value="instagram">Instagram</option><option value="threads">Threads</option><option value="tiktok">TikTok</option></select><div class="dialog-actions"><button class="secondary-button" type="button" data-close-dialog>Cancel</button><button class="primary-button" type="submit">Save account</button></div><p class="dialog-message" id="account-form-message" role="alert"></p></form></dialog>
    <dialog id="totp-dialog" class="account-dialog" aria-labelledby="totp-dialog-title"><form id="totp-form" method="dialog" novalidate><div class="dialog-heading"><div><p class="section-kicker">LOCAL VERIFICATION</p><h2 id="totp-dialog-title">Set up TOTP</h2></div><button class="icon-button" type="button" data-close-dialog aria-label="Close TOTP setup">Close</button></div><p class="release-copy">Enter generated secret into your authenticator, then verify current six digit code.</p><label for="totp-secret">Setup secret</label><output id="totp-secret" class="totp-secret"></output><label for="totp-code">Verification code</label><input id="totp-code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required><div class="dialog-actions"><button class="secondary-button" type="button" data-close-dialog>Cancel</button><button class="primary-button" type="submit">Verify and save</button></div><p class="dialog-message" id="totp-form-message" role="alert"></p></form></dialog>`;
  document.getElementById('main-content').focus({ preventScroll: true });
  const client = createAccountClient();
  const capability = document.getElementById('account-capability');
  const list = document.getElementById('account-list');
  const feedback = document.getElementById('account-feedback');
  const addButton = document.getElementById('add-account');
  const accountDialog = document.getElementById('account-dialog');
  const totpDialog = document.getElementById('totp-dialog');
  let enabled = false;
  let rows = [];
  const capabilityResult = await client.accounts.getCapabilities();
  enabled = Boolean(capabilityResult.ok && capabilityResult.data.available);
  setFeedback(capability, enabled ? 'Secure local account storage available. Passwords are not stored by this feature.' : capabilityResult.data?.reason || capabilityResult.error?.message || 'Account storage unavailable. Browser mode does not store account data or secrets.', !enabled);
  addButton.disabled = !enabled;
  addButton.addEventListener('click', () => openAccountDialog());
  document.querySelectorAll('[data-close-dialog]').forEach((button) => button.addEventListener('click', () => button.closest('dialog').close()));
  accountDialog.addEventListener('click', (event) => { if (event.target === accountDialog) accountDialog.close(); });
  totpDialog.addEventListener('click', (event) => { if (event.target === totpDialog) totpDialog.close(); });
  document.getElementById('account-form').addEventListener('submit', saveAccount);
  document.getElementById('totp-form').addEventListener('submit', confirmTotp);
  if (!enabled) {
    list.innerHTML = '<p class="error-state" role="alert">No account data loaded. Open desktop app with available SQLite and OS-backed encryption to manage accounts.</p>';
    return;
  }

  function openAccountDialog(account = null) {
    const form = document.getElementById('account-form');
    form.reset();
    document.getElementById('account-id').value = account?.id || '';
    document.getElementById('account-label').value = account?.label || '';
    document.getElementById('account-platform').value = account?.platform || 'facebook';
    document.getElementById('account-dialog-title').textContent = account ? 'Edit account' : 'Add account';
    document.getElementById('account-form-message').textContent = '';
    accountDialog.showModal();
    document.getElementById('account-label').focus();
  }

  async function refreshAccounts() {
    list.innerHTML = '<p class="loading-state" role="status">Loading accounts…</p>';
    const result = await client.accounts.list();
    if (!result.ok) { list.innerHTML = `<p class="error-state" role="alert">${escapeHtml(result.error.message)}</p>`; return; }
    rows = result.data;
    if (rows.length === 0) { list.innerHTML = '<div class="empty-state"><h3>No accounts yet</h3><p>Add a platform label to create first local record.</p><button class="secondary-button" type="button" id="empty-add">Add account</button></div>'; document.getElementById('empty-add').addEventListener('click', () => openAccountDialog()); return; }
    list.innerHTML = `<div class="account-table-wrap"><table class="account-table"><thead><tr><th scope="col">Platform</th><th scope="col">Account label</th><th scope="col">State</th><th scope="col">Actions</th></tr></thead><tbody>${rows.map((account) => `<tr><td>${escapeHtml(account.platform)}</td><td>${escapeHtml(account.label)}</td><td>${escapeHtml(account.status)}</td><td><div class="account-actions"><button class="text-button" type="button" data-edit="${escapeHtml(account.id)}">Edit</button><button class="text-button" type="button" data-totp="${escapeHtml(account.id)}">Set up TOTP</button><button class="text-button destructive-button" type="button" data-delete="${escapeHtml(account.id)}">Delete</button></div></td></tr>`).join('')}</tbody></table></div>`;
    list.querySelectorAll('[data-edit]').forEach((button) => button.addEventListener('click', () => openAccountDialog(rows.find((row) => row.id === button.dataset.edit))));
    list.querySelectorAll('[data-totp]').forEach((button) => button.addEventListener('click', () => setupTotp(button.dataset.totp)));
    list.querySelectorAll('[data-delete]').forEach((button) => button.addEventListener('click', () => removeAccount(button.dataset.delete)));
  }

  async function saveAccount(event) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const id = document.getElementById('account-id').value;
    const payload = { label: document.getElementById('account-label').value, platform: document.getElementById('account-platform').value };
    const result = id ? await client.accounts.update({ ...payload, id }) : await client.accounts.create(payload);
    if (!result.ok) { document.getElementById('account-form-message').textContent = result.error.message; return; }
    accountDialog.close(); setFeedback(feedback, id ? 'Account updated.' : 'Account added.'); await refreshAccounts();
  }

  async function removeAccount(id) {
    const account = rows.find((row) => row.id === id);
    if (!account || !window.confirm(`Delete account record “${account.label}”? Encrypted TOTP setup will also be removed.`)) return;
    const result = await client.accounts.delete({ id });
    if (!result.ok) { setFeedback(feedback, result.error.message, true); return; }
    setFeedback(feedback, 'Account deleted.'); await refreshAccounts();
  }

  async function setupTotp(id) {
    const result = await client.accounts.beginTotpSetup({ id });
    if (!result.ok) { setFeedback(feedback, result.error.message, true); return; }
    document.getElementById('totp-secret').textContent = result.data.secret;
    document.getElementById('totp-code').value = '';
    document.getElementById('totp-form-message').textContent = '';
    document.getElementById('totp-form').dataset.accountId = id;
    totpDialog.showModal(); document.getElementById('totp-code').focus();
  }

  async function confirmTotp(event) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const result = await client.accounts.confirmTotpSetup({ id: form.dataset.accountId, code: document.getElementById('totp-code').value });
    if (!result.ok) { document.getElementById('totp-form-message').textContent = result.error.message; return; }
    totpDialog.close(); setFeedback(feedback, 'TOTP verified and stored with OS-backed encryption.');
  }

  await refreshAccounts();
}

async function renderProxies() {
  content.innerHTML = `
    <section class="intro" aria-labelledby="page-title"><p class="eyebrow">MANAJEMEN PROXY</p><h1 id="page-title">Proxy untuk akun Anda.</h1><p class="intro-copy">Atur koneksi proxy per akun, lalu uji negosiasi protokol ke target loopback lokal. Pemeriksaan tidak menghubungi situs pihak ketiga.</p></section>
    <section class="release-panel account-panel proxy-panel" aria-labelledby="proxies-title"><div class="release-heading"><div><p class="section-kicker">KONEKSI AKUN</p><h2 id="proxies-title">Daftar proxy</h2></div><button class="primary-button" id="add-proxy" type="button">Tambah proxy</button></div>
      <p id="proxy-capability" class="account-note" role="status">Memeriksa penyimpanan proxy…</p><p id="proxy-feedback" class="account-feedback" role="status" aria-live="polite"></p>
      <div class="proxy-filters"><label for="proxy-search">Cari proxy</label><input id="proxy-search" type="search" placeholder="Nama atau host"><label for="proxy-protocol">Protokol</label><select id="proxy-protocol"><option value="all">Semua protokol</option><option value="http">HTTP</option><option value="https">HTTPS</option><option value="socks5">SOCKS5</option></select><label for="proxy-status">Status</label><select id="proxy-status"><option value="all">Semua status</option><option value="healthy">Sehat</option><option value="unhealthy">Tidak sehat</option><option value="unknown">Belum diperiksa</option></select></div>
      <div id="proxy-list" class="account-list"><p class="loading-state" role="status">Memuat data proxy…</p></div></section>
    <dialog id="proxy-dialog" class="account-dialog" aria-labelledby="proxy-dialog-title"><form id="proxy-form" method="dialog" novalidate><div class="dialog-heading"><div><p class="section-kicker">KONFIGURASI KONEKSI</p><h2 id="proxy-dialog-title">Tambah proxy</h2></div><button class="icon-button" type="button" data-proxy-close aria-label="Tutup formulir proxy">Tutup</button></div>
      <input id="proxy-id" type="hidden"><label for="proxy-label">Nama proxy</label><input id="proxy-label" required maxlength="128" autocomplete="off"><label for="proxy-protocol-input">Protokol</label><select id="proxy-protocol-input"><option value="http">HTTP</option><option value="https">HTTPS</option><option value="socks5">SOCKS5</option></select><label for="proxy-host">Host</label><input id="proxy-host" required maxlength="253" autocomplete="url"><label for="proxy-port">Port</label><input id="proxy-port" type="number" required min="1" max="65535" step="1"><p class="proxy-secret-note">Kredensial opsional disimpan terenkripsi. Formulir tidak mengisi ulang atau menampilkan kredensial tersimpan.</p><label for="proxy-username">Nama pengguna</label><input id="proxy-username" autocomplete="username"><label for="proxy-password">Kata sandi</label><input id="proxy-password" type="password" autocomplete="new-password"><label class="proxy-check"><input id="proxy-clear-credentials" type="checkbox"> Hapus kredensial tersimpan saat menyimpan</label><p id="proxy-form-message" class="dialog-message" role="alert"></p><div class="dialog-actions"><button class="secondary-button" type="button" data-proxy-close>Batal</button><button class="primary-button" type="submit">Simpan proxy</button></div></form></dialog>
    <dialog id="proxy-detail-dialog" class="account-dialog" aria-labelledby="proxy-detail-title"><div class="dialog-heading"><div><p class="section-kicker">RINCIAN DAN PEMERIKSAAN</p><h2 id="proxy-detail-title">Rincian proxy</h2></div><button class="icon-button" type="button" data-detail-close aria-label="Tutup rincian proxy">Tutup</button></div><p class="proxy-test-note">Uji mengukur negosiasi proxy dan koneksi ke layanan loopback lokal. Tidak membuktikan akses internet atau akses platform.</p><label for="proxy-test-timeout">Batas waktu pemeriksaan (ms)</label><input id="proxy-test-timeout" type="number" min="100" max="30000" step="100" value="5000"><div id="proxy-detail-content"></div><div class="dialog-actions"><button class="secondary-button" type="button" data-detail-close>Tutup</button></div></dialog>
    <dialog id="proxy-delete-dialog" class="account-dialog" aria-labelledby="proxy-delete-title"><form id="proxy-delete-form" method="dialog"><div class="dialog-heading"><div><p class="section-kicker">HAPUS PROXY</p><h2 id="proxy-delete-title">Konfirmasi penghapusan</h2></div><button class="icon-button" type="button" data-delete-close aria-label="Tutup konfirmasi penghapusan">Tutup</button></div><p id="proxy-delete-copy" class="release-copy"></p><div class="dialog-actions"><button class="secondary-button" type="button" data-delete-close>Batal</button><button class="primary-button destructive-button" type="submit">Hapus proxy</button></div></form></dialog>`;

  const client = createProxyClient();
  const capability = document.getElementById('proxy-capability');
  const list = document.getElementById('proxy-list');
  const feedback = document.getElementById('proxy-feedback');
  const addButton = document.getElementById('add-proxy');
  const proxyDialog = document.getElementById('proxy-dialog');
  const detailDialog = document.getElementById('proxy-detail-dialog');
  const deleteDialog = document.getElementById('proxy-delete-dialog');
  let enabled = false;
  let proxies = [];
  let accounts = [];
  let assignments = [];
  let histories = {};
  const capabilityResult = await client.proxies.getCapabilities();
  enabled = Boolean(capabilityResult.ok && capabilityResult.data.available);
  const browserMode = client.runtime === 'web';
  setFeedback(capability, enabled ? 'Penyimpanan desktop tersedia. Kredensial disimpan terenkripsi oleh OS.' : browserMode ? 'Mode browser hanya menampilkan status kapabilitas. Server lokal tidak menyediakan pengelolaan, penugasan, atau pemeriksaan proxy.' : capabilityResult.data?.reason || capabilityResult.error?.message || 'Penyimpanan proxy desktop tidak tersedia.', !enabled);
  addButton.disabled = !enabled;
  ['proxy-search', 'proxy-protocol', 'proxy-status'].forEach((id) => { document.getElementById(id).disabled = !enabled; });
  addButton.addEventListener('click', () => openProxyDialog());
  document.querySelectorAll('[data-proxy-close]').forEach((button) => button.addEventListener('click', () => proxyDialog.close()));
  document.querySelectorAll('[data-detail-close]').forEach((button) => button.addEventListener('click', () => detailDialog.close()));
  document.querySelectorAll('[data-delete-close]').forEach((button) => button.addEventListener('click', () => deleteDialog.close()));
  deleteDialog.addEventListener('click', (event) => { if (event.target === deleteDialog) deleteDialog.close(); });
  document.getElementById('proxy-delete-form').addEventListener('submit', confirmRemoveProxy);
  proxyDialog.addEventListener('click', (event) => { if (event.target === proxyDialog) proxyDialog.close(); });
  detailDialog.addEventListener('click', (event) => { if (event.target === detailDialog) detailDialog.close(); });
  document.getElementById('proxy-form').addEventListener('submit', saveProxy);
  ['proxy-search', 'proxy-protocol', 'proxy-status'].forEach((id) => document.getElementById(id).addEventListener('input', renderList));
  document.getElementById('proxy-protocol').addEventListener('change', renderList);
  if (!enabled) {
    list.innerHTML = '<p class="error-state" role="alert">Data proxy tidak dimuat. Buka aplikasi desktop dengan SQLite dan enkripsi OS yang tersedia untuk mengelola proxy.</p>';
    return;
  }
  await refreshData();

  function openProxyDialog(proxy = null) {
    const form = document.getElementById('proxy-form'); form.reset();
    document.getElementById('proxy-id').value = proxy?.id || '';
    document.getElementById('proxy-label').value = proxy?.label || '';
    document.getElementById('proxy-protocol-input').value = proxy?.protocol || 'http';
    document.getElementById('proxy-host').value = proxy?.host || '';
    document.getElementById('proxy-port').value = proxy?.port || '';
    document.getElementById('proxy-dialog-title').textContent = proxy ? 'Ubah proxy' : 'Tambah proxy';
    document.getElementById('proxy-clear-credentials').hidden = !proxy;
    document.getElementById('proxy-form-message').textContent = '';
    proxyDialog.showModal(); document.getElementById('proxy-label').focus();
  }

  async function refreshData() {
    list.innerHTML = '<p class="loading-state" role="status">Memuat data proxy dan akun…</p>';
    const results = await Promise.all([client.proxies.list(), client.proxies.listAssignments(), client.accounts.list()]);
    const failed = results.find((result) => !result.ok);
    if (failed) { list.innerHTML = `<p class="error-state" role="alert">${escapeHtml(failed.error.message)}</p>`; return; }
    [proxies, assignments, accounts] = results.map((result) => result.data);
    renderList();
  }

  function renderList() {
    const query = document.getElementById('proxy-search').value.trim().toLocaleLowerCase();
    const protocol = document.getElementById('proxy-protocol').value;
    const status = document.getElementById('proxy-status').value;
    const rows = proxies.filter((proxy) => (!query || `${proxy.label} ${proxy.host}`.toLocaleLowerCase().includes(query)) && (protocol === 'all' || proxy.protocol === protocol) && (status === 'all' || (proxy.status || 'unknown') === status));
    if (!proxies.length) { list.innerHTML = '<div class="empty-state"><h3>Belum ada proxy</h3><p>Tambahkan endpoint yang ingin dipakai akun.</p><button class="secondary-button" type="button" id="empty-add-proxy">Tambah proxy</button></div>'; document.getElementById('empty-add-proxy').addEventListener('click', () => openProxyDialog()); return; }
    if (!rows.length) { list.innerHTML = '<div class="empty-state"><h3>Tidak ada hasil</h3><p>Ubah kata pencarian atau filter protokol dan status.</p></div>'; return; }
    list.innerHTML = `<div class="proxy-table-wrap"><table class="account-table proxy-table"><thead><tr><th scope="col">Proxy</th><th scope="col">Endpoint</th><th scope="col">Status</th><th scope="col">Akun</th><th scope="col">Aksi</th></tr></thead><tbody>${rows.map((proxy) => { const users = assignments.filter((item) => item.proxy_id === proxy.id && item.status === 'active'); return `<tr><td>${escapeHtml(proxy.label)}<small>${escapeHtml(proxy.protocol.toUpperCase())}</small></td><td>${escapeHtml(proxy.host)}:${proxy.port}</td><td><span class="proxy-status status-${escapeHtml(proxy.status || 'unknown')}">${statusLabel(proxy.status)}</span></td><td>${users.length ? users.map((item) => escapeHtml(accountLabel(item.account_id))).join(', ') : 'Belum ditetapkan'}</td><td><div class="account-actions"><button class="text-button" type="button" data-detail="${escapeHtml(proxy.id)}">Rincian</button><button class="text-button" type="button" data-edit-proxy="${escapeHtml(proxy.id)}">Ubah</button><button class="text-button" type="button" data-check="${escapeHtml(proxy.id)}">Periksa</button><button class="text-button destructive-button" type="button" data-delete-proxy="${escapeHtml(proxy.id)}">Hapus</button></div></td></tr>`; }).join('')}</tbody></table></div>`;
    list.querySelectorAll('[data-detail]').forEach((button) => button.addEventListener('click', () => openDetails(button.dataset.detail)));
    list.querySelectorAll('[data-edit-proxy]').forEach((button) => button.addEventListener('click', () => openProxyDialog(proxies.find((proxy) => proxy.id === button.dataset.editProxy))));
    list.querySelectorAll('[data-check]').forEach((button) => button.addEventListener('click', () => testProxy(button.dataset.check)));
    list.querySelectorAll('[data-delete-proxy]').forEach((button) => button.addEventListener('click', () => removeProxy(button.dataset.deleteProxy)));
  }

  function accountLabel(id) { const account = accounts.find((item) => item.id === id); return account ? `${account.platform}: ${account.label}` : 'Akun tidak ditemukan'; }
  function statusLabel(status) { return ({ healthy: 'Sehat', unhealthy: 'Tidak sehat', unknown: 'Belum diperiksa' })[status] || 'Belum diperiksa'; }

  async function saveProxy(event) {
    event.preventDefault(); const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const id = document.getElementById('proxy-id').value;
    const username = document.getElementById('proxy-username').value;
    const password = document.getElementById('proxy-password').value;
    if (Boolean(username) !== Boolean(password)) { document.getElementById('proxy-form-message').textContent = 'Isi nama pengguna dan kata sandi bersama-sama.'; return; }
    const payload = { label: document.getElementById('proxy-label').value, protocol: document.getElementById('proxy-protocol-input').value, host: document.getElementById('proxy-host').value, port: Number(document.getElementById('proxy-port').value) };
    if (username) { payload.username = username; payload.password = password; }
    if (id) { payload.id = id; if (!username && document.getElementById('proxy-clear-credentials').checked) payload.clearCredentials = true; }
    const result = id ? await client.proxies.update(payload) : await client.proxies.create(payload);
    if (!result.ok) { document.getElementById('proxy-form-message').textContent = result.error.message; return; }
    proxyDialog.close(); setFeedback(feedback, id ? 'Proxy diperbarui.' : 'Proxy ditambahkan.'); await refreshData();
  }

  async function removeProxy(id) {
    const proxy = proxies.find((item) => item.id === id);
    if (!proxy) return;
    document.getElementById('proxy-delete-copy').textContent = `Hapus proxy “${proxy.label}”? Penugasan terkait juga akan terlepas.`;
    document.getElementById('proxy-delete-form').dataset.proxyId = id;
    deleteDialog.showModal();
  }

  async function confirmRemoveProxy(event) {
    event.preventDefault();
    const id = event.currentTarget.dataset.proxyId;
    const result = await client.proxies.delete({ id });
    if (!result.ok) { setFeedback(feedback, result.error.message, true); return; }
    deleteDialog.close();
    setFeedback(feedback, 'Proxy dihapus.'); await refreshData();
  }

  async function testProxy(id) {
    const timeoutMs = Number(document.getElementById('proxy-test-timeout').value);
    if (!Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 30000) {
      setFeedback(feedback, 'Batas waktu harus berupa bilangan bulat 100 sampai 30000 ms.', true);
      return;
    }
    setFeedback(feedback, 'Menguji protokol proxy ke target loopback…');
    const result = await client.proxies.test({ proxyId: id, timeoutMs });
    if (!result.ok) { setFeedback(feedback, result.error.message, true); return; }
    histories[id] = result.data;
    setFeedback(feedback, `${statusLabel(result.data.status)}. Negosiasi protokol, ${result.data.latencyMs} ms, diperiksa ${new Date(result.data.checkedAt).toLocaleString('id-ID')}.`);
    await refreshData();
  }

  async function openDetails(id) {
    const proxy = proxies.find((item) => item.id === id); if (!proxy) return;
    const detail = document.getElementById('proxy-detail-content');
    detail.innerHTML = '<p class="loading-state" role="status">Memuat rincian…</p>';
    detailDialog.showModal();
    const historyResult = await client.proxies.history({ proxyId: id, limit: 50 });
    histories[id] = historyResult.ok ? historyResult.data : [];
    const users = assignments.filter((item) => item.proxy_id === id && item.status === 'active');
    detail.innerHTML = `<dl class="proxy-detail-grid"><dt>Host</dt><dd>${escapeHtml(proxy.host)}:${proxy.port}</dd><dt>Protokol</dt><dd>${escapeHtml(proxy.protocol.toUpperCase())}</dd><dt>Status</dt><dd>${statusLabel(proxy.status)}</dd><dt>Pemeriksaan terakhir</dt><dd>${escapeHtml(histories[id]?.[0] ? new Date(histories[id][0].checked_at).toLocaleString('id-ID') : 'Belum diperiksa')}</dd><dt>Latensi terakhir</dt><dd>${histories[id]?.[0]?.latency_ms === null || histories[id]?.[0]?.latency_ms === undefined ? 'Belum tersedia' : `${histories[id][0].latency_ms} ms`}</dd></dl><h3>Akun pengguna</h3>${users.length ? `<ul class="proxy-user-list">${users.map((item) => `<li>${escapeHtml(accountLabel(item.account_id))}</li>`).join('')}</ul>` : '<p>Belum ada akun yang ditetapkan.</p>'}<div class="assignment-editor"><h3>Penugasan manual</h3>${accounts.length ? `<label for="assignment-account">Akun</label><select id="assignment-account"><option value="" selected disabled>Pilih akun</option>${accounts.map((account) => `<option value="${escapeHtml(account.id)}">${escapeHtml(account.platform)}: ${escapeHtml(account.label)}</option>`).join('')}</select><label for="assignment-policy">Kebijakan</label><select id="assignment-policy"><option value="dedicated">Khusus</option><option value="sticky">Sticky</option></select>` : '<p>Belum ada akun. Tambahkan akun sebelum membuat penugasan.</p>'}<div class="dialog-actions"><button class="secondary-button" id="assign-account" type="button" ${accounts.length ? '' : 'disabled'}>Tetapkan atau ganti</button><button class="secondary-button" id="unassign-account" type="button" ${accounts.length ? '' : 'disabled'}>Lepaskan proxy</button></div></div><h3>Riwayat pemeriksaan</h3>${historyResult.ok ? (histories[id].length ? `<ul class="proxy-history">${histories[id].map((item) => `<li><span>${statusLabel(item.status)}${item.latency_ms === null ? '' : ` · ${item.latency_ms} ms`}</span><time>${escapeHtml(new Date(item.checked_at).toLocaleString('id-ID'))}</time></li>`).join('')}</ul>` : '<p>Belum ada hasil pemeriksaan.</p>') : `<p class="error-state" role="alert">${escapeHtml(historyResult.error.message)}</p>`}<p id="assignment-feedback" class="account-feedback" role="status" aria-live="polite"></p>`;
    const accountSelect = document.getElementById('assignment-account');
    const policySelect = document.getElementById('assignment-policy');
    function syncAssignmentPolicy() {
      const currentAssignment = assignments.find((item) => item.account_id === accountSelect.value);
      if (currentAssignment) policySelect.value = currentAssignment.policy;
    }
    accountSelect?.addEventListener('change', syncAssignmentPolicy);
    if (accountSelect && assignments.some((item) => item.account_id === accountSelect.value)) syncAssignmentPolicy();
    document.getElementById('assign-account')?.addEventListener('click', async () => {
      if (!accountSelect.value) { setFeedback(document.getElementById('assignment-feedback'), 'Pilih akun terlebih dahulu.', true); return; }
      const result = await client.proxies.assign({ accountId: accountSelect.value, proxyId: id, policy: document.getElementById('assignment-policy').value });
      if (!result.ok) { setFeedback(document.getElementById('assignment-feedback'), result.error.message, true); return; }
      setFeedback(document.getElementById('assignment-feedback'), 'Penugasan proxy diperbarui.'); await refreshData(); await openDetails(id);
    });
    document.getElementById('unassign-account')?.addEventListener('click', async () => {
      if (!accountSelect.value) { setFeedback(document.getElementById('assignment-feedback'), 'Pilih akun terlebih dahulu.', true); return; }
      const accountId = accountSelect.value; const assigned = assignments.some((item) => item.account_id === accountId && item.proxy_id === id);
      if (!assigned) { setFeedback(document.getElementById('assignment-feedback'), 'Akun ini tidak menggunakan proxy tersebut.', true); return; }
      const result = await client.proxies.unassign({ accountId, policy: document.getElementById('assignment-policy').value });
      if (!result.ok) { setFeedback(document.getElementById('assignment-feedback'), result.error.message, true); return; }
      setFeedback(document.getElementById('assignment-feedback'), 'Proxy dilepaskan dari akun.'); await refreshData(); await openDetails(id);
    });
  }
}

async function renderContentManager() {
  content.innerHTML = `
    <section class="intro" aria-labelledby="page-title"><p class="eyebrow">CONTENT WORKSPACE</p><h1 id="page-title">Listings and drafts</h1><p class="intro-copy">Maintain listing details, match platform templates, inspect resolved text, then save draft variants for review.</p></section>
    <section class="release-panel content-panel" aria-labelledby="listings-title"><div class="release-heading"><div><p class="section-kicker">LISTING REGISTER</p><h2 id="listings-title">Listings</h2></div><div class="account-actions"><a class="secondary-button media-link-button" href="#media-library">Open media library</a><button class="primary-button" id="add-listing" type="button">Add listing</button></div></div>
      <p id="content-capability" class="account-note" role="status">Checking local content storage…</p><p id="content-feedback" class="account-feedback" role="status" aria-live="polite"></p>
      <form id="listing-filters" class="content-filters"><label for="listing-search">Search</label><input id="listing-search" type="search" placeholder="Title, description, location"><label for="listing-category-filter">Category</label><select id="listing-category-filter"><option value="">All categories</option></select><button class="secondary-button" type="submit">Apply filters</button></form>
      <div id="listing-list" class="account-list"><p class="loading-state" role="status">Loading listings…</p></div></section>
    <section class="release-panel content-panel" aria-labelledby="templates-title"><div class="release-heading"><div><p class="section-kicker">REUSABLE COPY</p><h2 id="templates-title">Templates</h2></div><button class="secondary-button" id="add-template" type="button">Add template</button></div><div id="template-list" class="account-list"><p class="loading-state" role="status">Loading templates…</p></div></section>
    <section class="release-panel content-panel" aria-labelledby="drafts-title"><div class="release-heading"><div><p class="section-kicker">PREPARED VARIANTS</p><h2 id="drafts-title">Drafts</h2></div></div><div id="draft-list" class="account-list"><p class="loading-state" role="status">Loading drafts…</p></div></section>
    <dialog id="listing-dialog" class="account-dialog content-dialog" aria-labelledby="listing-dialog-title"><form id="listing-form" novalidate><div class="dialog-heading"><div><p class="section-kicker">LISTING DETAILS</p><h2 id="listing-dialog-title">Add listing</h2></div><button class="icon-button" type="button" data-content-close aria-label="Close listing form">Close</button></div><input id="listing-id" type="hidden"><div class="content-form-grid"><div><label for="listing-title">Title</label><input id="listing-title" required maxlength="500"></div><div><label for="listing-category">Category</label><input id="listing-category" maxlength="128"></div><div><label for="listing-price">Price</label><input id="listing-price" maxlength="64"></div><div><label for="listing-location">Location</label><input id="listing-location" maxlength="256"></div><div class="wide-field"><label for="listing-description">Description</label><textarea id="listing-description" rows="5" maxlength="10000"></textarea></div><div class="wide-field"><label for="listing-media">Media asset IDs (one per line)</label><textarea id="listing-media" rows="2" placeholder="Use Select media from library"></textarea><button class="secondary-button" id="select-listing-media" type="button">Select media from library</button><small>Selected local assets remain protected from deletion while listing references them.</small></div></div><p id="listing-form-message" class="dialog-message" role="alert"></p><div class="dialog-actions"><button class="secondary-button" type="button" data-content-close>Cancel</button><button class="primary-button" type="submit">Save listing</button></div></form></dialog>
    <dialog id="template-dialog" class="account-dialog content-dialog" aria-labelledby="template-dialog-title"><form id="template-form" novalidate><div class="dialog-heading"><div><p class="section-kicker">TEMPLATE DETAILS</p><h2 id="template-dialog-title">Add template</h2></div><button class="icon-button" type="button" data-content-close aria-label="Close template form">Close</button></div><input id="template-id" type="hidden"><label for="template-name">Template name</label><input id="template-name" required maxlength="128"><label for="template-platform">Platform</label><select id="template-platform"><option value="facebook">Facebook</option><option value="instagram">Instagram</option><option value="threads">Threads</option><option value="tiktok">TikTok</option></select><label for="template-category">Category</label><input id="template-category" maxlength="128"><label for="template-body">Template text</label><textarea id="template-body" rows="8" required maxlength="10000"></textarea><p class="proxy-secret-note">Variables: {kategori}, {judul}, {harga}, {lokasi}, {telepon}, {nomor_telepon}, {nomor_wa}, {nama_agent}, {nama_agency}. Unknown or missing values remain visible in preview.</p><p id="template-form-message" class="dialog-message" role="alert"></p><div class="dialog-actions"><button class="secondary-button" type="button" data-content-close>Cancel</button><button class="primary-button" type="submit">Save template</button></div></form></dialog>
    <dialog id="preview-dialog" class="account-dialog content-dialog" aria-labelledby="preview-title"><form id="preview-form"><div class="dialog-heading"><div><p class="section-kicker">PLATFORM PREVIEW</p><h2 id="preview-title">Prepare content</h2></div><button class="icon-button" type="button" data-content-close aria-label="Close preview">Close</button></div><input id="preview-listing-id" type="hidden"><label for="preview-platform">Platform</label><select id="preview-platform"><option value="facebook">Facebook</option><option value="instagram">Instagram</option><option value="threads">Threads</option><option value="tiktok">TikTok</option></select><label for="preview-template">Category template</label><select id="preview-template"></select><label for="preview-currency">Price currency</label><select id="preview-currency"><option value="IDR">IDR</option><option value="USD">USD</option><option value="SGD">SGD</option></select><div id="platform-preview" class="platform-preview" aria-live="polite"></div><p id="preview-form-message" class="dialog-message" role="alert"></p><div class="dialog-actions"><button class="secondary-button" type="button" data-content-close>Close</button><button class="primary-button" type="submit">Save draft</button></div></form></dialog>`;
  document.getElementById('main-content').focus({ preventScroll: true });
  const client = createAppClient(createRuntimeAdapter(window));
  const capability = await client.content.getCapabilities();
  const enabled = Boolean(capability.ok && capability.data.available);
  const note = document.getElementById('content-capability');
  setFeedback(note, enabled ? 'Local listing, template and draft storage available.' : capability.data?.reason || capability.error?.message || 'Content storage unavailable.', !enabled);
  const listingList = document.getElementById('listing-list');
  const templateList = document.getElementById('template-list');
  const draftList = document.getElementById('draft-list');
  const feedback = document.getElementById('content-feedback');
  const listingDialog = document.getElementById('listing-dialog');
  const templateDialog = document.getElementById('template-dialog');
  const previewDialog = document.getElementById('preview-dialog');
  let listings = [];
  let templates = [];
  let drafts = [];
  document.querySelectorAll('[data-content-close]').forEach((button) => button.addEventListener('click', () => button.closest('dialog').close()));
  document.getElementById('add-listing').disabled = !enabled;
  document.getElementById('add-template').disabled = !enabled;
  if (!enabled) {
    const message = escapeHtml(capability.data?.reason || capability.error?.message || 'Open desktop runtime with secure local storage.');
    listingList.innerHTML = `<p class="error-state" role="alert">${message}</p>`;
    templateList.innerHTML = `<p class="error-state" role="alert">${message}</p>`;
    draftList.innerHTML = `<p class="error-state" role="alert">${message}</p>`;
    return;
  }
  const draftMedia = document.createElement('textarea');
  draftMedia.id = 'draft-media';
  draftMedia.rows = 2;
  const draftMediaLabel = document.createElement('label');
  draftMediaLabel.htmlFor = draftMedia.id;
  draftMediaLabel.textContent = 'Draft media references (one per line)';
  const draftMediaButton = document.createElement('button');
  draftMediaButton.type = 'button';
  draftMediaButton.className = 'secondary-button';
  draftMediaButton.textContent = 'Select media for this draft';
  previewDialog.querySelector('#platform-preview').before(draftMediaLabel, draftMedia, draftMediaButton);
  bindMediaPicker(previewDialog, draftMedia, draftMediaButton, '#preview-form-message');
  document.getElementById('add-listing').addEventListener('click', () => openListing());
  const mediaField = listingDialog.querySelector('#listing-media');
  bindMediaPicker(listingDialog, mediaField, listingDialog.querySelector('#select-listing-media'), '#listing-form-message');
  function bindMediaPicker(dialog, field, button, messageSelector) {
    const picker = document.createElement('select');
    picker.multiple = true;
    picker.hidden = true;
    picker.setAttribute('aria-label', button.textContent);
    button.after(picker);
    button.addEventListener('click', async () => {
      const message = dialog.querySelector(messageSelector);
      message.textContent = 'Loading library assets…';
      const result = await client.media.list({});
      if (!dialog.open) return;
      if (!result.ok || !result.data.length) {
        message.textContent = result.ok ? 'Add files in Media library first.' : result.error.message;
        return;
      }
      message.textContent = '';
      const current = new Set(readMediaRefs(field));
      picker.replaceChildren(...result.data.map((asset) => new Option(asset.original_name, `media:${asset.id}`, false, current.has(`media:${asset.id}`))));
      picker.hidden = false;
      picker.focus();
    });
    picker.addEventListener('change', () => {
      const known = new Set([...picker.options].map((option) => option.value));
      const retained = readMediaRefs(field).filter((value) => !known.has(value));
      field.value = [...retained, ...[...picker.selectedOptions].map((option) => option.value)].join('\n');
    });
    dialog.addEventListener('close', () => { picker.hidden = true; });
  }
  function readMediaRefs(field) {
    return field.value.split(/[;\n]/).map((value) => value.trim()).filter(Boolean);
  }
  document.getElementById('add-template').addEventListener('click', () => openTemplate());
  document.getElementById('listing-filters').addEventListener('submit', (event) => { event.preventDefault(); void refreshListings(); });
  document.getElementById('listing-form').addEventListener('submit', saveListing);
  document.getElementById('template-form').addEventListener('submit', saveTemplate);
  document.getElementById('preview-form').addEventListener('submit', saveDraft);
  for (const dialog of [listingDialog, templateDialog, previewDialog]) dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  document.getElementById('preview-platform').addEventListener('change', refreshPreviewTemplates);
  document.getElementById('preview-template').addEventListener('change', updatePreview);
  document.getElementById('preview-currency').addEventListener('change', updatePreview);
  async function refreshListings() {
    listingList.innerHTML = '<p class="loading-state" role="status">Loading listings…</p>';
    const result = await client.content.listListings({ query: document.getElementById('listing-search').value, category: document.getElementById('listing-category-filter').value });
    if (!result.ok) { listingList.innerHTML = `<p class="error-state" role="alert">${escapeHtml(result.error.message)}</p>`; return; }
    listings = result.data;
    const categories = [...new Set(listings.map((row) => row.category).filter(Boolean))].sort();
    const filter = document.getElementById('listing-category-filter');
    const selected = filter.value;
    filter.innerHTML = '<option value="">All categories</option>' + categories.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join('');
    if (categories.includes(selected)) filter.value = selected;
    if (!listings.length) { listingList.innerHTML = '<div class="empty-state"><h3>No listings match</h3><p>Add listing details or clear filters to see saved records.</p><button class="secondary-button" id="empty-listing-add" type="button">Add listing</button></div>'; document.getElementById('empty-listing-add').addEventListener('click', () => openListing()); return; }
    listingList.innerHTML = `<div class="account-table-wrap content-table-wrap"><table class="account-table content-table"><thead><tr><th><input id="select-visible" type="checkbox" aria-label="Select visible listings"></th><th scope="col">Title</th><th scope="col">Category</th><th scope="col">Price</th><th scope="col">Location</th><th scope="col">Actions</th></tr></thead><tbody>${listings.map((row) => `<tr><td><input type="checkbox" data-select-listing="${escapeHtml(row.id)}" aria-label="Select ${escapeHtml(row.title)}"></td><td><strong>${escapeHtml(row.title)}</strong><small>${escapeHtml(row.description.slice(0, 100))}</small></td><td>${escapeHtml(row.category)}</td><td>${escapeHtml(row.price)}</td><td>${escapeHtml(row.location)}</td><td><div class="account-actions"><button class="text-button" type="button" data-edit-listing="${escapeHtml(row.id)}">Edit</button><button class="text-button" type="button" data-preview-listing="${escapeHtml(row.id)}">Prepare</button><button class="text-button destructive-button" type="button" data-delete-listing="${escapeHtml(row.id)}">Delete</button></div></td></tr>`).join('')}</tbody></table></div><form id="bulk-listing-form" class="bulk-edit"><strong>Bulk edit selected</strong><label for="bulk-category">Set category</label><input id="bulk-category" maxlength="128"><label for="bulk-location">Set location</label><input id="bulk-location" maxlength="256"><button class="secondary-button" type="submit">Apply changes</button></form>`;
    document.getElementById('select-visible').addEventListener('change', (event) => listingList.querySelectorAll('[data-select-listing]').forEach((box) => { box.checked = event.target.checked; }));
    listingList.querySelectorAll('[data-edit-listing]').forEach((button) => button.addEventListener('click', () => openListing(listings.find((row) => row.id === button.dataset.editListing))));
    listingList.querySelectorAll('[data-preview-listing]').forEach((button) => button.addEventListener('click', () => openPreview(button.dataset.previewListing)));
    listingList.querySelectorAll('[data-delete-listing]').forEach((button) => button.addEventListener('click', () => removeListing(button.dataset.deleteListing)));
    document.getElementById('bulk-listing-form').addEventListener('submit', bulkEditListings);
  }
  function openListing(row = null) {
    const form = document.getElementById('listing-form'); form.reset();
    document.getElementById('listing-id').value = row?.id || '';
    document.getElementById('listing-dialog-title').textContent = row ? 'Edit listing' : 'Add listing';
    for (const [field, value] of [['title', row?.title], ['category', row?.category], ['price', row?.price], ['location', row?.location], ['description', row?.description], ['media', row?.mediaRefs?.join('\n')]]) document.getElementById(`listing-${field}`).value = value || '';
    document.getElementById('listing-form-message').textContent = ''; listingDialog.showModal(); document.getElementById('listing-title').focus();
  }
  async function saveListing(event) {
    event.preventDefault(); const id = document.getElementById('listing-id').value;
    const input = { title: document.getElementById('listing-title').value, category: document.getElementById('listing-category').value, price: document.getElementById('listing-price').value, location: document.getElementById('listing-location').value, description: document.getElementById('listing-description').value, mediaRefs: mediaField.value.split(/[;\n]/).map((value) => value.trim()).filter(Boolean) };
    if (!event.currentTarget.reportValidity()) return;
    const duplicate = await client.content.findDuplicateListing({ title: input.title, category: input.category });
    if (!id && duplicate.ok && duplicate.data && !window.confirm(`Similar listing exists: “${duplicate.data.title}”. Save another listing?`)) return;
    const result = id ? await client.content.updateListing({ ...input, id }) : await client.content.createListing(input);
    if (!result.ok) { document.getElementById('listing-form-message').textContent = result.error.message; return; }
    listingDialog.close(); setFeedback(feedback, id ? 'Listing updated.' : 'Listing saved.'); await refreshListings();
  }
  async function removeListing(id) {
    const row = listings.find((item) => item.id === id);
    if (!row || !window.confirm(`Delete listing “${row.title}” and its saved drafts?`)) return;
    const result = await client.content.deleteListing({ id });
    if (!result.ok) { setFeedback(feedback, result.error.message, true); return; }
    setFeedback(feedback, 'Listing and linked drafts deleted.'); await refreshListings(); await refreshDrafts();
  }
  async function bulkEditListings(event) {
    event.preventDefault(); const ids = [...listingList.querySelectorAll('[data-select-listing]:checked')].map((input) => input.dataset.selectListing);
    const changes = {}; const category = document.getElementById('bulk-category').value; const location = document.getElementById('bulk-location').value;
    if (category) changes.category = category; if (location) changes.location = location;
    if (!ids.length || !Object.keys(changes).length) { setFeedback(feedback, 'Select listings and enter at least one field to change.', true); return; }
    const result = await client.content.bulkUpdateListings({ ids, changes });
    if (!result.ok) { setFeedback(feedback, result.error.message, true); return; }
    setFeedback(feedback, `Updated ${result.data.length} selected listings.`); await refreshListings();
  }
  async function refreshTemplates() {
    templateList.innerHTML = '<p class="loading-state" role="status">Loading templates…</p>';
    const result = await client.content.listTemplates();
    if (!result.ok) { templateList.innerHTML = `<p class="error-state" role="alert">${escapeHtml(result.error.message)}</p>`; return; }
    templates = result.data;
    if (!templates.length) { templateList.innerHTML = '<p class="empty-state">No templates saved. Add platform copy matched to listing categories.</p>'; return; }
    templateList.innerHTML = `<div class="account-table-wrap"><table class="account-table"><thead><tr><th scope="col">Template</th><th scope="col">Platform</th><th scope="col">Category</th><th scope="col">Text</th><th scope="col">Actions</th></tr></thead><tbody>${templates.map((row) => `<tr><td>${escapeHtml(row.name)}</td><td>${escapeHtml(row.platform)}</td><td>${escapeHtml(row.category)}</td><td>${escapeHtml(row.body.slice(0, 90))}</td><td><button class="text-button" type="button" data-edit-template="${escapeHtml(row.id)}">Edit</button> <button class="text-button destructive-button" type="button" data-delete-template="${escapeHtml(row.id)}">Delete</button></td></tr>`).join('')}</tbody></table></div>`;
    templateList.querySelectorAll('[data-edit-template]').forEach((button) => button.addEventListener('click', () => openTemplate(templates.find((row) => row.id === button.dataset.editTemplate))));
    templateList.querySelectorAll('[data-delete-template]').forEach((button) => button.addEventListener('click', () => removeTemplate(button.dataset.deleteTemplate)));
  }
  function openTemplate(row = null) {
    document.getElementById('template-form').reset(); document.getElementById('template-id').value = row?.id || '';
    document.getElementById('template-dialog-title').textContent = row ? 'Edit template' : 'Add template';
    for (const [field, value] of [['name', row?.name], ['platform', row?.platform], ['category', row?.category], ['body', row?.body]]) if (value) document.getElementById(`template-${field}`).value = value;
    document.getElementById('template-form-message').textContent = ''; templateDialog.showModal(); document.getElementById('template-name').focus();
  }
  async function saveTemplate(event) {
    event.preventDefault(); if (!event.currentTarget.reportValidity()) return;
    const id = document.getElementById('template-id').value;
    const result = await client.content.saveTemplate({ id: id || undefined, name: document.getElementById('template-name').value, platform: document.getElementById('template-platform').value, category: document.getElementById('template-category').value, body: document.getElementById('template-body').value });
    if (!result.ok) { document.getElementById('template-form-message').textContent = result.error.message; return; }
    templateDialog.close(); setFeedback(feedback, 'Template saved.'); await refreshTemplates();
  }
  async function removeTemplate(id) {
    const row = templates.find((item) => item.id === id);
    if (!row || !window.confirm(`Delete template “${row.name}”? Saved drafts remain unchanged.`)) return;
    const result = await client.content.deleteTemplate({ id });
    if (!result.ok) { setFeedback(feedback, result.error.message, true); return; }
    setFeedback(feedback, 'Template deleted.'); await refreshTemplates();
  }
  async function refreshPreviewTemplates() {
    const platform = document.getElementById('preview-platform').value;
    const category = listings.find((row) => row.id === document.getElementById('preview-listing-id').value)?.category || '';
    const result = await client.content.listTemplates({ platform, category });
    const select = document.getElementById('preview-template');
    if (!result.ok) { document.getElementById('preview-form-message').textContent = result.error.message; return; }
    const matches = result.data; select.innerHTML = '<option value="">Choose template</option>' + matches.map((row) => `<option value="${escapeHtml(row.id)}">${escapeHtml(row.name)} · ${escapeHtml(row.category || 'Any category')}</option>`).join('');
    select.dataset.templates = JSON.stringify(matches); updatePreview();
  }
  function openPreview(id) {
    document.getElementById('preview-form').reset(); document.getElementById('preview-listing-id').value = id; document.getElementById('preview-currency').value = 'IDR';
    draftMedia.value = (listings.find((row) => row.id === id)?.mediaRefs || []).join('\n');
    document.getElementById('preview-form-message').textContent = ''; previewDialog.showModal(); void refreshPreviewTemplates();
  }
  async function updatePreview() {
    const id = document.getElementById('preview-listing-id').value; const listing = listings.find((row) => row.id === id);
    const select = document.getElementById('preview-template'); let choices = [];
    try { choices = JSON.parse(select.dataset.templates || '[]'); } catch {}
    const template = choices.find((row) => row.id === select.value); const preview = document.getElementById('platform-preview');
    if (!listing || !template) { preview.innerHTML = '<p>Choose platform and matching category template to see resolved copy.</p>'; return; }
    const result = await client.content.previewContent({ listingId: id, platform: template.platform, templateId: template.id, currency: document.getElementById('preview-currency').value });
    if (!result.ok) { preview.textContent = result.error.message; return; }
    const draft = result.data;
    preview.dataset.body = draft.body; preview.dataset.missing = JSON.stringify(draft.missingVariables); preview.dataset.platform = template.platform; preview.dataset.template = template.id;
    preview.innerHTML = `<pre>${escapeHtml(draft.body)}</pre>${draft.missingVariables.length ? `<p class="error-state">Missing or unknown values: ${draft.missingVariables.map(escapeHtml).join(', ')}</p>` : '<p class="success-state">All template variables resolved.</p>'}`;
  }
  async function saveDraft(event) {
    event.preventDefault(); const preview = document.getElementById('platform-preview');
    if (!preview.dataset.body) { document.getElementById('preview-form-message').textContent = 'Select a matching template before saving draft.'; return; }
    const result = await client.content.saveDraft({ listingId: document.getElementById('preview-listing-id').value, platform: preview.dataset.platform, templateId: preview.dataset.template, currency: document.getElementById('preview-currency').value, mediaRefs: readMediaRefs(draftMedia) });
    if (!result.ok) { document.getElementById('preview-form-message').textContent = result.error.message; return; }
    previewDialog.close(); setFeedback(feedback, `Draft saved for ${result.data.platform}. No publishing action was performed.`); await refreshDrafts();
  }
  async function refreshDrafts() {
    draftList.innerHTML = '<p class="loading-state" role="status">Loading drafts…</p>';
    const result = await client.content.listDrafts({});
    if (!result.ok) { draftList.innerHTML = `<p class="error-state" role="alert">${escapeHtml(result.error.message)}</p>`; return; }
    drafts = result.data;
    if (!drafts.length) { draftList.innerHTML = '<p class="empty-state">No platform drafts yet. Prepare a listing to create first saved variant.</p>'; return; }
    draftList.innerHTML = `<div class="account-table-wrap"><table class="account-table"><thead><tr><th scope="col">Platform</th><th scope="col">Listing</th><th scope="col">Preview</th><th scope="col">Missing values</th></tr></thead><tbody>${drafts.map((row) => `<tr><td>${escapeHtml(row.platform)}</td><td>${escapeHtml(listings.find((listing) => listing.id === row.listing_id)?.title || row.listing_id)}</td><td><pre>${escapeHtml(row.body.slice(0, 180))}</pre></td><td>${escapeHtml(row.missingVariables.join(', '))}</td></tr>`).join('')}</tbody></table></div>`;
  }
  await Promise.all([refreshListings(), refreshTemplates(), refreshDrafts()]);
}

async function loadRuntimeStatus() {
  const info = document.getElementById('app-info');
  const version = document.getElementById('app-version');
  const status = document.getElementById('runtime-state');
  runtimeLabel.textContent = 'Checking local runtime';
  try {
    const client = createAppClient(createRuntimeAdapter(window));
    const [infoResult, versionResult, healthResult] = await Promise.all([client.app.getInfo(), client.app.getVersion(), client.app.getHealth()]);
    const failed = [infoResult, versionResult, healthResult].find((result) => !result.ok);
    if (failed) throw new Error(failed.error.message);
    info.textContent = infoResult.data.name;
    version.textContent = versionResult.data.version;
    const electron = client.runtime === 'desktop';
    status.innerHTML = `<span class="status-dot" aria-hidden="true"></span>${healthResult.data.status === 'healthy' ? 'Service available' : 'Service stopping'}`;
    runtimeLabel.textContent = electron ? 'Electron desktop' : 'Local web service';
  } catch (error) {
    info.textContent = 'Application details unavailable';
    version.textContent = 'Unavailable';
    status.textContent = 'Runtime unavailable';
    runtimeLabel.textContent = 'Runtime unavailable';
    const message = document.createElement('p');
    message.className = 'error-state'; message.setAttribute('role', 'alert'); message.textContent = error.message || 'Local runtime could not be reached.'; content.append(message);
  }
}

window.addEventListener('hashchange', renderPage);
renderPage();
