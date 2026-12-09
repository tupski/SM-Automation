function unavailableMediaApi() {
  const unavailable = async () => Object.freeze({ ok: false, error: Object.freeze({ code: 'UNAVAILABLE', message: 'Media library requires desktop SQLite and trusted local storage.' }) });
  return Object.freeze({ getCapabilities: async () => Object.freeze({ ok: true, data: { available: false, reason: 'Browser mode does not expose media files or persistent media storage.' } }), list: unavailable, import: unavailable, update: unavailable, delete: unavailable, read: unavailable });
}

function normalizeFailure(error) {
  const detail = error instanceof Error ? error.message : 'Service unavailable';
  return Object.freeze({ ok: false, error: Object.freeze({ code: 'SERVICE_UNAVAILABLE', message: detail }) });
}

function unavailableAccountsApi() {
  const disabled = async () => Object.freeze({ ok: false, error: Object.freeze({ code: 'UNAVAILABLE', message: 'Account storage requires desktop SQLite and OS-backed encryption.' }) });
  return Object.freeze({
    getCapabilities: async () => Object.freeze({ ok: true, data: { available: false, reason: 'Account storage requires desktop SQLite and OS-backed encryption.' } }),
    list: disabled, create: disabled, update: disabled, delete: disabled,
    beginTotpSetup: disabled, confirmTotpSetup: disabled, verifyTotp: disabled
  });
}

function unavailableContentApi() {
  const unavailable = async () => Object.freeze({ ok: false, error: Object.freeze({ code: 'UNAVAILABLE', message: 'Content management requires desktop SQLite and OS-backed encryption.' }) });
  return Object.freeze({ getCapabilities: async () => Object.freeze({ ok: true, data: { available: false, reason: 'Browser mode does not expose persistent content storage.' } }), listListings: unavailable, createListing: unavailable, updateListing: unavailable, deleteListing: unavailable, bulkUpdateListings: unavailable, findDuplicateListing: unavailable, previewContent: unavailable, listTemplates: unavailable, saveTemplate: unavailable, deleteTemplate: unavailable, saveDraft: unavailable, listDrafts: unavailable });
}

function unavailableSchedulerApi() {
  const unavailable = async () => Object.freeze({ ok: false, error: Object.freeze({ code: 'UNAVAILABLE', message: 'Scheduler requires desktop SQLite.' }) });
  return Object.freeze({
    getCapabilities: async () => Object.freeze({ ok: true, data: { available: false, reason: 'Browser mode does not expose scheduler or queue execution.' } }),
    getSettings: unavailable, setSettings: unavailable, listUpcoming: unavailable, scheduleDraft: unavailable,
    rescheduleDraft: unavailable, cancelDraft: unavailable
  });
}

function unavailableQueueApi() {
  const unavailable = async () => Object.freeze({ ok: false, error: Object.freeze({ code: 'UNAVAILABLE', message: 'Queue manager requires desktop SQLite.' }) });
  return Object.freeze({
    getCapabilities: async () => Object.freeze({ ok: true, data: { available: false, reason: 'Browser mode does not expose persistent queue storage.' } }),
    getStatuses: unavailable, list: unavailable, getItem: unavailable, queueDraft: unavailable, cancelItem: unavailable,
    pauseItem: unavailable, resumeItem: unavailable, setPriority: unavailable, reorder: unavailable,
    setGlobalPause: unavailable, getGlobalPause: unavailable, setRetryPolicy: unavailable, retryItem: unavailable,
    recover: unavailable, runOnce: unavailable
  });
}

function unavailableApprovalApi() {
  const unavailable = async () => Object.freeze({ ok: false, error: Object.freeze({ code: 'UNAVAILABLE', message: 'Approval workflow requires desktop SQLite and OS-backed encryption.' }) });
  return Object.freeze({
    getCapabilities: async () => Object.freeze({ ok: true, data: { available: false, reason: 'Browser mode does not expose persistent approval storage.' } }),
    getStatuses: unavailable, getDraft: unavailable, listDraftsByStatus: unavailable, submitForApproval: unavailable,
    approveDraft: unavailable, rejectDraft: unavailable, resubmitDraft: unavailable, scheduleDraft: unavailable,
    unscheduleDraft: unavailable, cancelDraft: unavailable, listCalendarEntries: unavailable, rescheduleDraft: unavailable
  });
}

