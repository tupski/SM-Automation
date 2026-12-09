const { normalizeResult, normalizeFailure } = require('./app-contract.cjs');
const { createQueueServices, createMockExecutor } = require('./queue-services.cjs');

const SETTINGS_KEY = 'scheduler.settings';
const DEFAULT_SETTINGS = Object.freeze({ enabled: true, intervalMs: 1000, timeZone: 'UTC', concurrency: 1 });
const MIN_INTERVAL_MS = 250;
const MAX_INTERVAL_MS = 60000;
const MAX_BATCH_SIZE = 10;

function normalizeTimeZone(value) {
  if (typeof value !== 'string' || value.length > 128) throw new TypeError('timeZone must be an IANA time zone');
  try { new Intl.DateTimeFormat('en', { timeZone: value }).format(0); }
  catch { throw new TypeError('timeZone must be a valid IANA time zone'); }
  return value;
}

function normalizeSettings(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Scheduler settings must be an object');
  const settings = {
    enabled: input.enabled === undefined ? DEFAULT_SETTINGS.enabled : input.enabled,
    intervalMs: input.intervalMs === undefined ? DEFAULT_SETTINGS.intervalMs : input.intervalMs,
    timeZone: normalizeTimeZone(input.timeZone === undefined ? DEFAULT_SETTINGS.timeZone : input.timeZone),
    concurrency: input.concurrency === undefined ? DEFAULT_SETTINGS.concurrency : input.concurrency
  };
  if (typeof settings.enabled !== 'boolean') throw new TypeError('enabled must be a boolean');
  if (!Number.isInteger(settings.intervalMs) || settings.intervalMs < MIN_INTERVAL_MS || settings.intervalMs > MAX_INTERVAL_MS) throw new TypeError(`intervalMs must be an integer from ${MIN_INTERVAL_MS} to ${MAX_INTERVAL_MS}`);
  if (settings.concurrency !== 1) throw new TypeError('Scheduler concurrency is fixed at one queue worker');
  return settings;
}

function normalizeInstant(value, name = 'scheduledAt') {
  if (typeof value !== 'string' || value.length > 40) throw new TypeError(`${name} must be an ISO 8601 instant with an explicit offset`);
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp) || !/(Z|[+-]\d{2}:\d{2})$/i.test(value)) throw new TypeError(`${name} must be an ISO 8601 instant with an explicit offset`);
  return new Date(timestamp).toISOString();
}

