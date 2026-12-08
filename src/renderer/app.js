import { createRuntimeAdapter, createAppClient } from './runtime-adapters.js';

const content = document.getElementById('page-content');
const runtimeLabel = document.getElementById('runtime-label');
const breadcrumb = document.getElementById('breadcrumb');
const navLinks = [...document.querySelectorAll('[data-page]')];
const pages = Object.freeze({
  dashboard: { title: 'Dashboard', ready: true }, accounts: { title: 'Accounts', ready: true }, proxies: { title: 'Proxies', ready: false },
  'content-manager': { title: 'Content manager', ready: false }, 'media-library': { title: 'Media library', ready: false },
  calendar: { title: 'Content calendar', ready: false }, 'queue-manager': { title: 'Queue manager', ready: false },
  'posting-history': { title: 'Posting history', ready: false }, analytics: { title: 'Analytics', ready: false }, plugins: { title: 'Plugins', ready: false }, settings: { title: 'Settings', ready: false }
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
  else content.innerHTML = page.ready ? `
    <section class="intro" aria-labelledby="page-title"><p class="eyebrow">LOCAL WORKSPACE</p><h1 id="page-title">A clear starting point.</h1><p class="intro-copy">Shared desktop and browser shell is ready. Account metadata and local TOTP are available in desktop runtime when storage capabilities are present.</p></section>
    <section class="release-panel" aria-labelledby="release-title"><div class="release-heading"><div><p class="section-kicker">CURRENT FOUNDATION</p><h2 id="release-title">Hybrid application shell</h2></div><span id="runtime-state" class="release-state"><span class="status-dot" aria-hidden="true"></span>Checking runtime</span></div>
      <p class="release-copy">App metadata and health use shared runtime contract. Account features require desktop SQLite and OS-backed encryption. Other workflows remain staged for migration.</p><div class="release-rule"></div><div class="release-meta"><span>Application</span><strong id="app-info" role="status">Loading local application details…</strong></div><div class="release-meta"><span>Version</span><strong id="app-version">Loading…</strong></div></section>
    <section class="scope-section" aria-labelledby="scope-title"><div class="section-head"><div><p class="section-kicker">MIGRATION STATUS</p><h2 id="scope-title">Next work areas</h2></div><p class="section-note">Account records available in Accounts.</p></div>
      <div class="scope-list"><article class="scope-row"><span class="scope-index">01</span><div><h3>Content workflows</h3><p>Drafts, previews, approvals and media</p></div><span class="row-state">Coming soon</span></article><article class="scope-row"><span class="scope-index">02</span><div><h3>Operations</h3><p>Queues, scheduling, history and monitoring</p></div><span class="row-state">Coming soon</span></article></div></section>` : `
    <section class="intro" aria-labelledby="page-title"><p class="eyebrow">ROADMAP DESTINATION</p><h1 id="page-title">${page.title}</h1><p class="intro-copy">This destination is not implemented in current foundation.</p></section>
    <section class="release-panel placeholder-panel"><p class="section-kicker">STATUS</p><h2>Coming soon</h2><p class="release-copy">No ${page.title.toLowerCase()} workflow is connected. This page is a real route placeholder and has no active controls.</p><a class="back-link" href="#dashboard">Return to Dashboard</a></section>`;
  document.getElementById('main-content').focus({ preventScroll: true });
  if (page.ready && key !== 'accounts') void loadRuntimeStatus();
}

function createAccountClient() { return createAppClient(createRuntimeAdapter(window)); }
function setFeedback(element, message, error = false) {
  element.textContent = message;
  element.classList.toggle('error-state', error);
  element.classList.toggle('success-state', !error);
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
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