function unavailableProxiesApi() {
  const unavailable = async () => Object.freeze({ ok: false, error: Object.freeze({ code: 'UNAVAILABLE', message: 'Operasi proxy memerlukan aplikasi desktop dengan SQLite dan enkripsi OS.' }) });
  return Object.freeze({
    getCapabilities: async () => Object.freeze({ ok: true, data: { available: false, reason: 'Mode browser hanya menyediakan status kapabilitas; server lokal tidak memiliki route pengelolaan atau pemeriksaan proxy.' } }),
    list: unavailable, create: unavailable, update: unavailable, delete: unavailable, assign: unavailable, unassign: unavailable, listAssignments: unavailable, history: unavailable, test: unavailable
  });
}

function createDesktopAdapter(api) {
  if (!api || ['getInfo', 'getVersion', 'getHealth'].some((name) => typeof api[name] !== 'function')) {
    throw new Error('Electron preload app API unavailable');
  }
  const accountApi = api.accounts || {};
  const accounts = Object.freeze({
    getCapabilities: typeof accountApi.getCapabilities === 'function' ? () => accountApi.getCapabilities() : unavailableAccountsApi().getCapabilities,
    list: typeof accountApi.list === 'function' ? () => accountApi.list() : unavailableAccountsApi().list,
    create: typeof accountApi.create === 'function' ? (input) => accountApi.create(input) : unavailableAccountsApi().create,
    update: typeof accountApi.update === 'function' ? (input) => accountApi.update(input) : unavailableAccountsApi().update,
    delete: typeof accountApi.delete === 'function' ? (input) => accountApi.delete(input) : unavailableAccountsApi().delete,
    beginTotpSetup: typeof accountApi.beginTotpSetup === 'function' ? (input) => accountApi.beginTotpSetup(input) : unavailableAccountsApi().beginTotpSetup,
    confirmTotpSetup: typeof accountApi.confirmTotpSetup === 'function' ? (input) => accountApi.confirmTotpSetup(input) : unavailableAccountsApi().confirmTotpSetup,
    verifyTotp: typeof accountApi.verifyTotp === 'function' ? (input) => accountApi.verifyTotp(input) : unavailableAccountsApi().verifyTotp
  });
  return Object.freeze({
    runtime: 'desktop',
    app: Object.freeze({
      getInfo: () => api.getInfo(),
      getVersion: () => api.getVersion(),
      getHealth: () => api.getHealth()
    }),
    accounts,
    proxies: createProxyAdapter(api.proxies),
    content: createContentAdapter(api.content),
    media: createMediaAdapter(api.media),
    approval: createApprovalAdapter(api.approval),
    queue: createQueueAdapter(api.queue),
    scheduler: createSchedulerAdapter(api.scheduler),
    platforms: createPlatformAdapter(api.platforms)
  });
}

const PLATFORM_METHODS = Object.freeze(['getCapabilities', 'validateDraft', 'getStatus']);

function unavailablePlatformsApi() {
  const unavailable = async () => Object.freeze({ ok: false, error: Object.freeze({ code: 'UNAVAILABLE', message: 'Platform adapters require desktop SQLite.' }) });
  return Object.freeze({
    getCapabilities: async () => Object.freeze({ ok: true, data: { available: false, executionMode: 'unavailable', platforms: {} } }),
    validateDraft: unavailable, getStatus: unavailable
  });
}

export function createPlatformAdapter(platformApi) {
  const unavailable = unavailablePlatformsApi();
  return Object.freeze(Object.fromEntries(PLATFORM_METHODS.map((method) => [method, typeof platformApi?.[method] === 'function' ? (input) => platformApi[method](input) : unavailable[method]])));
}

const SCHEDULER_METHODS = Object.freeze(['getCapabilities', 'getSettings', 'setSettings', 'listUpcoming', 'scheduleDraft', 'rescheduleDraft', 'cancelDraft']);

export function createSchedulerAdapter(schedulerApi) {
  const unavailable = unavailableSchedulerApi();
  return Object.freeze(Object.fromEntries(SCHEDULER_METHODS.map((method) => [method, typeof schedulerApi?.[method] === 'function' ? (input) => schedulerApi[method](input) : unavailable[method]])));
}

