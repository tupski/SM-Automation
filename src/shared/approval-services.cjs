const { normalizeResult, normalizeFailure } = require('./app-contract.cjs');

const SUPPORTED_PLATFORMS = new Set(['facebook', 'instagram', 'threads', 'tiktok']);
const DRAFT_STATUSES = Object.freeze(['draft', 'pending_approval', 'approved', 'rejected', 'scheduled', 'published', 'failed', 'cancelled']);

// Trusted transition map: enforced in privileged process, never in renderer.
const TRANSITIONS = Object.freeze({
  draft: Object.freeze(['pending_approval', 'cancelled']),
  pending_approval: Object.freeze(['approved', 'rejected', 'draft']),
  approved: Object.freeze(['scheduled', 'draft', 'published']),
  rejected: Object.freeze(['draft']),
  scheduled: Object.freeze(['draft', 'published', 'failed', 'cancelled']),
  cancelled: Object.freeze(['draft']),
  published: Object.freeze([]),
  failed: Object.freeze(['draft', 'scheduled'])
});

const ISO_UTC_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/;

function requireRepository(repository) {
  if (!repository || typeof repository.getDraft !== 'function') throw new Error('Content storage unavailable.');
  return repository;
}

function normalizeStatus(value) {
  if (!DRAFT_STATUSES.includes(value)) throw new TypeError(`Unsupported content status: ${value}`);
  return value;
}

// Interpret a local civil datetime (possibly with offset) and return a UTC ISO instant.
// Uses Intl to resolve the locally configured timezone; returns null-shaped errors to callers.
function localToUtcIso(localInput, timeZone) {
  if (typeof localInput !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(localInput)) {
    throw new TypeError('Local datetime must match YYYY-MM-DDTHH:MM[:SS]');
  }
  const zone = timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (!zone) throw new TypeError('Timezone could not be resolved');
  const parsed = new Date(`${localInput}:00Z`);
  if (Number.isNaN(parsed.getTime())) throw new TypeError('Local datetime is not a valid date');
  const [datePart] = localInput.split('T');
  // Find offset: compare wall-clock rendering at candidate instants.
  let guess = parsed.getTime();
  for (let iteration = 0; iteration < 2; iteration += 1) {
    const rendered = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).formatToParts(new Date(guess));
    const get = (type) => rendered.find((part) => part.type === type)?.value || '00';
    const wall = `${get('year')}-${get('month')}-${get('day')}T${get('hour') === '24' ? '00' : get('hour')}:${get('minute')}:${get('second')}`;
    const wallMs = Date.parse(`${wall}Z`);
    const targetMs = Date.parse(`${localInput}:00Z`);
    if (wallMs === targetMs) break;
    guess += targetMs - wallMs;
  }
  // Verify civil date exists (DST gap check): rendered wall clock must round-trip.
  const verify = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(guess));
  const get = (type) => verify.find((part) => part.type === type)?.value || '00';
  const renderedDate = `${get('year')}-${get('month')}-${get('day')}`;
  if (renderedDate !== datePart) throw new Error('Local datetime falls in a DST gap for the configured timezone');
  return new Date(guess).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function utcIsoToLocalParts(utcIso, timeZone) {
  const instant = new Date(utcIso);
  if (Number.isNaN(instant.getTime())) throw new TypeError('Scheduled value is not a valid UTC datetime');
  const zone = timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).formatToParts(instant);
  const get = (type) => parts.find((part) => part.type === type)?.value || '00';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return { year: get('year'), month: get('month'), day: get('day'), hour, minute: get('minute'), second: get('second') };
}

function localDayRangeUtc(isoDate, timeZone) {
  if (typeof isoDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) throw new TypeError('Day must match YYYY-MM-DD');
  const start = localToUtcIso(`${isoDate}T00:00`, timeZone);
  const [y, m, d] = isoDate.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  const nextIso = `${next.toISOString().slice(0, 10)}`;
  const end = localToUtcIso(`${nextIso}T00:00`, timeZone);
  return { from: start, to: end };
}

function requireValidSchedule(scheduledAt) {
  if (typeof scheduledAt !== 'string' || !ISO_UTC_PATTERN.test(scheduledAt) || Number.isNaN(Date.parse(scheduledAt))) {
    throw new TypeError('Schedule must be a UTC ISO 8601 datetime (…Z)');
  }
  return scheduledAt;
}

function assertMediaRefsIntact(repository, draft) {
  for (const ref of draft.mediaRefs || []) {
    if (!/^media:[0-9a-f-]{36}$/.test(ref)) continue;
    if (!repository.getMediaAsset(ref.slice(6))) throw new Error(`Draft ${draft.id} references missing media asset ${ref}`);
  }
}

