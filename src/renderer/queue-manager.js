const STATUS_LABELS = Object.freeze({
  pending: 'Pending', processing: 'Processing', completed: 'Completed',
  failed: 'Failed', paused: 'Paused', cancelled: 'Cancelled'
});
const PLATFORMS = Object.freeze(['all', 'facebook', 'instagram', 'threads', 'tiktok']);

function formatTime(value) {
  if (!value) return '—';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleString();
}

export async function renderQueueManager({ content, client, escapeHtml, setFeedback }) {
  const state = {
    items: [], accounts: [], drafts: [],
    platform: 'all', status: 'all', accountId: '',
    paused: false, retryPolicy: null, statuses: [], errorCategories: []
  };

  content.innerHTML = `
    <section class="intro" aria-labelledby="page-title"><p class="eyebrow">PERSISTENT QUEUE</p><h1 id="page-title">Queue manager</h1><p class="intro-copy">Approved and scheduled drafts become durable queue items. Claiming is atomic; no scheduler or automatic posting runs in this phase. The mock executor records attempts only.</p></section>
    <section class="release-panel content-panel" aria-labelledby="queue-title">
      <div class="release-heading"><div><p class="section-kicker">EXECUTION</p><h2 id="queue-title">Queue items</h2></div>
        <div class="account-actions"><button class="secondary-button" id="queue-global-pause" type="button">Pause all</button><button class="secondary-button" id="queue-run-once" type="button">Run one item</button><button class="secondary-button" id="queue-recover" type="button">Recover stale</button></div></div>
      <p id="queue-capability" class="account-note" role="status">Checking queue storage…</p>
      <p id="queue-feedback" class="account-feedback" role="status" aria-live="polite"></p>
      <div class="queue-filters">
        <label for="queue-platform">Platform</label><select id="queue-platform">${PLATFORMS.map((value) => `<option value="${value}">${value === 'all' ? 'All platforms' : value}</option>`).join('')}</select>
        <label for="queue-status">Status</label><select id="queue-status"><option value="all">All statuses</option>${Object.entries(STATUS_LABELS).map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select>
        <label for="queue-account">Account</label><select id="queue-account"><option value="">All accounts</option></select>
      </div>
      <div id="queue-list" class="account-list"><p class="loading-state" role="status">Loading queue…</p></div>
      <section class="platform-status-panel" aria-labelledby="platform-status-title"><div class="release-heading"><div><p class="section-kicker">API READINESS</p><h2 id="platform-status-title">Platform integrations</h2></div><button class="secondary-button" id="platform-refresh" type="button">Refresh status</button></div><p id="platform-capability" class="account-note" role="status">Checking platform capabilities…</p><div id="platform-status-list" class="account-list"></div></section>
    </section>
    <section class="release-panel content-panel" aria-labelledby="enqueue-title">
      <div class="release-heading"><div><p class="section-kicker">ADD WORK</p><h2 id="enqueue-title">Eligible drafts</h2></div></div>
      <p class="release-copy">Only drafts with status approved or scheduled are eligible. Rejected, draft and pending approval content is refused.</p>
      <div id="queue-eligible" class="account-list"><p class="loading-state" role="status">Loading eligible drafts…</p></div>
    </section>
    <dialog id="queue-detail" class="account-dialog" aria-labelledby="queue-detail-title"><div class="dialog-heading"><div><p class="section-kicker">ITEM DETAIL</p><h2 id="queue-detail-title">Attempts and errors</h2></div><button class="icon-button" type="button" data-queue-close aria-label="Close queue detail">Close</button></div>
      <div id="queue-detail-body"></div><div class="dialog-actions"><button class="secondary-button" type="button" data-queue-close>Close</button></div></dialog>`;

  const list = document.getElementById('queue-list');
  const eligible = document.getElementById('queue-eligible');
  const feedback = document.getElementById('queue-feedback');
  const detailDialog = document.getElementById('queue-detail');
  const capabilityResult = await client.queue.getCapabilities();
  const enabled = Boolean(capabilityResult.ok && capabilityResult.data.available);
  setFeedback(document.getElementById('queue-capability'),
    enabled ? 'Queue storage available. Executor is a local mock; no platform calls are made.' :
      capabilityResult.data?.reason || capabilityResult.error?.message || 'Queue storage unavailable in browser mode.', !enabled);
  if (!enabled) {
    list.innerHTML = `<p class="error-state" role="alert">${escapeHtml(capabilityResult.data?.reason || 'Open desktop runtime with SQLite storage to use the queue.')}</p>`;
    eligible.innerHTML = '';
    return;
  }

  const statusesResult = await client.queue.getStatuses();
  if (statusesResult.ok) {
    state.statuses = statusesResult.data.statuses || [];
    state.errorCategories = statusesResult.data.errorCategories || [];
  }
  state.retryPolicy = capabilityResult.data.retryPolicy || null;

  document.querySelectorAll('[data-queue-close]').forEach((button) => button.addEventListener('click', () => detailDialog.close()));
  detailDialog.addEventListener('click', (event) => { if (event.target === detailDialog) detailDialog.close(); });
  document.getElementById('queue-platform').addEventListener('change', (event) => { state.platform = event.target.value; void refresh(); });
  document.getElementById('queue-status').addEventListener('change', (event) => { state.status = event.target.value; void refresh(); });
  document.getElementById('queue-account').addEventListener('change', (event) => { state.accountId = event.target.value; void refresh(); });
  document.getElementById('platform-refresh').addEventListener('click', refreshPlatformStatuses);
  document.getElementById('queue-global-pause').addEventListener('click', toggleGlobalPause);
  document.getElementById('queue-run-once').addEventListener('click', runOnce);
  document.getElementById('queue-recover').addEventListener('click', recoverStale);

  const [accountsResult, pausedResult] = await Promise.all([client.accounts.list(), client.queue.getGlobalPause()]);
  if (accountsResult.ok) {
    state.accounts = accountsResult.data;
    const select = document.getElementById('queue-account');
    select.innerHTML = '<option value="">All accounts</option>' + state.accounts.map((account) => `<option value="${escapeHtml(account.id)}">${escapeHtml(account.platform)}: ${escapeHtml(account.label)}</option>`).join('');
  }
  if (pausedResult.ok) state.paused = Boolean(pausedResult.data.paused);
  syncPauseButton();

  function accountLabel(id) {
    if (!id) return 'Unassigned';
    const account = state.accounts.find((row) => row.id === id);
    return account ? `${account.platform}: ${account.label}` : 'Account not found';
  }

  function syncPauseButton() {
    document.getElementById('queue-global-pause').textContent = state.paused ? 'Resume all' : 'Pause all';
    document.getElementById('queue-global-pause').classList.toggle('destructive-button', state.paused);
  }

  async function refreshPlatformStatuses() {
    const statusList = document.getElementById('platform-status-list');
    const result = await client.platforms.getCapabilities();
    if (!result.ok) {
      setFeedback(document.getElementById('platform-capability'), result.error.message, true);
      statusList.innerHTML = '';
      return;
    }
    const data = result.data;
    setFeedback(document.getElementById('platform-capability'), `Execution mode: ${escapeHtml(data.executionMode || 'unavailable')}. No real platform requests are made.`, false);
    const platforms = data.platforms || {};
    statusList.innerHTML = `<div class="account-table-wrap"><table class="account-table"><caption class="visually-hidden">Official API capability and local authorization status by platform</caption><thead><tr><th scope="col">Platform</th><th scope="col">Integration</th><th scope="col">Official API scope</th><th scope="col">Account check</th></tr></thead><tbody>${PLATFORMS.filter((platform) => platform !== 'all').map((platform) => {
      const info = platforms[platform] || {};
      const account = state.accounts.find((row) => row.platform === platform);
      const label = account ? `${account.label} — local account label only` : 'No local account record';
      return `<tr><th scope="row">${escapeHtml(platform)}</th><td>${escapeHtml(info.status || 'unavailable')}<small>${escapeHtml(info.reason || 'Adapter unavailable')}</small></td><td>${escapeHtml(info.supported || 'Capability not verified')}<small>${escapeHtml((info.requirements || []).join(', '))}</small><small>${escapeHtml((info.limitations || []).join('; '))}</small></td><td>${escapeHtml(label)}${account ? `<button class="text-button" type="button" data-platform-validate="${escapeHtml(platform)}">Validate draft</button>` : ''}</td></tr>`;
    }).join('')}</tbody></table></div>`;
    statusList.querySelectorAll('[data-platform-validate]').forEach((button) => button.addEventListener('click', async () => {
      const draft = state.drafts.find((row) => row.platform === button.dataset.platform);
      if (!draft) { setFeedback(document.getElementById('platform-capability'), `No eligible draft exists for ${button.dataset.platform}.`, true); return; }
      const validation = await client.platforms.validateDraft({ draftId: draft.id });
      setFeedback(document.getElementById('platform-capability'), validation.ok ? `${button.dataset.platform} draft content validated locally; authorization unavailable.` : validation.error.message, !validation.ok);
    }));
  }

  async function refresh() {
    await Promise.all([refreshQueue(), refreshEligible()]);
  }

  async function refreshQueue() {
    list.innerHTML = '<p class="loading-state" role="status">Loading queue…</p>';
    const input = {};
    if (state.platform !== 'all') input.platform = state.platform;
    if (state.status !== 'all') input.statuses = [state.status];
    if (state.accountId) input.accountId = state.accountId;
    const result = await client.queue.list(input);
    if (!result.ok) { list.innerHTML = `<p class="error-state" role="alert">${escapeHtml(result.error.message)}</p>`; return; }
    state.items = result.data;
    if (!state.items.length) {
      const hasFilters = state.platform !== 'all' || state.status !== 'all' || Boolean(state.accountId);
      list.innerHTML = hasFilters
        ? '<div class="empty-state"><h3>No matching queue items</h3><p>Change filters to see other items.</p></div>'
        : '<div class="empty-state"><h3>Queue is empty</h3><p>Approved or scheduled drafts can be added from eligible drafts below.</p></div>';
      return;
    }
    const pendingIds = state.items.filter((row) => row.status === 'pending').map((row) => row.id);
    list.innerHTML = `<div class="account-table-wrap queue-table-wrap" tabindex="0" role="region" aria-labelledby="queue-table-caption"><table class="account-table queue-table"><caption id="queue-table-caption" class="visually-hidden">Persistent queue items and available actions</caption><thead><tr><th scope="col">Order</th><th scope="col">Platform</th><th scope="col">Account</th><th scope="col">Status</th><th scope="col">Priority</th><th scope="col">Attempts</th><th scope="col">Next retry</th><th scope="col">Actions</th></tr></thead><tbody>${state.items.map((row) => {
      const index = pendingIds.indexOf(row.id);
      return `<tr data-queue-row="${escapeHtml(row.id)}"><td>${index === -1 ? '—' : index + 1}</td><td>${escapeHtml(row.platform)}</td><td>${escapeHtml(accountLabel(row.account_id))}</td><td><span class="queue-status queue-${escapeHtml(row.status)}">${STATUS_LABELS[row.status] || escapeHtml(row.status)}</span>${row.error_category ? `<small>${escapeHtml(row.error_category)}</small>` : ''}</td><td>${row.priority}<div class="queue-priority"><button class="text-button" type="button" data-priority-up="${escapeHtml(row.id)}" ${row.status === 'pending' ? '' : 'disabled'} aria-label="Raise priority for ${escapeHtml(row.platform)} queue item">Raise</button><button class="text-button" type="button" data-priority-down="${escapeHtml(row.id)}" ${row.status === 'pending' ? '' : 'disabled'} aria-label="Lower priority for ${escapeHtml(row.platform)} queue item">Lower</button></div></td><td>${row.attempt_count}</td><td>${escapeHtml(formatTime(row.next_retry_at))}</td><td><div class="account-actions"><button class="text-button" type="button" data-queue-detail="${escapeHtml(row.id)}" aria-label="Details for ${escapeHtml(row.platform)} queue item">Detail</button>${row.status === 'pending' ? `<button class="text-button" type="button" data-queue-pause="${escapeHtml(row.id)}" aria-label="Pause ${escapeHtml(row.platform)} queue item">Pause</button>` : ''}${row.status === 'paused' ? `<button class="text-button" type="button" data-queue-resume="${escapeHtml(row.id)}" aria-label="Resume ${escapeHtml(row.platform)} queue item">Resume</button>` : ''}${row.status === 'failed' ? `<button class="text-button" type="button" data-queue-retry="${escapeHtml(row.id)}" aria-label="Retry ${escapeHtml(row.platform)} queue item">Retry</button>` : ''}${['pending', 'paused', 'failed'].includes(row.status) ? `<button class="text-button destructive-button" type="button" data-queue-cancel="${escapeHtml(row.id)}" aria-label="Cancel ${escapeHtml(row.platform)} queue item">Cancel</button>` : ''}</div></td></tr>`;
    }).join('')}</tbody></table></div>${pendingIds.length > 1 ? `<div class="queue-reorder"><label for="queue-order">Pending order (comma separated ids)</label><input id="queue-order" value="${escapeHtml(pendingIds.join(','))}"><button class="secondary-button" id="queue-apply-order" type="button">Apply order</button></div>` : ''}`;

    list.querySelectorAll('[data-queue-detail]').forEach((button) => button.addEventListener('click', () => openDetail(button.dataset.queueDetail)));
    list.querySelectorAll('[data-queue-pause]').forEach((button) => button.addEventListener('click', () => act('pauseItem', { id: button.dataset.queuePause }, 'Item paused.')));
    list.querySelectorAll('[data-queue-resume]').forEach((button) => button.addEventListener('click', () => act('resumeItem', { id: button.dataset.queueResume }, 'Item resumed.')));
    list.querySelectorAll('[data-queue-retry]').forEach((button) => button.addEventListener('click', () => act('retryItem', { id: button.dataset.queueRetry }, 'Manual retry scheduled.')));
    list.querySelectorAll('[data-queue-cancel]').forEach((button) => button.addEventListener('click', () => cancelItem(button.dataset.queueCancel)));
    list.querySelectorAll('[data-priority-up]').forEach((button) => button.addEventListener('click', () => changePriority(button.dataset.priorityUp, 5)));
    list.querySelectorAll('[data-priority-down]').forEach((button) => button.addEventListener('click', () => changePriority(button.dataset.priorityDown, -5)));
    const orderButton = document.getElementById('queue-apply-order');
    if (orderButton) orderButton.addEventListener('click', applyOrder);
  }

  async function refreshEligible() {
    eligible.innerHTML = '<p class="loading-state" role="status">Loading eligible drafts…</p>';
    const result = await client.approval.listDraftsByStatus({ statuses: ['approved', 'scheduled'] });
    if (!result.ok) { eligible.innerHTML = `<p class="error-state" role="alert">${escapeHtml(result.error.message)}</p>`; return; }
    state.drafts = result.data;
    if (!state.drafts.length) { eligible.innerHTML = '<div class="empty-state"><h3>No eligible drafts</h3><p>Approve or schedule a draft in Content calendar first.</p></div>'; return; }
    eligible.innerHTML = `<div class="account-table-wrap"><table class="account-table"><thead><tr><th scope="col">Platform</th><th scope="col">Status</th><th scope="col">Preview</th><th scope="col">Actions</th></tr></thead><tbody>${state.drafts.map((row) => `<tr><td>${escapeHtml(row.platform)}</td><td>${escapeHtml(row.status)}</td><td><pre>${escapeHtml(row.body.slice(0, 100))}</pre></td><td><div class="account-actions"><label class="queue-inline-field">Account<select data-enqueue-account="${escapeHtml(row.id)}"><option value="">Unassigned</option>${state.accounts.map((account) => `<option value="${escapeHtml(account.id)}">${escapeHtml(account.platform)}: ${escapeHtml(account.label)}</option>`).join('')}</select></label><button class="text-button" type="button" data-enqueue="${escapeHtml(row.id)}">Add to queue</button></div></td></tr>`).join('')}</tbody></table></div>`;
    eligible.querySelectorAll('[data-enqueue]').forEach((button) => button.addEventListener('click', () => enqueue(button.dataset.enqueue)));
  }

  async function enqueue(draftId) {
    const select = eligible.querySelector(`[data-enqueue-account="${draftId}"]`);
    const accountId = select?.value || undefined;
    const result = await client.queue.queueDraft(accountId ? { draftId, accountId } : { draftId });
    if (!result.ok) { setFeedback(feedback, result.error.message, true); return; }
    setFeedback(feedback, 'Draft added to queue as pending.');
    await refresh();
  }

  async function act(method, input, message) {
    const result = await client.queue[method](input);
    if (!result.ok) { setFeedback(feedback, result.error.message, true); return; }
    setFeedback(feedback, message);
    await refresh();
  }

  async function cancelItem(id) {
    if (!window.confirm('Cancel this queue item? Draft and approval records are unchanged.')) return;
    await act('cancelItem', { id }, 'Queue item cancelled.');
  }

  async function changePriority(id, delta) {
    const item = state.items.find((row) => row.id === id);
    if (!item) return;
    const next = Math.max(-100, Math.min(100, Number(item.priority) + delta));
    if (next === Number(item.priority)) { setFeedback(feedback, 'Priority already at boundary.', true); return; }
    await act('setPriority', { id, priority: next }, `Priority set to ${next}.`);
  }

  async function applyOrder() {
    const raw = document.getElementById('queue-order').value.split(',').map((value) => value.trim()).filter(Boolean);
    if (!raw.length) { setFeedback(feedback, 'Provide at least one pending item id.', true); return; }
    const pendingIds = state.items.filter((row) => row.status === 'pending').map((row) => row.id);
    if (raw.length !== pendingIds.length || new Set(raw).size !== pendingIds.length || raw.some((id) => !pendingIds.includes(id))) {
      setFeedback(feedback, 'Order must include every pending item exactly once.', true);
      return;
    }
    await act('reorder', { orderedIds: raw }, 'Pending order updated.');
  }

  async function toggleGlobalPause() {
    const next = !state.paused;
    if (next && !window.confirm('Pause the whole queue? Claiming new items stops until resumed.')) return;
    const result = await client.queue.setGlobalPause({ paused: next });
    if (!result.ok) { setFeedback(feedback, result.error.message, true); return; }
    state.paused = Boolean(result.data.paused);
    syncPauseButton();
    setFeedback(feedback, state.paused ? 'Queue globally paused.' : 'Queue resumed.');
    await refresh();
  }

  async function runOnce() {
    setFeedback(feedback, 'Claiming one item with the mock executor…');
    const result = await client.queue.runOnce({});
    if (!result.ok) { setFeedback(feedback, result.error.message, true); return; }
    const data = result.data;
    if (!data.claimed) { setFeedback(feedback, data.reason || 'No item was claimed.', true); await refresh(); return; }
    setFeedback(feedback, `Item ${STATUS_LABELS[data.item.status]?.toLowerCase() || data.item.status} after attempt ${data.item.attempt_count}.`);
    await refresh();
  }

  async function recoverStale() {
    const result = await client.queue.recover();
    if (!result.ok) { setFeedback(feedback, result.error.message, true); return; }
    setFeedback(feedback, `Recovered ${result.data.recovered} stale processing item(s).`);
    await refresh();
  }

  async function openDetail(id) {
    const body = document.getElementById('queue-detail-body');
    body.innerHTML = '<p class="loading-state" role="status">Loading item…</p>';
    detailDialog.showModal();
    const result = await client.queue.getItem({ id });
    if (!result.ok) { body.innerHTML = `<p class="error-state" role="alert">${escapeHtml(result.error.message)}</p>`; return; }
    const item = result.data;
    const history = item.history || [];
    body.innerHTML = `<dl class="proxy-detail-grid"><dt>Platform</dt><dd>${escapeHtml(item.platform)}</dd><dt>Account</dt><dd>${escapeHtml(accountLabel(item.account_id))}</dd><dt>Status</dt><dd>${STATUS_LABELS[item.status] || escapeHtml(item.status)}</dd><dt>Attempts</dt><dd>${item.attempt_count}</dd><dt>Priority</dt><dd>${item.priority}</dd><dt>Created</dt><dd>${escapeHtml(formatTime(item.created_at))}</dd><dt>Updated</dt><dd>${escapeHtml(formatTime(item.updated_at))}</dd><dt>Next retry</dt><dd>${escapeHtml(formatTime(item.next_retry_at))}</dd><dt>Error category</dt><dd>${escapeHtml(item.error_category || 'None')}</dd></dl>
      <h4>Last error</h4><p class="${item.error_message ? 'error-state' : ''}">${escapeHtml(item.error_message || 'No error recorded.')}</p>
      <h4>Attempt history</h4>${history.length ? `<ul class="cal-history">${history.map((entry) => `<li>${escapeHtml(formatTime(entry.created_at))} — ${escapeHtml(entry.event)}${entry.attempt_count === null ? '' : ` · attempt ${entry.attempt_count}`}${entry.message ? ` · ${escapeHtml(entry.message)}` : ''}</li>`).join('')}</ul>` : '<p>No events recorded.</p>'}`;
  }

  await Promise.all([refresh(), refreshPlatformStatuses()]);
}