const QUEUE_METHODS = Object.freeze(['getCapabilities', 'getStatuses', 'list', 'getItem', 'queueDraft', 'cancelItem', 'pauseItem', 'resumeItem', 'setPriority', 'reorder', 'setGlobalPause', 'getGlobalPause', 'setRetryPolicy', 'retryItem', 'recover', 'runOnce']);

export function createQueueAdapter(queueApi) {
  const unavailable = unavailableQueueApi();
  return Object.freeze(Object.fromEntries(QUEUE_METHODS.map((method) => [method, typeof queueApi?.[method] === 'function' ? (input) => queueApi[method](input) : unavailable[method]])));
}

function createContentAdapter(contentApi) {
  const unavailable = unavailableContentApi();
  const methods = ['getCapabilities', 'listListings', 'createListing', 'updateListing', 'deleteListing', 'bulkUpdateListings', 'findDuplicateListing', 'previewContent', 'listTemplates', 'saveTemplate', 'deleteTemplate', 'saveDraft', 'listDrafts'];
  return Object.freeze(Object.fromEntries(methods.map((method) => [method, typeof contentApi?.[method] === 'function' ? (input) => contentApi[method](input) : unavailable[method]])));
}

function createMediaAdapter(mediaApi) {
  const unavailable = unavailableMediaApi();
  const methods = ['getCapabilities', 'list', 'import', 'update', 'delete', 'read'];
  return Object.freeze(Object.fromEntries(methods.map((method) => [method, typeof mediaApi?.[method] === 'function' ? (input) => mediaApi[method](input) : unavailable[method]])));
}

function createApprovalAdapter(approvalApi) {
  const unavailable = unavailableApprovalApi();
  const methods = ['getCapabilities', 'getStatuses', 'getDraft', 'listDraftsByStatus', 'submitForApproval', 'approveDraft', 'rejectDraft', 'resubmitDraft', 'scheduleDraft', 'unscheduleDraft', 'cancelDraft', 'listCalendarEntries', 'rescheduleDraft'];
  return Object.freeze(Object.fromEntries(methods.map((method) => [method, typeof approvalApi?.[method] === 'function' ? (input) => approvalApi[method](input) : unavailable[method]])));
}

function createProxyAdapter(proxyApi) {
  const unavailable = unavailableProxiesApi();
  const methods = ['getCapabilities', 'list', 'create', 'update', 'delete', 'assign', 'unassign', 'listAssignments', 'history', 'test'];
  return Object.freeze(Object.fromEntries(methods.map((method) => [method, typeof proxyApi?.[method] === 'function' ? (input) => proxyApi[method](input) : unavailable[method]])));
}

function createWebAdapter(baseUrl) {
  async function read(endpoint) {
    const response = await fetch(new URL(endpoint, baseUrl), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      credentials: 'same-origin'
    });
    const body = await response.json();
    if (!response.ok || body.ok !== true) {
      throw new Error(body.error?.message || `Local service request failed (${response.status})`);
    }
    return body;
  }
  return Object.freeze({
    runtime: 'web',
    app: Object.freeze({
      getInfo: () => read('/api/app-info'),
      getVersion: () => read('/api/version'),
      getHealth: () => read('/api/health')
    }),
    accounts: unavailableAccountsApi(),
    proxies: unavailableProxiesApi(),
    content: unavailableContentApi(),
    media: unavailableMediaApi(),
    approval: unavailableApprovalApi(),
    queue: unavailableQueueApi(),
    scheduler: unavailableSchedulerApi(),
    platforms: unavailablePlatformsApi()
  });
}

export function createRuntimeAdapter(scope = window) {
  const electronSignal = typeof scope.process === 'object' || typeof scope.require === 'function' || /\bElectron\//i.test(scope.navigator?.userAgent || '');
  if (electronSignal) return createDesktopAdapter(scope.smAutomation);
  return createWebAdapter(scope.location.origin);
}