function createSchedulerServices({ repository, queue = null, executor = null, available = Boolean(repository), reason = null, clock = () => Date.now(), timerHost = globalThis, workerId = 'main-process-scheduler' } = {}) {
  const queueServices = queue || (repository ? createQueueServices({ repository, executor: executor || createMockExecutor(), workerId, clock: () => new Date(clock()).toISOString() }) : null);
  let timer = null;
  let recoveryPromise = Promise.resolve();
  let ticking = false;
  let stopped = true;
  let lastError = null;
  let lastTickAt = null;

  function requireStorage() {
    if (!available || !repository || !queueServices) throw new Error(reason || 'Scheduler requires desktop SQLite and queue services.');
    return repository;
  }
  function readSettings() {
    const stored = repository?.getSetting(SETTINGS_KEY);
    return normalizeSettings(stored || DEFAULT_SETTINGS);
  }
  function writeSettings(settings) {
    repository.setSetting(SETTINGS_KEY, settings);
    return settings;
  }
  function failClosed(error) {
    lastError = String(error?.message || 'Scheduler tick failed').slice(0, 300);
    return normalizeFailure(error);
  }

  async function tick() {
    if (ticking || stopped) return normalizeResult({ skipped: true, reason: 'Scheduler tick already running or stopped' });
    ticking = true;
    let enqueued = 0;
    let executed = 0;
    try {
      requireStorage();
      await recoveryPromise;
      const settings = readSettings();
      const globallyPaused = repository.isGlobalQueuePaused();
      if (!settings.enabled || globallyPaused) return normalizeResult({ enqueued, executed, paused: globallyPaused, checkedAt: new Date(clock()).toISOString() });
      const nowMs = clock();
      if (!Number.isFinite(nowMs)) throw new Error('System clock returned an invalid timestamp');
      const nowIso = new Date(nowMs).toISOString();
      const dueDrafts = repository.listDueScheduledDrafts(nowIso, MAX_BATCH_SIZE);
      for (const draft of dueDrafts) {
        try {
          repository.enqueueDraft({ draftId: draft.id, accountId: draft.account_id ?? null, scheduledAt: draft.scheduled_at, readyAt: draft.scheduled_at });
          enqueued += 1;
        } catch (error) {
          if (!/already has an active queue entry/.test(error.message)) throw error;
        }
      }
      // Scheduler only transfers due schedules to the queue. Queue Manager remains sole owner of execution commands.
      lastTickAt = nowIso;
      lastError = null;
      return normalizeResult({ enqueued, executed, paused: false, checkedAt: nowIso });
    } catch (error) {
      return failClosed(error);
    } finally {
      ticking = false;
    }
  }

  function arm() {
    if (stopped || timer !== null) return;
    let interval = DEFAULT_SETTINGS.intervalMs;
    try { interval = readSettings().intervalMs; } catch (error) { lastError = String(error.message).slice(0, 300); }
    timer = timerHost.setTimeout(async () => {
      timer = null;
      await tick();
      arm();
    }, interval);
    timer?.unref?.();
  }

  return Object.freeze({
    getCapabilities: async () => normalizeResult({ available, reason: available ? null : (reason || 'Scheduler requires desktop SQLite and queue services.'), settings: available ? readSettings() : { ...DEFAULT_SETTINGS }, running: !stopped, lastTickAt, lastError }),
    getSettings: async () => {
      try { requireStorage(); return normalizeResult(readSettings()); }
      catch (error) { return normalizeFailure(error); }
    },
    setSettings: async (input) => {
      try {
        requireStorage();
        const settings = writeSettings(normalizeSettings(input));
        if (!settings.enabled) { if (timer !== null) timerHost.clearTimeout(timer); timer = null; }
        else if (!stopped) arm();
        return normalizeResult(settings);
      } catch (error) { return normalizeFailure(error); }
    },
    listUpcoming: async (input = {}) => {
      try {
        requireStorage();
        const limit = input.limit === undefined ? 100 : input.limit;
        if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw new TypeError('limit must be an integer from 1 to 500');
        const now = new Date(clock()).toISOString();
        return normalizeResult(repository.listUpcomingScheduled(now, limit));
      } catch (error) { return normalizeFailure(error); }
    },
    scheduleDraft: async (input) => {
      try {
        requireStorage();
        if (typeof input?.id !== 'string' || !input.id) throw new TypeError('id is required');
        const scheduledAt = normalizeInstant(input.scheduledAt);
        const timeZone = normalizeTimeZone(input.timeZone);
        const draft = repository.getDraft(input.id);
        if (!draft) throw new Error('Draft not found');
        if (!['approved', 'scheduled'].includes(draft.status)) throw new Error('Only approved drafts can be scheduled');
        if (draft.status === 'scheduled') {
          const changed = repository.rescheduleDraftAndQueue({ id: draft.id, scheduledAt, timeZone });
          return normalizeResult(changed);
        }
        const changed = repository.scheduleApprovedDraft({ id: draft.id, scheduledAt, timeZone });
        return normalizeResult(changed);
      } catch (error) { return normalizeFailure(error); }
    },
    rescheduleDraft: async (input) => {
      try {
        requireStorage();
        if (typeof input?.id !== 'string' || !input.id) throw new TypeError('id is required');
        const scheduledAt = normalizeInstant(input.scheduledAt);
        const timeZone = normalizeTimeZone(input.timeZone);
        return normalizeResult(repository.rescheduleDraftAndQueue({ id: input.id, scheduledAt, timeZone }));
      } catch (error) { return normalizeFailure(error); }
    },
    cancelSchedule: async (input) => {
      try {
        requireStorage();
        if (typeof input?.id !== 'string' || !input.id) throw new TypeError('id is required');
        return normalizeResult(repository.cancelScheduleAndQueue(input.id));
      } catch (error) { return normalizeFailure(error); }
    },
    cancelQueueSchedule: async (input) => {
      try {
        requireStorage();
        if (typeof input?.id !== 'string' || !input.id) throw new TypeError('id is required');
        return normalizeResult(repository.cancelQueueItem(input.id));
      } catch (error) { return normalizeFailure(error); }
    },
    tick,
    start() {
      if (stopped) {
        stopped = false;
        requireStorage();
        recoveryPromise = queueServices.recover().then((result) => {
          if (!result.ok) throw new Error(result.error.message);
          return result;
        }).catch((error) => { lastError = String(error?.message || 'Queue recovery failed').slice(0, 300); });
        arm();
      }
      return true;
    },
    stop() {
      stopped = true;
      if (timer !== null) timerHost.clearTimeout(timer);
      timer = null;
      return true;
    }
  });
}

module.exports = Object.freeze({
  createSchedulerServices, normalizeSettings, normalizeTimeZone, normalizeInstant,
  DEFAULT_SETTINGS, SETTINGS_KEY, MIN_INTERVAL_MS, MAX_INTERVAL_MS, MAX_BATCH_SIZE
});
