const { app, BrowserWindow, ipcMain, session, safeStorage, dialog } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { APP_INFO } = require('../shared/app-contract.cjs');
const { createAppServices } = require('../shared/app-services.cjs');
const { createDataRepository } = require('../shared/data-repository.cjs');

const APP_ORIGIN = pathToFileURL(path.join(__dirname, '..', 'renderer', 'index.html')).href;
const IPC_CHANNELS = Object.freeze({
  getInfo: 'app:get-info', getVersion: 'app:get-version', getHealth: 'app:get-health',
  getSchedulerCapabilities: 'scheduler:capabilities', getSchedulerSettings: 'scheduler:settings-get', setSchedulerSettings: 'scheduler:settings-set',
  listUpcomingSchedules: 'scheduler:upcoming', scheduleDraft: 'scheduler:schedule', rescheduleScheduledDraft: 'scheduler:reschedule', cancelScheduledDraft: 'scheduler:cancel',
  getAccountCapabilities: 'accounts:capabilities', listAccounts: 'accounts:list', createAccount: 'accounts:create',
  updateAccount: 'accounts:update', deleteAccount: 'accounts:delete', beginTotpSetup: 'accounts:totp-begin',
  confirmTotpSetup: 'accounts:totp-confirm', verifyTotp: 'accounts:totp-verify',
  getProxyCapabilities: 'proxies:capabilities', listProxies: 'proxies:list', createProxy: 'proxies:create',
  updateProxy: 'proxies:update', deleteProxy: 'proxies:delete', assignProxy: 'proxies:assign',
  unassignProxy: 'proxies:unassign', listProxyAssignments: 'proxies:assignments-list',
  getProxyHistory: 'proxies:history', testProxy: 'proxies:test',
  getContentCapabilities: 'content:capabilities', listListings: 'listings:list', createListing: 'listings:create',
  updateListing: 'listings:update', deleteListing: 'listings:delete', bulkUpdateListings: 'listings:bulk-update',
  findDuplicateListing: 'listings:duplicate', listTemplates: 'templates:list', saveTemplate: 'templates:save',
  deleteTemplate: 'templates:delete', previewContent: 'content:preview', saveContentDraft: 'content:draft-save', listContentDrafts: 'content:drafts-list',
  getMediaCapabilities: 'media:capabilities', listMedia: 'media:list', importMedia: 'media:import', updateMedia: 'media:update', deleteMedia: 'media:delete', readMedia: 'media:read',
  getApprovalCapabilities: 'approval:capabilities', getDraftStatuses: 'approval:statuses', getDraft: 'approval:draft-get',
  listDraftsByStatus: 'approval:drafts-by-status', submitForApproval: 'approval:submit', approveDraft: 'approval:approve',
  rejectDraft: 'approval:reject', resubmitDraft: 'approval:resubmit', scheduleDraft: 'approval:schedule',
  unscheduleDraft: 'approval:unschedule', cancelDraft: 'approval:cancel', listCalendarEntries: 'calendar:entries', rescheduleDraft: 'calendar:reschedule',
  getPlatformCapabilities: 'platforms:capabilities', validatePlatformDraft: 'platforms:draft-validate', getPlatformStatus: 'platforms:status',
  getQueueCapabilities: 'queue:capabilities', getQueueStatuses: 'queue:statuses', listQueue: 'queue:list', getQueueItem: 'queue:item-get',
  enqueueDraft: 'queue:enqueue', cancelQueueItem: 'queue:cancel', pauseQueueItem: 'queue:pause', resumeQueueItem: 'queue:resume',
  setQueuePriority: 'queue:priority', reorderQueue: 'queue:reorder', setGlobalQueuePause: 'queue:global-pause', getGlobalQueuePause: 'queue:global-pause-get',
  setQueueRetryPolicy: 'queue:retry-policy', retryQueueItem: 'queue:retry', recoverQueue: 'queue:recover', runQueueOnce: 'queue:run-once'
});
let dataRepository = null;
let mediaStorage = null;

function isAppDocument(candidate) {
  try {
    const actual = new URL(candidate);
    const expected = new URL(APP_ORIGIN);
    actual.hash = '';
    return actual.protocol === 'file:' && actual.href.toLowerCase() === expected.href.toLowerCase();
  } catch {
    return false;
  }
}

function authorizeIpcSender(event) {
  const frame = event.senderFrame;
  const senderWindow = BrowserWindow.getAllWindows().find((window) => window.webContents.id === event.sender.id);
  return Boolean(senderWindow && frame && frame === event.sender.mainFrame && isAppDocument(frame.url));
}

