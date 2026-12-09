const { contextBridge, ipcRenderer } = require('electron');

const appApi = Object.freeze({
  getInfo: () => ipcRenderer.invoke('app:get-info'),
  getVersion: () => ipcRenderer.invoke('app:get-version'),
  getHealth: () => ipcRenderer.invoke('app:get-health'),
  accounts: Object.freeze({
    getCapabilities: () => ipcRenderer.invoke('accounts:capabilities'),
    list: () => ipcRenderer.invoke('accounts:list'),
    create: (input) => ipcRenderer.invoke('accounts:create', input),
    update: (input) => ipcRenderer.invoke('accounts:update', input),
    delete: (input) => ipcRenderer.invoke('accounts:delete', input),
    beginTotpSetup: (input) => ipcRenderer.invoke('accounts:totp-begin', input),
    confirmTotpSetup: (input) => ipcRenderer.invoke('accounts:totp-confirm', input),
    verifyTotp: (input) => ipcRenderer.invoke('accounts:totp-verify', input)
  }),
  content: Object.freeze({
    getCapabilities: () => ipcRenderer.invoke('content:capabilities'),
    listListings: (filters) => ipcRenderer.invoke('listings:list', filters),
    createListing: (input) => ipcRenderer.invoke('listings:create', input),
    updateListing: (input) => ipcRenderer.invoke('listings:update', input),
    deleteListing: (input) => ipcRenderer.invoke('listings:delete', input),
    bulkUpdateListings: (input) => ipcRenderer.invoke('listings:bulk-update', input),
    findDuplicateListing: (input) => ipcRenderer.invoke('listings:duplicate', input),
    listTemplates: (filters) => ipcRenderer.invoke('templates:list', filters),
    saveTemplate: (input) => ipcRenderer.invoke('templates:save', input),
    deleteTemplate: (input) => ipcRenderer.invoke('templates:delete', input),
    previewContent: (input) => ipcRenderer.invoke('content:preview', input),
    saveDraft: (input) => ipcRenderer.invoke('content:draft-save', input),
    listDrafts: (input) => ipcRenderer.invoke('content:drafts-list', input)
  }),
  proxies: Object.freeze({
    getCapabilities: () => ipcRenderer.invoke('proxies:capabilities'),
    list: () => ipcRenderer.invoke('proxies:list'),
    create: (input) => ipcRenderer.invoke('proxies:create', input),
    update: (input) => ipcRenderer.invoke('proxies:update', input),
    delete: (input) => ipcRenderer.invoke('proxies:delete', input),
    assign: (input) => ipcRenderer.invoke('proxies:assign', input),
    unassign: (input) => ipcRenderer.invoke('proxies:unassign', input),
    listAssignments: () => ipcRenderer.invoke('proxies:assignments-list'),
    history: (input) => ipcRenderer.invoke('proxies:history', input),
    test: (input) => ipcRenderer.invoke('proxies:test', input)
  }),
  media: Object.freeze({
    getCapabilities: () => ipcRenderer.invoke('media:capabilities'),
    list: (filters) => ipcRenderer.invoke('media:list', filters),
    import: (metadata) => ipcRenderer.invoke('media:import', metadata),
    update: (input) => ipcRenderer.invoke('media:update', input),
    delete: (input) => ipcRenderer.invoke('media:delete', input),
    read: (input) => ipcRenderer.invoke('media:read', input)
  }),
  platforms: Object.freeze({
    getCapabilities: () => ipcRenderer.invoke('platforms:capabilities'),
    validateDraft: (input) => ipcRenderer.invoke('platforms:draft-validate', input),
    getStatus: (input) => ipcRenderer.invoke('platforms:status', input)
  }),
  scheduler: Object.freeze({
    getCapabilities: () => ipcRenderer.invoke('scheduler:capabilities'),
    getSettings: () => ipcRenderer.invoke('scheduler:settings-get'),
    setSettings: (input) => ipcRenderer.invoke('scheduler:settings-set', input),
    listUpcoming: (input) => ipcRenderer.invoke('scheduler:upcoming', input),
    scheduleDraft: (input) => ipcRenderer.invoke('scheduler:schedule', input),
    rescheduleDraft: (input) => ipcRenderer.invoke('scheduler:reschedule', input),
    cancelDraft: (input) => ipcRenderer.invoke('scheduler:cancel', input)
  }),
  queue: Object.freeze({
    getCapabilities: () => ipcRenderer.invoke('queue:capabilities'),
    getStatuses: () => ipcRenderer.invoke('queue:statuses'),
    list: (input) => ipcRenderer.invoke('queue:list', input),
    getItem: (input) => ipcRenderer.invoke('queue:item-get', input),
    queueDraft: (input) => ipcRenderer.invoke('queue:enqueue', input),
    cancelItem: (input) => ipcRenderer.invoke('queue:cancel', input),
    pauseItem: (input) => ipcRenderer.invoke('queue:pause', input),
    resumeItem: (input) => ipcRenderer.invoke('queue:resume', input),
    setPriority: (input) => ipcRenderer.invoke('queue:priority', input),
    reorder: (input) => ipcRenderer.invoke('queue:reorder', input),
    setGlobalPause: (input) => ipcRenderer.invoke('queue:global-pause', input),
    getGlobalPause: () => ipcRenderer.invoke('queue:global-pause-get'),
    setRetryPolicy: (input) => ipcRenderer.invoke('queue:retry-policy', input),
    retryItem: (input) => ipcRenderer.invoke('queue:retry', input),
    recover: () => ipcRenderer.invoke('queue:recover'),
    runOnce: (input) => ipcRenderer.invoke('queue:run-once', input)
  }),
  approval: Object.freeze({
    getCapabilities: () => ipcRenderer.invoke('approval:capabilities'),
    getStatuses: () => ipcRenderer.invoke('approval:statuses'),
    getDraft: (input) => ipcRenderer.invoke('approval:draft-get', input),
    listDraftsByStatus: (input) => ipcRenderer.invoke('approval:drafts-by-status', input),
    submitForApproval: (input) => ipcRenderer.invoke('approval:submit', input),
    approveDraft: (input) => ipcRenderer.invoke('approval:approve', input),
    rejectDraft: (input) => ipcRenderer.invoke('approval:reject', input),
    resubmitDraft: (input) => ipcRenderer.invoke('approval:resubmit', input),
    scheduleDraft: (input) => ipcRenderer.invoke('approval:schedule', input),
    unscheduleDraft: (input) => ipcRenderer.invoke('approval:unschedule', input),
    cancelDraft: (input) => ipcRenderer.invoke('approval:cancel', input),
    listCalendarEntries: (input) => ipcRenderer.invoke('calendar:entries', input),
    rescheduleDraft: (input) => ipcRenderer.invoke('calendar:reschedule', input)
  })
});

contextBridge.exposeInMainWorld('smAutomation', appApi);
