const STATUS_LABELS = Object.freeze({
  draft: 'Draft', pending_approval: 'Pending approval', approved: 'Approved',
  rejected: 'Rejected', scheduled: 'Scheduled', published: 'Published', failed: 'Failed'
});
const STATUS_FILTERS = Object.freeze(['all', 'draft', 'pending_approval', 'approved', 'rejected', 'scheduled']);
const PLATFORM_FILTERS = Object.freeze(['all', 'facebook', 'instagram', 'threads', 'tiktok']);
const VIEW_MODES = Object.freeze(['month', 'week', 'day']);

function pad(value) { return String(value).padStart(2, '0'); }
function isoDate(date) { return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`; }
function addDays(date, days) { const copy = new Date(date); copy.setDate(copy.getDate() + days); return copy; }
function startOfWeek(date) { const copy = new Date(date); copy.setDate(copy.getDate() - copy.getDay()); return copy; }

export async function renderCalendar({ content, client, escapeHtml, setFeedback }) {
  const state = { view: 'month', cursor: new Date(), platform: 'all', status: 'all', drafts: [], entries: [] };
  content.innerHTML = `
    <section class="intro" aria-labelledby="page-title"><p class="eyebrow">CONTENT CALENDAR</p><h1 id="page-title">Calendar</h1><p class="intro-copy">Scheduled and draft content per platform. Schedule values are stored in UTC and rendered in local time. No automatic posting happens in this phase.</p></section>
    <section class="release-panel content-panel" aria-labelledby="calendar-title">
      <div class="release-heading"><div><p class="section-kicker">SCHEDULE VIEW</p><h2 id="calendar-title">Planned content</h2></div>
        <div class="calendar-nav"><button class="secondary-button" id="cal-prev" type="button">Previous</button><button class="secondary-button" id="cal-today" type="button">Today</button><button class="secondary-button" id="cal-next" type="button">Next</button><span id="cal-range" class="cal-range" role="status"></span></div></div>
      <p id="calendar-capability" class="account-note" role="status">Checking approval storage…</p><p id="calendar-feedback" class="account-feedback" role="status" aria-live="polite"></p>
      <div class="calendar-filters">
        <label for="cal-view">View</label><select id="cal-view">${VIEW_MODES.map((mode) => `<option value="${mode}">${mode[0].toUpperCase()}${mode.slice(1)}</option>`).join('')}</select>
        <label for="cal-platform">Platform</label><select id="cal-platform">${PLATFORM_FILTERS.map((value) => `<option value="${value}">${value === 'all' ? 'All platforms' : value}</option>`).join('')}</select>
        <label for="cal-status">Status</label><select id="cal-status">${STATUS_FILTERS.map((value) => `<option value="${value}">${value === 'all' ? 'All statuses' : STATUS_LABELS[value]}</option>`).join('')}</select>
      </div>
      <div id="cal-inbox" class="account-list"><p class="loading-state" role="status">Loading approval inbox…</p></div>
      <div id="cal-grid" class="cal-grid"><p class="loading-state" role="status">Loading calendar…</p></div>
    </section>
    <dialog id="cal-detail" class="account-dialog" aria-labelledby="cal-detail-title"><div class="dialog-heading"><div><p class="section-kicker">CONTENT DETAIL</p><h2 id="cal-detail-title">Draft detail</h2></div><button class="icon-button" type="button" data-cal-close aria-label="Close detail">Close</button></div>
      <div id="cal-detail-body"></div><p id="cal-detail-message" class="dialog-message" role="alert"></p>
      <div class="dialog-actions"><button class="secondary-button" type="button" data-cal-close>Close</button></div></dialog>`;
  const capability = await client.approval.getCapabilities();
  const enabled = Boolean(capability.ok && capability.data.available);
  const note = document.getElementById('calendar-capability');
  setFeedback(note, enabled ? 'Approval workflow and calendar storage available.' : capability.data?.reason || capability.error?.message || 'Approval storage unavailable in browser mode.', !enabled);
  if (!enabled) {
    document.getElementById('cal-inbox').innerHTML = `<p class="error-state" role="alert">${escapeHtml(capability.data?.reason || 'Open desktop runtime with secure local storage.')}</p>`;
    document.getElementById('cal-grid').innerHTML = '';
    return;
  }
  const detailDialog = document.getElementById('cal-detail');
  document.querySelectorAll('[data-cal-close]').forEach((button) => button.addEventListener('click', () => detailDialog.close()));
  detailDialog.addEventListener('click', (event) => { if (event.target === detailDialog) detailDialog.close(); });
  document.getElementById('cal-view').addEventListener('change', (event) => { state.view = event.target.value; renderGrid(); });
  document.getElementById('cal-platform').addEventListener('change', (event) => { state.platform = event.target.value; refresh(); });
  document.getElementById('cal-status').addEventListener('change', (event) => { state.status = event.target.value; refreshInbox(); });
  document.getElementById('cal-prev').addEventListener('click', () => { state.cursor = shift(state.cursor, -1); renderGrid(); });
  document.getElementById('cal-next').addEventListener('click', () => { state.cursor = shift(state.cursor, 1); renderGrid(); });
  document.getElementById('cal-today').addEventListener('click', () => { state.cursor = new Date(); renderGrid(); });

  function shift(date, direction) {
    if (state.view === 'month') return new Date(date.getFullYear(), date.getMonth() + direction, 1);
    if (state.view === 'week') return addDays(date, direction * 7);
    return addDays(date, direction);
  }

  async function refresh() { await Promise.all([refreshInbox(), renderGrid()]); }

  async function refreshInbox() {
    const inbox = document.getElementById('cal-inbox');
    const statuses = state.status === 'all' ? ['draft', 'pending_approval', 'rejected'] : [state.status];
    const result = await client.approval.listDraftsByStatus({ statuses });
    if (!result.ok) { inbox.innerHTML = `<p class="error-state" role="alert">${escapeHtml(result.error.message)}</p>`; return; }
    state.drafts = result.data.filter((row) => state.platform === 'all' || row.platform === state.platform);
    if (!state.drafts.length) { inbox.innerHTML = '<div class="empty-state"><h3>Nothing waiting</h3><p>No drafts match current filters. Prepare drafts in Content manager.</p></div>'; return; }
    inbox.innerHTML = `<h3 class="cal-inbox-title">Approval inbox</h3><div class="account-table-wrap"><table class="account-table"><thead><tr><th scope="col">Platform</th><th scope="col">Status</th><th scope="col">Preview</th><th scope="col">Actions</th></tr></thead><tbody>${state.drafts.map((row) => `<tr data-draft-row="${escapeHtml(row.id)}"><td>${escapeHtml(row.platform)}</td><td><span class="cal-status cal-${escapeHtml(row.status)}">${STATUS_LABELS[row.status]}</span></td><td><pre>${escapeHtml(row.body.slice(0, 120))}</pre></td><td><div class="account-actions">${row.status === 'draft' ? `<button class="text-button" type="button" data-submit="${escapeHtml(row.id)}">Submit</button>` : ''}${row.status === 'pending_approval' ? `<button class="text-button" type="button" data-approve="${escapeHtml(row.id)}">Approve</button><button class="text-button destructive-button" type="button" data-reject="${escapeHtml(row.id)}">Reject</button>` : ''}${row.status === 'rejected' ? `<button class="text-button" type="button" data-resubmit="${escapeHtml(row.id)}">Fix and resubmit</button>` : ''}${row.status === 'approved' ? `<button class="text-button" type="button" data-schedule="${escapeHtml(row.id)}">Schedule</button>` : ''}<button class="text-button" type="button" data-detail="${escapeHtml(row.id)}">Detail</button></div></td></tr>`).join('')}</tbody></table></div>`;
    inbox.querySelectorAll('[data-submit]').forEach((button) => button.addEventListener('click', () => act('submitForApproval', { id: button.dataset.submit }, 'Submitted for approval.')));
    inbox.querySelectorAll('[data-approve]').forEach((button) => button.addEventListener('click', () => act('approveDraft', { id: button.dataset.approve }, 'Draft approved.')));
    inbox.querySelectorAll('[data-reject]').forEach((button) => button.addEventListener('click', () => rejectDraft(button.dataset.reject)));
    inbox.querySelectorAll('[data-resubmit]').forEach((button) => button.addEventListener('click', () => act('resubmitDraft', { id: button.dataset.resubmit }, 'Draft returned to draft for edits.')));
    inbox.querySelectorAll('[data-schedule]').forEach((button) => button.addEventListener('click', () => openSchedule(button.dataset.schedule)));
    inbox.querySelectorAll('[data-detail]').forEach((button) => button.addEventListener('click', () => openDetail(button.dataset.detail)));
  }

  async function act(method, input, message) {
    const result = await client.approval[method](input);
    if (!result.ok) { setFeedback(document.getElementById('calendar-feedback'), result.error.message, true); return; }
    setFeedback(document.getElementById('calendar-feedback'), message);
    await refresh();
  }

  async function rejectDraft(id) {
    const notes = window.prompt('Rejection notes (required):');
    if (notes === null) return;
    if (!notes.trim()) { setFeedback(document.getElementById('calendar-feedback'), 'Rejection notes are mandatory.', true); return; }
    await act('rejectDraft', { id, notes }, 'Draft rejected with notes.');
  }

  async function openSchedule(id) {
    const draft = state.drafts.find((row) => row.id === id);
    if (!draft) return;
    const when = window.prompt(`Schedule local date and time for ${draft.platform} (YYYY-MM-DDTHH:MM):`);
    if (when === null) return;
    await act('scheduleDraft', { id, scheduledAt: localToUtc(when) }, 'Draft scheduled.');
  }

  function localToUtc(localValue) {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(localValue)) throw new Error('Use format YYYY-MM-DDTHH:MM');
    const parsed = new Date(localValue);
    if (Number.isNaN(parsed.getTime())) throw new Error('Not a valid local datetime');
    const offsetMinutes = -parsed.getTimezoneOffset();
    const sign = offsetMinutes >= 0 ? '+' : '-';
    const abs = Math.abs(offsetMinutes);
    return `${localValue}${abs % 60 ? `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}` : `${sign}${pad(Math.floor(abs / 60))}:00`}`.replace(/(:\d{2})$/, '$1:00');
  }

  async function openDetail(id) {
    const body = document.getElementById('cal-detail-body');
    body.innerHTML = '<p class="loading-state" role="status">Loading detail…</p>';
    detailDialog.showModal();
    const result = await client.approval.getDraft({ id });
    if (!result.ok) { body.innerHTML = `<p class="error-state" role="alert">${escapeHtml(result.error.message)}</p>`; return; }
    const draft = result.data;
    const history = draft.history || [];
    body.innerHTML = `<p><strong>Platform:</strong> ${escapeHtml(draft.platform)}</p><p><strong>Status:</strong> ${STATUS_LABELS[draft.status] || escapeHtml(draft.status)}</p><p><strong>Body snapshot:</strong></p><pre>${escapeHtml(draft.body)}</pre>${(draft.missingVariables || []).length ? `<p class="error-state">Missing variables: ${draft.missingVariables.map(escapeHtml).join(', ')}</p>` : ''}${draft.rejection_notes ? `<p class="error-state"><strong>Rejection notes:</strong> ${escapeHtml(draft.rejection_notes)}</p>` : ''}<h4>Status history</h4>${history.length ? `<ul class="cal-history">${history.map((entry) => `<li>${escapeHtml(new Date(entry.created_at).toLocaleString())} — ${escapeHtml(entry.from_status || '∅')} → ${escapeHtml(entry.to_status)}${entry.notes ? ` · ${escapeHtml(entry.notes)}` : ''}</li>`).join('')}</ul>` : '<p>No status changes recorded.</p>'}`;
  }

  async function renderGrid() {
    const grid = document.getElementById('cal-grid');
    const rangeLabel = document.getElementById('cal-range');
    const cursor = state.cursor;
    let from; let to; let label;
    if (state.view === 'month') {
      const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
      const last = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
      from = startOfWeek(first); to = addDays(startOfWeek(last), 6);
      label = first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    } else if (state.view === 'week') {
      from = startOfWeek(cursor); to = addDays(from, 6);
      label = `${isoDate(from)} – ${isoDate(to)}`;
    } else {
      from = cursor; to = cursor;
      label = isoDate(cursor);
    }
    rangeLabel.textContent = label;
    const range = { from: toIsoUtc(from, false), to: toIsoUtc(addDays(to, 1), false) };
    const result = await client.approval.listCalendarEntries(range);
    if (!result.ok) { grid.innerHTML = `<p class="error-state" role="alert">${escapeHtml(result.error.message)}</p>`; return; }
    state.entries = result.data.filter((row) => state.platform === 'all' || row.platform === state.platform);
    const localEntries = state.entries.map((row) => ({ ...row, local: new Date(row.scheduled_at) }));
    const byDay = new Map();
    for (const entry of localEntries) {
      const key = isoDate(entry.local);
      if (!byDay.has(key)) byDay.set(key, []);
      byDay.get(key).push(entry);
    }
    const dayCount = state.view === 'month' ? Math.round((to - from) / 86400000) + 1 : state.view === 'week' ? 7 : 1;
    const days = [];
    for (let index = 0; index < dayCount; index += 1) days.push(addDays(from, index));
    grid.innerHTML = `<div class="cal-grid-inner cal-${state.view}">${days.map((day) => {
      const key = isoDate(day);
      const items = byDay.get(key) || [];
      const today = key === isoDate(new Date()) ? ' cal-today-cell' : '';
      return `<div class="cal-cell${today}" data-day="${key}"><span class="cal-day-label">${state.view === 'month' ? day.getDate() : day.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</span>${items.map((entry) => `<button type="button" class="cal-entry cal-${escapeHtml(entry.status)}" data-entry="${escapeHtml(entry.id)}" draggable="true" title="${escapeHtml(entry.platform)} · ${STATUS_LABELS[entry.status]}"><small>${pad(entry.local.getHours())}:${pad(entry.local.getMinutes())}</small> ${escapeHtml(entry.platform)}</button>`).join('')}</div>`;
    }).join('')}</div>`;
    grid.querySelectorAll('[data-entry]').forEach((button) => button.addEventListener('click', () => openDetail(button.dataset.entry)));
    if (state.view !== 'month') return;
    // Drag-and-drop reschedule (month view only). Skip silently on failure; server validates status.
    let dragging = null;
    grid.querySelectorAll('[data-entry]').forEach((button) => {
      button.addEventListener('dragstart', (event) => { dragging = button.dataset.entry; event.dataTransfer.setData('text/plain', dragging); });
    });
    grid.querySelectorAll('[data-day]').forEach((cell) => {
      cell.addEventListener('dragover', (event) => { event.preventDefault(); cell.classList.add('cal-drop-target'); });
      cell.addEventListener('dragleave', () => cell.classList.remove('cal-drop-target'));
      cell.addEventListener('drop', async (event) => {
        event.preventDefault(); cell.classList.remove('cal-drop-target');
        const id = dragging || event.dataTransfer.getData('text/plain');
        if (!id) return;
        const day = cell.dataset.day;
        const entry = state.entries.find((row) => row.id === id);
        if (!entry) return;
        const keep = `${pad(entry.local.getHours())}:${pad(entry.local.getMinutes())}:00`;
        const result = await client.approval.rescheduleDraft({ id, scheduledAt: localToUtc(`${day}T${keep}`) });
        if (!result.ok) { setFeedback(document.getElementById('calendar-feedback'), result.error.message, true); return; }
        setFeedback(document.getElementById('calendar-feedback'), 'Draft rescheduled.');
        await renderGrid();
      });
    });
  }

  function toIsoUtc(date, inclusive) {
    const offsetMinutes = -date.getTimezoneOffset();
    const local = new Date(date.getTime() - offsetMinutes * 60000);
    return `${local.toISOString().slice(0, 19)}Z`;
  }

  await refresh();
}
