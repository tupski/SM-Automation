const { normalizeResult, normalizeFailure } = require('./app-contract.cjs');

const SUPPORTED_PLATFORMS = new Set(['facebook', 'instagram', 'threads', 'tiktok']);
const QUEUE_STATUSES = Object.freeze(['pending', 'processing', 'completed', 'failed', 'paused', 'cancelled']);
const ELIGIBLE_DRAFT_STATUSES = Object.freeze(['approved', 'scheduled']);
const ERROR_CATEGORIES = Object.freeze(['transient', 'permanent', 'user_action_required']);

const DEFAULT_RETRY_POLICY = Object.freeze({
  maxAttempts: 3,
  retryDelayMs: 60000,
  backoffCapMs: 3600000
});

const RETRY_POLICY_KEY = 'queue.retry_policy';

// Secret redaction applied before any error text reaches logs or SQLite.
const SECRET_PATTERNS = Object.freeze([
  /(password|passwd|pwd)\s*[:=]\s*\S+/gi,
  /(secret|client_secret)\s*[:=]\s*\S+/gi,
  /(token|access_token|refresh_token|bearer)\s*[:=]?\s*[A-Za-z0-9._\-]{8,}/gi,
  /(authorization\s*:\s*)(bearer\s+)?\S+/gi,
  /\b\d{6}\b(?=\s*(otp|totp|code))/gi,
  /\b(otp|totp|one[- ]time code)\b[^0-9]{0,12}\d{4,8}/gi,
  /(otp|totp)[^\s,;]{0,32}/gi,
  /(proxy[^\s,;]{0,16}(user|pass|cred)[^\s,;]{0,16})/gi
]);

function sanitizeMessage(value, max = 500) {
  if (value === null || value === undefined) return null;
  let text = String(value).replace(/[\r\n\t]+/g, ' ').trim();
  for (const pattern of SECRET_PATTERNS) text = text.replace(pattern, '[redacted]');
  text = text.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[redacted-email]');
  if (!text) return null;
  return text.slice(0, max);
}

function normalizeRetryPolicy(input) {
  if (input === null || input === undefined) return { ...DEFAULT_RETRY_POLICY };
  if (typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Retry policy must be an object');
  const policy = {
    maxAttempts: input.maxAttempts === undefined ? DEFAULT_RETRY_POLICY.maxAttempts : input.maxAttempts,
    retryDelayMs: input.retryDelayMs === undefined ? DEFAULT_RETRY_POLICY.retryDelayMs : input.retryDelayMs,
    backoffCapMs: input.backoffCapMs === undefined ? DEFAULT_RETRY_POLICY.backoffCapMs : input.backoffCapMs
  };
  if (!Number.isInteger(policy.maxAttempts) || policy.maxAttempts < 1 || policy.maxAttempts > 10) throw new TypeError('maxAttempts must be an integer from 1 to 10');
  if (!Number.isInteger(policy.retryDelayMs) || policy.retryDelayMs < 1000 || policy.retryDelayMs > 3600000) throw new TypeError('retryDelayMs must be an integer from 1000 to 3600000');
  if (!Number.isInteger(policy.backoffCapMs) || policy.backoffCapMs < policy.retryDelayMs || policy.backoffCapMs > 86400000) throw new TypeError('backoffCapMs must be an integer from retryDelayMs to 86400000');
  return policy;
}

function normalizePlatform(value) {
  if (value === undefined || value === null || value === '') return '';
  if (!SUPPORTED_PLATFORMS.has(value)) throw new TypeError('Unsupported platform filter');
  return value;
}

function normalizeStatuses(value) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > QUEUE_STATUSES.length) throw new TypeError('Status filter must be an array');
  for (const status of value) if (!QUEUE_STATUSES.includes(status)) throw new TypeError(`Unsupported queue status: ${status}`);
  return [...new Set(value)];
}