function registerIpcHandlers() {
  const secureStorageAvailable = Boolean(safeStorage?.isEncryptionAvailable?.());
  const services = createAppServices({ name: app.getName(), version: app.getVersion(), repository: dataRepository, secureStorageAvailable });
  const { createProxyServices } = require('../shared/proxy-services.cjs');
  const proxies = createProxyServices({ repository: dataRepository, secureStorageAvailable });
  const { createMediaServices, MAX_MEDIA_BYTES } = require('../shared/media-services.cjs');
  const media = createMediaServices({ repository: dataRepository, storage: mediaStorage, available: Boolean(dataRepository && mediaStorage) });
  const { createApprovalServices } = require('../shared/approval-services.cjs');
  const approval = createApprovalServices({ repository: dataRepository, available: Boolean(dataRepository) });
  const { createPlatformAdapters, createPlatformServices } = require('../shared/platform-adapters.cjs');
  const platforms = createPlatformServices({ repository: dataRepository, available: Boolean(dataRepository), adapters: createPlatformAdapters() });
  const { createQueueServices } = require('../shared/queue-services.cjs');
  const queueExecutor = Object.freeze({
    async execute(item) {
      const outcome = await platforms.executeQueueItem(item);
      if (outcome.ok) return { ok: true, message: 'Mock adapter accepted item; no network call made.' };
      return { ok: false, category: outcome.error?.category || 'permanent', message: outcome.error?.message || 'Mock adapter rejected item; no network call made.' };
    }
  });
  const queue = createQueueServices({ repository: dataRepository, available: Boolean(dataRepository), executor: queueExecutor, workerId: 'electron-main-worker' });
  const { createSchedulerServices } = require('../shared/scheduler-services.cjs');
  const scheduler = createSchedulerServices({ repository: dataRepository, queue, available: Boolean(dataRepository), executor: queueExecutor, workerId: 'electron-main-worker' });
  if (dataRepository) scheduler.start();
  const handlers = {
    [IPC_CHANNELS.getInfo]: services.getInfo,
    [IPC_CHANNELS.getVersion]: services.getVersion,
    [IPC_CHANNELS.getHealth]: services.getHealth,
    [IPC_CHANNELS.getAccountCapabilities]: services.getAccountCapabilities,
    [IPC_CHANNELS.listAccounts]: services.listAccounts,
    [IPC_CHANNELS.createAccount]: (input) => services.createAccount(input),
    [IPC_CHANNELS.updateAccount]: (input) => services.updateAccount(input),
    [IPC_CHANNELS.deleteAccount]: (input) => services.deleteAccount(input),
    [IPC_CHANNELS.beginTotpSetup]: (input) => services.beginTotpSetup(input),
    [IPC_CHANNELS.confirmTotpSetup]: (input) => services.confirmTotpSetup(input),
    [IPC_CHANNELS.verifyTotp]: (input) => services.verifyTotp(input),
    [IPC_CHANNELS.getProxyCapabilities]: proxies.getCapabilities,
    [IPC_CHANNELS.listProxies]: proxies.list,
    [IPC_CHANNELS.createProxy]: (input) => proxies.create(input),
    [IPC_CHANNELS.updateProxy]: (input) => proxies.update(input),
    [IPC_CHANNELS.deleteProxy]: (input) => proxies.remove(input),
    [IPC_CHANNELS.assignProxy]: (input) => proxies.assign(input),
    [IPC_CHANNELS.unassignProxy]: (input) => proxies.unassign(input),
    [IPC_CHANNELS.listProxyAssignments]: proxies.listAssignments,
    [IPC_CHANNELS.getProxyHistory]: (input) => proxies.history(input),
    [IPC_CHANNELS.testProxy]: (input) => proxies.test(input),
    [IPC_CHANNELS.getContentCapabilities]: services.getContentCapabilities,
    [IPC_CHANNELS.listListings]: (input) => services.listListings(input),
    [IPC_CHANNELS.createListing]: (input) => services.createListing(input),
    [IPC_CHANNELS.updateListing]: (input) => services.updateListing(input),
    [IPC_CHANNELS.deleteListing]: (input) => services.deleteListing(input),
    [IPC_CHANNELS.bulkUpdateListings]: (input) => services.bulkUpdateListings(input),
    [IPC_CHANNELS.findDuplicateListing]: (input) => services.findDuplicateListing(input),
    [IPC_CHANNELS.listTemplates]: (input) => services.listTemplates(input),
    [IPC_CHANNELS.saveTemplate]: (input) => services.saveTemplate(input),
    [IPC_CHANNELS.deleteTemplate]: (input) => services.deleteTemplate(input),
    [IPC_CHANNELS.previewContent]: (input) => services.previewContent(input),
    [IPC_CHANNELS.saveContentDraft]: (input) => services.saveContentDraft(input),
    [IPC_CHANNELS.listContentDrafts]: (input) => services.listContentDrafts(input),
    [IPC_CHANNELS.getMediaCapabilities]: media.getCapabilities,
    [IPC_CHANNELS.listMedia]: (input) => media.list(input),
    [IPC_CHANNELS.importMedia]: async (input) => {
      let files = Array.isArray(input?.files) ? input.files : null;
      if (!files) {
        const picked = await dialog.showOpenDialog({ properties: ['openFile', 'multiSelections'], filters: [{ name: 'Images and videos', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'mp4', 'webm', 'mov'] }] });
        if (picked.canceled || !picked.filePaths.length) return { ok: true, data: [] };
        let total = 0;
        if (picked.filePaths.length > 100) throw new Error('Choose at most 100 files');
        files = picked.filePaths.map((filePath) => {
          const stat = fs.statSync(filePath);
          if (!stat.isFile() || stat.size < 1 || stat.size > MAX_MEDIA_BYTES) throw new Error('Each media file must be between 1 byte and 50 MB');
          total += stat.size;
          if (total > MAX_MEDIA_BYTES) throw new Error('Media batch exceeds 50 MiB');
          return { name: path.basename(filePath), bytes: fs.readFileSync(filePath) };
        });
      }
      return media.importFiles({ files, category: input?.category || '', folder: input?.folder || '' });
    },
    [IPC_CHANNELS.updateMedia]: (input) => media.update(input),
    [IPC_CHANNELS.deleteMedia]: (input) => media.delete(input),
    [IPC_CHANNELS.readMedia]: (input) => media.read(input),
    [IPC_CHANNELS.getApprovalCapabilities]: approval.getApprovalCapabilities,
    [IPC_CHANNELS.getDraftStatuses]: approval.getDraftStatuses,
    [IPC_CHANNELS.getDraft]: (input) => approval.getDraft(input),
    [IPC_CHANNELS.listDraftsByStatus]: (input) => approval.listDraftsByStatus(input),
    [IPC_CHANNELS.submitForApproval]: (input) => approval.submitForApproval(input),
    [IPC_CHANNELS.approveDraft]: (input) => approval.approveDraft(input),
    [IPC_CHANNELS.rejectDraft]: (input) => approval.rejectDraft(input),
    [IPC_CHANNELS.resubmitDraft]: (input) => approval.resubmitDraft(input),
    [IPC_CHANNELS.scheduleDraft]: (input) => approval.scheduleDraft(input),
    [IPC_CHANNELS.unscheduleDraft]: (input) => approval.unscheduleDraft(input),
    [IPC_CHANNELS.cancelDraft]: (input) => approval.cancelDraft(input),
    [IPC_CHANNELS.listCalendarEntries]: (input) => approval.listCalendarEntries(input),
    [IPC_CHANNELS.rescheduleDraft]: (input) => approval.rescheduleDraft(input),
    [IPC_CHANNELS.getPlatformCapabilities]: platforms.getCapabilities,
    [IPC_CHANNELS.validatePlatformDraft]: (input) => platforms.validateDraft(input),
    [IPC_CHANNELS.getPlatformStatus]: (input) => platforms.status(input),
    [IPC_CHANNELS.getQueueCapabilities]: queue.getCapabilities,
    [IPC_CHANNELS.getQueueStatuses]: queue.getStatuses,
    [IPC_CHANNELS.listQueue]: (input) => queue.listQueue(input),
    [IPC_CHANNELS.getQueueItem]: (input) => queue.getQueueItem(input),
    [IPC_CHANNELS.enqueueDraft]: (input) => queue.queueDraft(input),
    [IPC_CHANNELS.cancelQueueItem]: (input) => queue.cancelItem(input),
    [IPC_CHANNELS.pauseQueueItem]: (input) => queue.pauseItem(input),
    [IPC_CHANNELS.resumeQueueItem]: (input) => queue.resumeItem(input),
    [IPC_CHANNELS.setQueuePriority]: (input) => queue.setPriority(input),
    [IPC_CHANNELS.reorderQueue]: (input) => queue.reorder(input),
    [IPC_CHANNELS.setGlobalQueuePause]: (input) => queue.setGlobalPause(input),
    [IPC_CHANNELS.getGlobalQueuePause]: queue.getGlobalPause,
    [IPC_CHANNELS.setQueueRetryPolicy]: (input) => queue.setRetryPolicy(input),
    [IPC_CHANNELS.retryQueueItem]: (input) => queue.retryItem(input),
    [IPC_CHANNELS.recoverQueue]: queue.recover,
    [IPC_CHANNELS.runQueueOnce]: (input) => queue.runOnce(input),
    [IPC_CHANNELS.getSchedulerCapabilities]: scheduler.getCapabilities,
    [IPC_CHANNELS.getSchedulerSettings]: scheduler.getSettings,
    [IPC_CHANNELS.setSchedulerSettings]: (input) => scheduler.setSettings(input),
    [IPC_CHANNELS.listUpcomingSchedules]: (input) => scheduler.listUpcoming(input),
    [IPC_CHANNELS.scheduleDraft]: (input) => scheduler.scheduleDraft(input),
    [IPC_CHANNELS.rescheduleScheduledDraft]: (input) => scheduler.rescheduleDraft(input),
    [IPC_CHANNELS.cancelScheduledDraft]: (input) => scheduler.cancelSchedule(input)
  };
  for (const [channel, handler] of Object.entries(handlers)) {
    ipcMain.handle(channel, async (event, payload) => {
      if (!authorizeIpcSender(event)) throw new Error('Unauthorized IPC sender');
      const readOnly = [IPC_CHANNELS.getInfo, IPC_CHANNELS.getVersion, IPC_CHANNELS.getHealth, IPC_CHANNELS.getAccountCapabilities, IPC_CHANNELS.listAccounts, IPC_CHANNELS.getProxyCapabilities, IPC_CHANNELS.listProxies, IPC_CHANNELS.listProxyAssignments, IPC_CHANNELS.getContentCapabilities, IPC_CHANNELS.listListings, IPC_CHANNELS.listTemplates, IPC_CHANNELS.listContentDrafts, IPC_CHANNELS.previewContent, IPC_CHANNELS.getMediaCapabilities, IPC_CHANNELS.listMedia, IPC_CHANNELS.readMedia, IPC_CHANNELS.getApprovalCapabilities, IPC_CHANNELS.getDraftStatuses, IPC_CHANNELS.getDraft, IPC_CHANNELS.listDraftsByStatus, IPC_CHANNELS.listCalendarEntries, IPC_CHANNELS.getPlatformCapabilities, IPC_CHANNELS.getPlatformStatus, IPC_CHANNELS.getQueueCapabilities, IPC_CHANNELS.getQueueStatuses, IPC_CHANNELS.listQueue, IPC_CHANNELS.getQueueItem, IPC_CHANNELS.getGlobalQueuePause, IPC_CHANNELS.getSchedulerCapabilities, IPC_CHANNELS.getSchedulerSettings, IPC_CHANNELS.listUpcomingSchedules].includes(channel);
      const noPayload = readOnly && ![IPC_CHANNELS.listMedia, IPC_CHANNELS.readMedia, IPC_CHANNELS.listListings, IPC_CHANNELS.listTemplates, IPC_CHANNELS.listContentDrafts, IPC_CHANNELS.previewContent, IPC_CHANNELS.getDraft, IPC_CHANNELS.listDraftsByStatus, IPC_CHANNELS.listCalendarEntries, IPC_CHANNELS.getPlatformStatus, IPC_CHANNELS.listQueue, IPC_CHANNELS.getQueueItem, IPC_CHANNELS.listUpcomingSchedules].includes(channel);
      if (noPayload ? payload !== undefined : (!payload || typeof payload !== 'object' || Array.isArray(payload))) throw new TypeError('Invalid IPC payload');
      return handler(payload);
    });
  }
}

