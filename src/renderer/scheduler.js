const SUPPORTED_PLATFORMS = Object.freeze(['all', 'facebook', 'instagram', 'threads', 'tiktok']);

function formatInstant(value, timeZone) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone, timeZoneName: 'short' }).format(date);
}

function localDateTimeForInstant(value, timeZone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(value)).filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

function parseLocalDateTime(value, timeZone) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw new Error('Enter local date and time as YYYY-MM-DDTHH:MM.');
  const [datePart, timePart] = value.split('T');
  const [year, month, day] = datePart.split('-').map(Number);
  const [hour, minute] = timePart.split(':').map(Number);
  const target = Date.UTC(year, month - 1, day, hour, minute);
  if (new Date(target).toISOString().slice(0, 16) !== value) throw new Error('Enter valid calendar date and time.');
  const formatter = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const candidates = [];
  for (let offsetMinutes = -14 * 60; offsetMinutes <= 14 * 60; offsetMinutes += 15) {
    const instant = target - offsetMinutes * 60000;
    const parts = Object.fromEntries(formatter.formatToParts(instant).filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]));
    if (`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}` === value) candidates.push(instant);
  }
  const unique = [...new Set(candidates)];
  if (unique.length !== 1) throw new Error(unique.length ? 'This local time is ambiguous because of a daylight-saving clock change. Choose another time.' : 'This local time does not exist because of a daylight-saving clock change. Choose another time.');
  return new Date(unique[0]).toISOString();
}