function createApprovalServices({ repository, available = Boolean(repository), reason = null } = {}) {
  function requireContent() {
    if (!available) throw new Error(reason || 'Content storage requires desktop SQLite and OS-backed encryption.');
    requireRepository(repository);
  }
  function attempt(operation) {
    try { return normalizeResult(operation()); } catch (error) { return normalizeFailure(error); }
  }
  const draftOut = (draft) => draft && { ...draft, history: undefined };

  function changeStatus({ id, toStatus, notes, actor, scheduledAt }) {
    requireContent();
    const target = normalizeStatus(toStatus);
    const existing = repository.getDraft(id);
    if (!existing) throw new Error('Draft not found');
    const allowed = TRANSITIONS[existing.status] || [];
    if (!allowed.includes(target)) throw new Error(`Transition ${existing.status} → ${target} is not allowed`);
    if (target === 'rejected' && (!notes || typeof notes !== 'string' || !notes.trim())) {
      throw new TypeError('Rejection notes are mandatory');
    }
    if (target === 'scheduled') {
      requireValidSchedule(scheduledAt);
      if (existing.status !== 'scheduled' && (existing.missingVariables || []).length) {
        throw new Error('Draft has unresolved template variables; resolve before scheduling');
      }
      assertMediaRefsIntact(repository, existing);
    }
    const clearSchedule = target !== 'scheduled';
    return repository.updateDraftStatus({
      id, fromStatus: existing.status, toStatus: target,
      notes: target === 'rejected' ? String(notes).trim().slice(0, 2000) : null,
      actor: actor || 'user',
      scheduledAt: clearSchedule ? null : scheduledAt
    });
  }

  return Object.freeze({
    getApprovalCapabilities: async () => normalizeResult({ available, reason: available ? null : (reason || 'Approval storage requires desktop SQLite and OS-backed encryption.') }),
    getDraftStatuses: async () => normalizeResult({ statuses: DRAFT_STATUSES }),
    submitForApproval: async (input) => attempt(() => changeStatus({ id: input?.id, toStatus: 'pending_approval', actor: input?.actor })),
    approveDraft: async (input) => attempt(() => changeStatus({ id: input?.id, toStatus: 'approved', actor: input?.actor })),
    rejectDraft: async (input) => attempt(() => changeStatus({ id: input?.id, toStatus: 'rejected', notes: input?.notes, actor: input?.actor })),
    resubmitDraft: async (input) => attempt(() => changeStatus({ id: input?.id, toStatus: 'draft', actor: input?.actor })),
    scheduleDraft: async (input) => attempt(() => {
      requireContent();
      const scheduledAt = requireValidSchedule(input?.scheduledAt);
      const existing = repository.getDraft(input?.id);
      if (!existing) throw new Error('Draft not found');
      if (existing.status === 'approved' && typeof repository.scheduleApprovedDraft === 'function') {
        assertMediaRefsIntact(repository, existing);
        const settings = repository.getSetting('scheduler.time_zones') || {};
        const timeZone = input?.timeZone || settings.defaultTimeZone || 'UTC';
        return repository.scheduleApprovedDraft({ id: existing.id, scheduledAt, timeZone });
      }
      return changeStatus({ id: input?.id, toStatus: 'scheduled', scheduledAt, actor: input?.actor });
    }),
    unscheduleDraft: async (input) => attempt(() => {
      requireContent();
      const existing = repository.getDraft(input?.id);
      if (!existing) throw new Error('Draft not found');
      if (existing.status !== 'scheduled') throw new Error('Draft is not scheduled');
      return repository.updateDraftStatus({ id: existing.id, fromStatus: existing.status, toStatus: 'approved', notes: null, actor: input?.actor || 'user', scheduledAt: null });
    }),
    cancelDraft: async (input) => attempt(() => changeStatus({ id: input?.id, toStatus: 'cancelled', actor: input?.actor })),
    getDraft: async (input) => attempt(() => {
      requireContent();
      const draft = repository.getDraft(input?.id);
      if (!draft) throw new Error('Draft not found');
      return { ...draft, history: repository.listDraftHistory(draft.id) };
    }),
    listDraftsByStatus: async (input) => attempt(() => {
      requireContent();
      const statuses = Array.isArray(input?.statuses) && input.statuses.length ? input.statuses.map(normalizeStatus) : ['draft', 'pending_approval', 'approved', 'rejected'];
      return repository.listDraftsByStatus(statuses).map(draftOut);
    }),
    listCalendarEntries: async (input) => attempt(() => {
      requireContent();
      const from = requireValidSchedule(input?.from);
      const to = requireValidSchedule(input?.to);
      if (Date.parse(from) >= Date.parse(to)) throw new TypeError('Calendar range end must be after start');
      const platform = input?.platform;
      if (platform !== undefined && platform !== '' && !SUPPORTED_PLATFORMS.has(platform)) throw new TypeError('Unsupported platform filter');
      const rows = repository.listDraftsBetween(from, to)
        .filter((row) => (platform ? row.platform === platform : true))
        .map(draftOut);
      return rows;
    }),
    rescheduleDraft: async (input) => attempt(() => {
      requireContent();
      const scheduledAt = requireValidSchedule(input?.scheduledAt);
      const existing = repository.getDraft(input?.id);
      if (!existing) throw new Error('Draft not found');
      if (existing.status !== 'scheduled') throw new Error('Only scheduled drafts can be rescheduled');
      assertMediaRefsIntact(repository, existing);
      if (typeof repository.rescheduleDraftAndQueue === 'function') {
        const settings = repository.getSetting('scheduler.time_zones') || {};
        const timeZone = input?.timeZone || settings[existing.id]?.timeZone || 'UTC';
        return repository.rescheduleDraftAndQueue({ id: existing.id, scheduledAt, timeZone });
      }
      return repository.updateDraftStatus({
        id: existing.id, fromStatus: existing.status, toStatus: 'scheduled',
        notes: null, actor: input?.actor || 'user', scheduledAt
      });
    })
  });
}

module.exports = Object.freeze({
  createApprovalServices, DRAFT_STATUSES, TRANSITIONS,
  localToUtcIso, utcIsoToLocalParts, localDayRangeUtc, requireValidSchedule
});