export function createAppClient(adapter) {
  async function call(method) {
    try {
      const response = await adapter.app[method]();
      if (response && response.ok === true) return response;
      if (response && response.ok === false) return normalizeFailure(new Error(response.error?.message || 'Service unavailable'));
      return Object.freeze({ ok: true, data: response });
    } catch (error) {
      return normalizeFailure(error);
    }
  }
  async function accountCall(method, input) {
    try {
      const response = await adapter.accounts[method](input);
      if (response && typeof response.ok === 'boolean') return response;
      return Object.freeze({ ok: true, data: response });
    } catch (error) { return normalizeFailure(error); }
  }
  return Object.freeze({
    runtime: adapter.runtime,
    app: Object.freeze({ getInfo: () => call('getInfo'), getVersion: () => call('getVersion'), getHealth: () => call('getHealth') }),
    accounts: Object.freeze({
      getCapabilities: () => accountCall('getCapabilities'), list: () => accountCall('list'), create: (input) => accountCall('create', input),
      update: (input) => accountCall('update', input), delete: (input) => accountCall('delete', input),
      beginTotpSetup: (input) => accountCall('beginTotpSetup', input), confirmTotpSetup: (input) => accountCall('confirmTotpSetup', input),
      verifyTotp: (input) => accountCall('verifyTotp', input)
    }),
    proxies: Object.freeze(Object.fromEntries(['getCapabilities', 'list', 'create', 'update', 'delete', 'assign', 'unassign', 'listAssignments', 'history', 'test'].map((method) => [method, (input) => accountCallProxy(adapter, method, input)]))),
    content: Object.freeze(Object.fromEntries(['getCapabilities', 'listListings', 'createListing', 'updateListing', 'deleteListing', 'bulkUpdateListings', 'findDuplicateListing', 'listTemplates', 'saveTemplate', 'deleteTemplate', 'saveDraft', 'listDrafts'].map((method) => [method, (input) => accountCallContent(adapter, method, input)]))),
    media: Object.freeze(Object.fromEntries(['getCapabilities', 'list', 'import', 'update', 'delete', 'read'].map((method) => [method, (input) => accountCallMedia(adapter, method, input)]))),
    approval: Object.freeze(Object.fromEntries(['getCapabilities', 'getStatuses', 'getDraft', 'listDraftsByStatus', 'submitForApproval', 'approveDraft', 'rejectDraft', 'resubmitDraft', 'scheduleDraft', 'unscheduleDraft', 'cancelDraft', 'listCalendarEntries', 'rescheduleDraft'].map((method) => [method, (input) => accountCallApproval(adapter, method, input)]))),
    queue: Object.freeze(Object.fromEntries(QUEUE_METHODS.map((method) => [method, (input) => accountCallQueue(adapter, method, input)]))),
    scheduler: Object.freeze(Object.fromEntries(SCHEDULER_METHODS.map((method) => [method, (input) => accountCallScheduler(adapter, method, input)]))),
    platforms: Object.freeze(Object.fromEntries(PLATFORM_METHODS.map((method) => [method, (input) => accountCallPlatforms(adapter, method, input)])))
  });
}

async function accountCallPlatforms(adapter, method, input) {
  try { const response = await adapter.platforms[method](input); if (response && typeof response.ok === 'boolean') return response; return Object.freeze({ ok: true, data: response }); }
  catch (error) { return normalizeFailure(error); }
}

async function accountCallScheduler(adapter, method, input) {
  try { const response = await adapter.scheduler[method](input); if (response && typeof response.ok === 'boolean') return response; return Object.freeze({ ok: true, data: response }); }
  catch (error) { return normalizeFailure(error); }
}

async function accountCallQueue(adapter, method, input) {
  try { const response = await adapter.queue[method](input); if (response && typeof response.ok === 'boolean') return response; return Object.freeze({ ok: true, data: response }); }
  catch (error) { return normalizeFailure(error); }
}

async function accountCallMedia(adapter, method, input) {
  try { const response = await adapter.media[method](input); if (response && typeof response.ok === 'boolean') return response; return Object.freeze({ ok: true, data: response }); }
  catch (error) { return normalizeFailure(error); }
}

async function accountCallApproval(adapter, method, input) {
  try { const response = await adapter.approval[method](input); if (response && typeof response.ok === 'boolean') return response; return Object.freeze({ ok: true, data: response }); }
  catch (error) { return normalizeFailure(error); }
}

async function accountCallContent(adapter, method, input) {
  try {
    const response = await adapter.content[method](input);
    if (response && typeof response.ok === 'boolean') return response;
    return Object.freeze({ ok: true, data: response });
  } catch (error) { return normalizeFailure(error); }
}

async function accountCallProxy(adapter, method, input) {
  try {
    const response = await adapter.proxies[method](input);
    if (response && typeof response.ok === 'boolean') return response;
    return Object.freeze({ ok: true, data: response });
  } catch (error) { return normalizeFailure(error); }
}
