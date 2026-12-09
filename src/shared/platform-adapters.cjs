'use strict';

const { normalizeResult, normalizeFailure } = require('./app-contract.cjs');

const ADAPTER_CONTRACT_VERSION = 1;
const SUPPORTED_PLATFORMS = Object.freeze(['facebook', 'instagram', 'threads', 'tiktok']);
const PLATFORM_CAPABILITIES = Object.freeze({
  facebook: Object.freeze({ api: 'Meta Graph API Pages', supported: 'Page feed text/link posts', requirements: Object.freeze(['Page access token', 'pages_manage_posts', 'pages_read_engagement', 'pages_show_list', 'Page CREATE_CONTENT task']), limitations: Object.freeze(['Personal profile publishing not declared supported here', 'Media workflows not implemented']) }),
  instagram: Object.freeze({ api: 'Instagram Platform Content Publishing', supported: 'Professional account media containers', requirements: Object.freeze(['Business or Creator account', 'instagram_basic and instagram_content_publish, or Instagram Login equivalents', 'eligible account/Page task and approved app access']), limitations: Object.freeze(['Media container creation and media upload workflows not implemented', 'Platform enforces a rolling publishing limit']) }),
  threads: Object.freeze({ api: 'Threads API', supported: 'Threads posts using container then publish flow', requirements: Object.freeze(['threads_basic', 'threads_content_publish', 'advanced access or app tester relationship']), limitations: Object.freeze(['Container processing and media requirements not implemented']) }),
  tiktok: Object.freeze({ api: 'TikTok Content Posting API', supported: 'Video/photo publish API flows', requirements: Object.freeze(['video.publish authorization', 'latest creator_info and explicit post settings/consent', 'audited client for visibility beyond unaudited private-only restriction']), limitations: Object.freeze(['Creator UX, upload/init, consent and audit workflows not implemented', 'Unaudited clients restricted to SELF_ONLY and 5 posting users per 24 hours']) })
});
const CAPABILITY_STATUSES = Object.freeze({
  facebook: Object.freeze({ status: 'unavailable', reason: 'Official API adapter is mock-only; OAuth, Page selection and permissions are not configured.' }),
  instagram: Object.freeze({ status: 'unavailable', reason: 'Official API adapter is mock-only; professional account eligibility, OAuth and permissions are not configured.' }),
  threads: Object.freeze({ status: 'unavailable', reason: 'Official API adapter is mock-only; OAuth, permissions and app access are not configured.' }),
  tiktok: Object.freeze({ status: 'unavailable', reason: 'Official API adapter is mock-only; OAuth, creator authorization and audit state are not configured.' })
});

function createMockPlatformAdapter(platform, { transport, capabilities = PLATFORM_CAPABILITIES[platform] } = {}) {
  if (!SUPPORTED_PLATFORMS.includes(platform)) throw new TypeError('Unsupported platform adapter');
  if (!transport || typeof transport.publish !== 'function') throw new TypeError('Mock adapter requires injected publish transport');
  let initialized = false;
  return Object.freeze({
    platform,
    contractVersion: ADAPTER_CONTRACT_VERSION,
    async initialize() { initialized = true; return { ready: true, mode: 'mock' }; },
    async validateSession() { return { valid: false, status: 'unavailable', reason: CAPABILITY_STATUSES[platform].reason }; },
    async prepareContent(draft) {
      if (!draft || draft.platform !== platform || typeof draft.body !== 'string' || !draft.body.trim()) throw new TypeError('Draft content is invalid for this platform');
      if ((draft.missingVariables || []).length) throw new Error('Draft has unresolved template variables');
      return Object.freeze({ platform, body: draft.body.trim(), mediaRefs: Array.isArray(draft.mediaRefs) ? [...draft.mediaRefs] : [] });
    },
    async preview(draft) { return this.prepareContent(draft); },
    async publish(prepared) {
      if (!initialized) throw new Error('Platform adapter is not initialized');
      return transport.publish({ platform, content: prepared });
    },
    async status(input) {
      if (typeof transport.status !== 'function') return { status: 'unknown', reason: 'Mock transport does not provide status lookup.' };
      return transport.status(input);
    },
    async dispose() { initialized = false; }
  });
}