/**
 * Executor contract reusable by Phase 10 platform adapters.
 * adapters receive a snapshot of the queue item and must resolve to
 * { ok: true } or { ok: false, category, message }. They must never
 * receive credentials, and must not perform retries themselves.
 */
function assertExecutor(executor) {
  if (!executor || typeof executor.execute !== 'function') throw new TypeError('Queue executor must implement execute(item)');
  return executor;
}

function createMockExecutor({ outcomes = [] } = {}) {
  const queue = [...outcomes];
  const calls = [];
  return Object.freeze({
    calls,
    async execute(item) {
      calls.push({ id: item.id, attempt: item.attempt_count, platform: item.platform });
      const next = queue.length > 1 ? queue.shift() : queue[0];
      if (!next) return { ok: true };
      return next;
    }
  });
}

function createQueueServices({ repository, available = Boolean(repository), reason = null, executor = null, workerId = 'queue-worker', clock = () => new Date().toISOString() } = {}) {
  function requireQueue() {
    if (!available) throw new Error(reason || 'Queue storage requires desktop SQLite.');
    if (!repository || typeof repository.enqueueDraft !== 'function') throw new Error('Queue storage unavailable.');
    return repository;
  }
  function attempt(operation) {
    try { return normalizeResult(operation()); } catch (error) { return normalizeFailure(error); }
  }
  function readRetryPolicy() {
    const stored = repository.getSetting(RETRY_POLICY_KEY);
    try { return normalizeRetryPolicy(stored); } catch { return { ...DEFAULT_RETRY_POLICY }; }
  }
  function withHistory(item) {
    return item && { ...item, history: repository.listQueueEvents(item.id) };
  }

  return Object.freeze({
    getCapabilities: async () => normalizeResult({ available, reason: available ? null : (reason || 'Queue storage requires desktop SQLite.'), statuses: QUEUE_STATUSES, retryPolicy: available ? readRetryPolicy() : { ...DEFAULT_RETRY_POLICY } }),

    getStatuses: async () => normalizeResult({ statuses: QUEUE_STATUSES, eligibleDraftStatuses: ELIGIBLE_DRAFT_STATUSES, errorCategories: ERROR_CATEGORIES }),

    listQueue: async (input) => attempt(() => {
      requireQueue();
      return repository.listQueueItems({
        statuses: normalizeStatuses(input?.statuses),
        platform: normalizePlatform(input?.platform),
        accountId: typeof input?.accountId === 'string' ? input.accountId : ''
      });
    }),

    getQueueItem: async (input) => attempt(() => {
      requireQueue();
      const item = repository.getQueueItem(input?.id);
      if (!item) throw new Error('Queue item not found');
      return withHistory(item);
    }),

    queueDraft: async (input) => attempt(() => {
      requireQueue();
      const draftId = input?.draftId;
      if (typeof draftId !== 'string' || !draftId) throw new TypeError('draftId is required');
      const draft = repository.getDraft(draftId);
      if (!draft) throw new Error('Draft not found');
      if (!ELIGIBLE_DRAFT_STATUSES.includes(draft.status)) throw new Error(`Draft status ${draft.status} is not eligible for the queue; approve or schedule it first`);
      const accountId = input?.accountId === undefined || input?.accountId === null ? null : input.accountId;
      if (accountId !== null) {
        if (typeof accountId !== 'string' || !accountId) throw new TypeError('accountId must be a non-empty string');
        if (!repository.getAccount(accountId)) throw new Error('Account not found');
      }
      return repository.enqueueDraft({
        draftId, accountId,
        priority: input?.priority === undefined ? 0 : input.priority,
        scheduledAt: input?.scheduledAt === undefined ? null : input.scheduledAt,
        readyAt: input?.readyAt === undefined ? null : input.readyAt
      });
    }),

    cancelItem: async (input) => attempt(() => { requireQueue(); return repository.cancelQueueItem(input?.id); }),

    pauseItem: async (input) => attempt(() => { requireQueue(); return repository.setQueueItemStatus({ id: input?.id, status: 'paused', expectedStatus: 'pending' }); }),

    resumeItem: async (input) => attempt(() => { requireQueue(); return repository.setQueueItemStatus({ id: input?.id, status: 'pending', expectedStatus: 'paused' }); }),

    setPriority: async (input) => attempt(() => { requireQueue(); return repository.updateQueuePriority({ id: input?.id, priority: input?.priority }); }),

    reorder: async (input) => attempt(() => { requireQueue(); return repository.reorderQueueItems(input?.orderedIds); }),

    setGlobalPause: async (input) => attempt(() => {
      requireQueue();
      if (typeof input?.paused !== 'boolean') throw new TypeError('paused must be a boolean');
      return { paused: repository.setGlobalQueuePaused(input.paused) };
    }),

    getGlobalPause: async () => attempt(() => { requireQueue(); return { paused: repository.isGlobalQueuePaused() }; }),

    setRetryPolicy: async (input) => attempt(() => {
      requireQueue();
      const policy = normalizeRetryPolicy(input?.policy);
      repository.setSetting(RETRY_POLICY_KEY, policy);
      return policy;
    }),

    retryItem: async (input) => attempt(() => {
      requireQueue();
      const policy = readRetryPolicy();
      return repository.retryQueueItem({ id: input?.id, retryDelayMs: policy.retryDelayMs, backoffCapMs: policy.backoffCapMs });
    }),

    recover: async () => attempt(() => {
      requireQueue();
      return { recovered: repository.recoverStaleProcessingItems() };
    }),

    getLockState: async () => attempt(() => {
      requireQueue();
      const lock = repository.getQueueLock();
      return { lock: lock || null, expired: lock ? lock.expiresAt <= Date.parse(clock()) : true };
    }),

    // Executes at most one queue item. Stops when global pause is set or no item is claimable.
    runOnce: async (input) => {
      try {
        requireQueue();
        const runExecutor = input?.executor || executor;
        assertExecutor(runExecutor);
        const owner = typeof input?.workerId === 'string' && input.workerId ? input.workerId : workerId;
        const lock = repository.acquireQueueLock({ ownerId: owner, ttlMs: input?.lockTtlMs === undefined ? 300000 : input.lockTtlMs });
        if (!lock) return normalizeResult({ claimed: false, reason: 'Another worker holds the execution lock' });
        try {
          const policy = readRetryPolicy();
          const item = repository.claimNextQueueItem({ workerId: owner });
          if (!item) return normalizeResult({ claimed: false, reason: 'No claimable queue item' });
          let outcome;
          try {
            outcome = await runExecutor.execute({ ...item });
          } catch (error) {
            outcome = { ok: false, category: 'transient', message: sanitizeMessage(error?.message) || 'Executor failed' };
          }
          if (outcome && outcome.ok === true) {
            const completed = repository.completeQueueItem({ id: item.id, message: sanitizeMessage(outcome.message) });
            return normalizeResult({ claimed: true, item: completed, retried: false });
          }
          const category = ERROR_CATEGORIES.includes(outcome?.category) ? outcome.category : 'permanent';
          const failed = repository.failQueueItem({
            id: item.id, category,
            message: sanitizeMessage(outcome?.message) || 'Execution failed',
            maxAttempts: policy.maxAttempts, retryDelayMs: policy.retryDelayMs, backoffCapMs: policy.backoffCapMs
          });
          return normalizeResult({ claimed: true, item: failed, retried: failed.status === 'pending' });
        } finally {
          repository.releaseQueueLock({ ownerId: owner });
        }
      } catch (error) { return normalizeFailure(error); }
    }
  });
}

module.exports = Object.freeze({
  createQueueServices, createMockExecutor, sanitizeMessage, normalizeRetryPolicy,
  QUEUE_STATUSES, ELIGIBLE_DRAFT_STATUSES, ERROR_CATEGORIES, DEFAULT_RETRY_POLICY, RETRY_POLICY_KEY
});
