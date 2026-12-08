import { createRuntimeAdapter, createAppClient } from './runtime-adapters.js';

const content = document.getElementById('page-content');
const runtimeLabel = document.getElementById('runtime-label');
const breadcrumb = document.getElementById('breadcrumb');
const navLinks = [...document.querySelectorAll('[data-page]')];
const pages = Object.freeze({
  dashboard: { title: 'Dashboard', ready: true }, accounts: { title: 'Accounts', ready: false }, proxies: { title: 'Proxies', ready: false },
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
  content.innerHTML = page.ready ? `
    <section class="intro" aria-labelledby="page-title"><p class="eyebrow">LOCAL WORKSPACE</p><h1 id="page-title">A clear starting point.</h1><p class="intro-copy">Shared desktop and browser shell is ready. Existing workflows need staged migration before they can run inside this isolated renderer.</p></section>
    <section class="release-panel" aria-labelledby="release-title"><div class="release-heading"><div><p class="section-kicker">CURRENT FOUNDATION</p><h2 id="release-title">Hybrid application shell</h2></div><span id="runtime-state" class="release-state"><span class="status-dot" aria-hidden="true"></span>Checking runtime</span></div>
      <p class="release-copy">App metadata and health are read through runtime service contract. No account, publishing, import, queue, storage, or proxy operation is connected.</p><div class="release-rule"></div><div class="release-meta"><span>Application</span><strong id="app-info" role="status">Loading local application details…</strong></div><div class="release-meta"><span>Version</span><strong id="app-version">Loading…</strong></div></section>
    <section class="scope-section" aria-labelledby="scope-title"><div class="section-head"><div><p class="section-kicker">MIGRATION STATUS</p><h2 id="scope-title">Next work areas</h2></div><p class="section-note">Destinations stay marked until implementation.</p></div>
      <div class="scope-list"><article class="scope-row"><span class="scope-index">01</span><div><h3>Account sessions</h3><p>Authorized account ownership and session state</p></div><span class="row-state">Coming soon</span></article><article class="scope-row"><span class="scope-index">02</span><div><h3>Content workflows</h3><p>Drafts, previews, approvals and media</p></div><span class="row-state">Coming soon</span></article><article class="scope-row"><span class="scope-index">03</span><div><h3>Operations</h3><p>Queues, scheduling, history and monitoring</p></div><span class="row-state">Coming soon</span></article></div></section>` : `
    <section class="intro" aria-labelledby="page-title"><p class="eyebrow">ROADMAP DESTINATION</p><h1 id="page-title">${page.title}</h1><p class="intro-copy">This destination is not implemented in current foundation.</p></section>
    <section class="release-panel placeholder-panel"><p class="section-kicker">STATUS</p><h2>Coming soon</h2><p class="release-copy">No ${page.title.toLowerCase()} workflow is connected. This page is a real route placeholder and has no active controls.</p><a class="back-link" href="#dashboard">Return to Dashboard</a></section>`;
  document.getElementById('main-content').focus({ preventScroll: true });
  if (page.ready) void loadRuntimeStatus();
}

async function loadRuntimeStatus() {
  const info = document.getElementById('app-info');
  const version = document.getElementById('app-version');
  const status = document.getElementById('runtime-state');
  runtimeLabel.textContent = 'Checking local runtime';
  try {
    const adapter = createRuntimeAdapter(window);
    const client = createAppClient(adapter);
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
    message.className = 'error-state';
    message.setAttribute('role', 'alert');
    message.textContent = error.message || 'Local runtime could not be reached.';
    content.append(message);
  }
}

window.addEventListener('hashchange', renderPage);
renderPage();