function createPlatformAdapters({ transports = {} } = {}) {
  const entries = SUPPORTED_PLATFORMS.map((platform) => {
    const transport = transports[platform] || {
      publish: async () => ({ ok: false, category: 'permanent', message: 'No mock transport configured' })
    };
    return [platform, createMockPlatformAdapter(platform, { transport })];
  });
  return Object.freeze(Object.fromEntries(entries));
}

function createPlatformServices({ repository, available = Boolean(repository), adapters = createPlatformAdapters() } = {}) {
  async function attempt(operation) {
    try { return normalizeResult(await operation()); } catch (error) {
      const failure = normalizeFailure(error);
      if (error?.category) failure.error.category = error.category;
      return failure;
    }
  }
  function requireStorage() {
    if (!available || !repository) throw new Error('Platform execution requires desktop SQLite.');
  }
  function getAccountForItem(item) {
    if (!item.account_id) throw Object.assign(new Error('Queue item requires an assigned account.'), { category: 'user_action_required' });
    const account = repository.getAccount(item.account_id);
    if (!account) throw Object.assign(new Error('Assigned account no longer exists.'), { category: 'user_action_required' });
    if (account.platform !== item.platform) throw Object.assign(new Error('Assigned account platform does not match queue item.'), { category: 'permanent' });
    return account;
  }
  return Object.freeze({
    getCapabilities: async () => normalizeResult({ available, contractVersion: ADAPTER_CONTRACT_VERSION, executionMode: 'mock_only', platforms: Object.fromEntries(SUPPORTED_PLATFORMS.map((platform) => [platform, { ...CAPABILITY_STATUSES[platform], ...PLATFORM_CAPABILITIES[platform] }])) }),
    validateDraft: async (input) => attempt(() => {
      requireStorage();
      const draft = repository.getDraft(input?.draftId);
      if (!draft) throw new Error('Draft not found');
      const adapter = adapters[draft.platform];
      if (!adapter) throw new Error('No adapter registered for draft platform');
      return adapter.prepareContent(draft);
    }),
    executeQueueItem: async (item) => {
      try {
        requireStorage();
        if (!item || typeof item.draft_id !== 'string' || !SUPPORTED_PLATFORMS.includes(item.platform)) throw new TypeError('Queue item is invalid');
        const draft = repository.getDraft(item.draft_id);
        if (!draft || !['approved', 'scheduled'].includes(draft.status)) throw Object.assign(new Error('Draft approval is no longer valid; return item for user review.'), { category: 'user_action_required' });
        if (draft.platform !== item.platform) throw Object.assign(new Error('Draft platform changed; return item for user review.'), { category: 'user_action_required' });
        getAccountForItem(item);
        const adapter = adapters[item.platform];
        if (!adapter) throw new Error('No adapter registered for queue item platform');
        const session = await adapter.validateSession({ accountId: item.account_id });
        if (!session.valid) throw Object.assign(new Error(session.reason || 'Platform authorization requires user action.'), { category: 'user_action_required' });
        const prepared = await adapter.prepareContent(draft);
        const result = await adapter.publish(prepared);
        if (!result || result.ok !== true) throw Object.assign(new Error(result?.message || 'Platform publish was not confirmed.'), { category: result?.category || 'permanent' });
        return normalizeResult({ accepted: true, platform: item.platform, status: result.status || 'accepted' });
      } catch (error) {
        const failure = normalizeFailure(error);
        return { ...failure, error: { ...failure.error, category: error?.category || 'permanent' } };
      }
    },
    status: async (input) => attempt(async () => {
      const adapter = adapters[input?.platform];
      if (!adapter) throw new Error('Unsupported platform');
      return adapter.status(input);
    })
  });
}

module.exports = Object.freeze({ ADAPTER_CONTRACT_VERSION, SUPPORTED_PLATFORMS, PLATFORM_CAPABILITIES, CAPABILITY_STATUSES, createMockPlatformAdapter, createPlatformAdapters, createPlatformServices });