export async function renderScheduler({ content, client, escapeHtml, setFeedback }) {
  const state = { rows: [], drafts: [], settings: null };
  content.innerHTML = `
    <section class="intro" aria-labelledby="page-title"><p class="eyebrow">DURABLE SCHEDULER</p><h1 id="page-title">Scheduler</h1><p class="intro-copy">Schedules persist as UTC instants. One main-process worker transfers due approved drafts into persistent queue and uses Phase 8 execution lock. Current executor is mock; no posting or network calls occur.</p></section>
    <section class="release-panel content-panel" aria-labelledby="scheduler-list-title"><div class="release-heading"><div><p class="section-kicker">UPCOMING WORK</p><h2 id="scheduler-list-title">Scheduled drafts</h2></div><button class="secondary-button" id="scheduler-refresh" type="button">Refresh</button></div><p id="scheduler-capability" class="account-note" role="status">Loading scheduler…</p><p id="scheduler-feedback" class="account-feedback" role="status" aria-live="polite"></p><div id="scheduler-list" class="account-list"><p class="loading-state" role="status">Loading upcoming schedules…</p></div></section>
    <section class="release-panel content-panel" aria-labelledby="scheduler-add-title"><div class="release-heading"><div><p class="section-kicker">APPROVED CONTENT</p><h2 id="scheduler-add-title">Schedule a draft</h2></div></div><p class="release-copy">Only approved drafts can be scheduled. Select IANA time zone; nonexistent and repeated daylight-saving times are rejected for manual correction.</p><form id="schedule-form"><label for="schedule-draft">Approved draft</label><select id="schedule-draft" name="draftId" required><option value="">Choose approved draft</option></select><label for="schedule-local">Local date and time</label><input id="schedule-local" name="localDateTime" type="datetime-local" required><label for="schedule-time-zone">IANA time zone</label><input id="schedule-time-zone" name="timeZone" maxlength="128" required autocomplete="off"><div class="dialog-actions"><button class="primary-button" type="submit">Schedule draft</button></div></form></section>
    <dialog id="reschedule-dialog" class="account-dialog" aria-labelledby="reschedule-title"><form id="reschedule-form"><div class="dialog-heading"><div><p class="section-kicker">CHANGE TIME</p><h2 id="reschedule-title">Reschedule draft</h2></div><button class="icon-button" type="button" data-reschedule-close>Close</button></div><input id="reschedule-id" type="hidden"><label for="reschedule-local">Local date and time</label><input id="reschedule-local" type="datetime-local" required><label for="reschedule-zone">IANA time zone</label><input id="reschedule-zone" maxlength="128" required autocomplete="off"><p id="reschedule-error" class="dialog-message" role="alert"></p><div class="dialog-actions"><button class="secondary-button" type="button" data-reschedule-close>Cancel</button><button class="primary-button" type="submit">Save new time</button></div></form></dialog>`;

  const list = document.getElementById('scheduler-list');
  const feedback = document.getElementById('scheduler-feedback');
  const capability = await client.scheduler.getCapabilities();
  if (!capability.ok || !capability.data.available) {
    setFeedback(document.getElementById('scheduler-capability'), capability.data?.reason || capability.error?.message || 'Scheduler unavailable.', true);
    list.innerHTML = '<p class="error-state" role="alert">Scheduler requires desktop persistence. Browser mode cannot execute jobs.</p>';
    return;
  }
  state.settings = capability.data.settings;
  const zone = document.getElementById('schedule-time-zone');
  zone.value = state.settings.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  setFeedback(document.getElementById('scheduler-capability'), `Main-process scheduler ${capability.data.running ? 'running' : 'stopped'}; queue pause blocks execution. Last tick: ${capability.data.lastTickAt || 'pending first tick'}.${capability.data.lastError ? ` ${capability.data.lastError}` : ''}`, Boolean(capability.data.lastError));
  document.getElementById('scheduler-refresh').addEventListener('click', refresh);
  document.getElementById('schedule-form').addEventListener('submit', schedule);
  document.querySelectorAll('[data-reschedule-close]').forEach((button) => button.addEventListener('click', () => document.getElementById('reschedule-dialog').close()));
  const dialog = document.getElementById('reschedule-dialog');
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  document.getElementById('reschedule-form').addEventListener('submit', saveReschedule);
  await Promise.all([refresh(), refreshApprovedDrafts()]);

  async function refresh() {
    list.innerHTML = '<p class="loading-state" role="status">Loading upcoming schedules…</p>';
    const result = await client.scheduler.listUpcoming({ limit: 200 });
    if (!result.ok) { list.innerHTML = `<p class="error-state" role="alert">${escapeHtml(result.error.message)}</p>`; return; }
    state.rows = result.data;
    if (!state.rows.length) { list.innerHTML = '<div class="empty-state"><h3>No upcoming schedules</h3><p>Approved drafts can be scheduled below. Cancelled or completed drafts leave this list.</p></div>'; return; }
    list.innerHTML = `<div class="account-table-wrap queue-table-wrap" tabindex="0" role="region" aria-labelledby="scheduler-table-caption"><table class="account-table"><caption id="scheduler-table-caption" class="visually-hidden">Upcoming scheduled drafts and queue state</caption><thead><tr><th scope="col">Platform</th><th scope="col">Schedule</th><th scope="col">Time zone</th><th scope="col">Queue state</th><th scope="col">Preview</th><th scope="col">Actions</th></tr></thead><tbody>${state.rows.map((row) => `<tr><td>${escapeHtml(row.platform)}</td><td><time datetime="${escapeHtml(row.scheduled_at)}">${escapeHtml(formatInstant(row.scheduled_at, row.time_zone))}</time></td><td>${escapeHtml(row.time_zone)}</td><td>${escapeHtml(row.queue_status || 'Scheduled')}</td><td><pre>${escapeHtml(row.body.slice(0, 110))}</pre>${row.error_message ? `<small class="error-state">${escapeHtml(row.error_message)}</small>` : ''}</td><td><div class="account-actions"><button class="text-button" type="button" data-reschedule="${escapeHtml(row.id)}" ${row.queue_status === 'processing' ? 'disabled' : ''}>Reschedule</button><button class="text-button destructive-button" type="button" data-cancel-schedule="${escapeHtml(row.id)}" ${row.queue_status === 'processing' ? 'disabled' : ''}>Cancel schedule</button>${row.queue_item_id && ['pending','paused','failed'].includes(row.queue_status) ? `<button class="text-button destructive-button" type="button" data-cancel-item="${escapeHtml(row.queue_item_id)}">Cancel queue item</button>` : ''}</div></td></tr>`).join('')}</tbody></table></div>`;
    list.querySelectorAll('[data-reschedule]').forEach((button) => button.addEventListener('click', () => openReschedule(button.dataset.reschedule)));
    list.querySelectorAll('[data-cancel-schedule]').forEach((button) => button.addEventListener('click', () => cancelSchedule(button.dataset.cancelSchedule)));
    list.querySelectorAll('[data-cancel-item]').forEach((button) => button.addEventListener('click', () => cancelQueueItem(button.dataset.cancelItem)));
  }

  async function refreshApprovedDrafts() {
    const select = document.getElementById('schedule-draft');
    const result = await client.approval.listDraftsByStatus({ statuses: ['approved'] });
    if (!result.ok) { select.innerHTML = `<option value="">${escapeHtml(result.error.message)}</option>`; return; }
    state.drafts = result.data;
    select.innerHTML = '<option value="">Choose approved draft</option>' + state.drafts.map((draft) => `<option value="${escapeHtml(draft.id)}">${escapeHtml(draft.platform)} · ${escapeHtml(draft.body.slice(0, 70))}</option>`).join('');
  }

  async function schedule(event) {
    event.preventDefault();
    if (!event.currentTarget.reportValidity()) return;
    try {
      const timeZone = zone.value.trim();
      const scheduledAt = parseLocalDateTime(document.getElementById('schedule-local').value, timeZone);
      const result = await client.scheduler.scheduleDraft({ id: document.getElementById('schedule-draft').value, scheduledAt, timeZone });
      if (!result.ok) throw new Error(result.error.message);
      setFeedback(feedback, `Draft scheduled for ${formatInstant(result.data.scheduled_at, timeZone)} (${timeZone}).`);
      event.currentTarget.reset(); zone.value = timeZone;
      await Promise.all([refresh(), refreshApprovedDrafts()]);
    } catch (error) { setFeedback(feedback, error.message, true); }
  }

  function openReschedule(id) {
    const row = state.rows.find((item) => item.id === id);
    if (!row) return;
    document.getElementById('reschedule-id').value = id;
    document.getElementById('reschedule-zone').value = row.time_zone;
    document.getElementById('reschedule-local').value = localDateTimeForInstant(row.scheduled_at, row.time_zone);
    document.getElementById('reschedule-error').textContent = '';
    dialog.showModal();
  }

  async function saveReschedule(event) {
    event.preventDefault();
    if (!event.currentTarget.reportValidity()) return;
    try {
      const timeZone = document.getElementById('reschedule-zone').value.trim();
      const scheduledAt = parseLocalDateTime(document.getElementById('reschedule-local').value, timeZone);
      const result = await client.scheduler.rescheduleDraft({ id: document.getElementById('reschedule-id').value, scheduledAt, timeZone });
      if (!result.ok) throw new Error(result.error.message);
      dialog.close(); setFeedback(feedback, 'Schedule updated; pending queue item readiness updated atomically.'); await refresh();
    } catch (error) { document.getElementById('reschedule-error').textContent = error.message; }
  }

  async function cancelSchedule(id) {
    if (!window.confirm('Cancel this schedule and any pending or paused queue item? Draft will move to cancelled.')) return;
    const result = await client.scheduler.cancelDraft({ id });
    if (!result.ok) { setFeedback(feedback, result.error.message, true); return; }
    setFeedback(feedback, 'Schedule cancelled.'); await Promise.all([refresh(), refreshApprovedDrafts()]);
  }

  async function cancelQueueItem(id) {
    if (!window.confirm('Cancel only this queue item? Scheduled draft remains scheduled and can be queued again when due.')) return;
    const result = await client.queue.cancelItem({ id });
    if (!result.ok) { setFeedback(feedback, result.error.message, true); return; }
    setFeedback(feedback, 'Pending queue item cancelled. Scheduled draft remains.'); await refresh();
  }
}