function applyNavigationPolicy(contents) {
  contents.on('will-navigate', (event, destination) => {
    if (!isAppDocument(destination)) event.preventDefault();
  });
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 720,
    minHeight: 560,
    title: APP_INFO.name,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'index.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webviewTag: false
    }
  });

  applyNavigationPolicy(window.webContents);
  window.webContents.on('will-attach-webview', (event) => event.preventDefault());
  window.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  return window;
}

app.whenReady().then(() => {
  try {
    const dataDirectory = path.join(app.getPath('userData'), 'data');
    fs.mkdirSync(dataDirectory, { recursive: true });
    let DatabaseSync;
    try { ({ DatabaseSync } = require('node:sqlite')); } catch { DatabaseSync = null; }
    if (DatabaseSync) {
      dataRepository = createDataRepository({ DatabaseSync, databasePath: path.join(dataDirectory, 'app.sqlite'), safeStorage });
      mediaStorage = require('./media-storage.cjs').createMediaStorage(path.join(app.getPath('userData'), 'media'));
    } else {
      console.error('SQLite persistence unavailable: no validated SQLite driver for this Electron runtime');
    }
  } catch (error) {
    dataRepository = null;
    console.error(`SQLite persistence unavailable: ${error.message}`);
  }
  registerIpcHandlers();
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  app.on('web-contents-created', (_event, contents) => applyNavigationPolicy(contents));
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('will-quit', () => {
  for (const channel of Object.values(IPC_CHANNELS)) ipcMain.removeHandler(channel);
  if (dataRepository) dataRepository.close();
});
