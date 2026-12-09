'use strict';

const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createDataRepository } = require('../src/shared/data-repository.cjs');
const { createAppServices } = require('../src/shared/app-services.cjs');
const { createApprovalServices } = require('../src/shared/approval-services.cjs');
const { createQueueServices } = require('../src/shared/queue-services.cjs');
const {
  ADAPTER_CONTRACT_VERSION, SUPPORTED_PLATFORMS, PLATFORM_CAPABILITIES,
  createMockPlatformAdapter, createPlatformAdapters, createPlatformServices
} = require('../src/shared/platform-adapters.cjs');

async function run() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'phase10-'));
  const databasePath = path.join(root, 'phase10.sqlite');
  let repository;
  try {
    repository = createDataRepository({ DatabaseSync, databasePath });
    const content = createAppServices({ repository, secureStorageAvailable: true });
    const approvals = createApprovalServices({ repository });
    let now = '2026-05-01T00:00:00.000Z';
    const queue = createQueueServices({ repository, clock: () => now });
    const calls = [];
    const transports = Object.fromEntries(SUPPORTED_PLATFORMS.map((platform) => [platform, {
      publish: async (request) => { calls.push(request); return { ok: true, status: 'mock_accepted' }; },
      status: async () => ({ status: 'mock_complete' })
    }]));
    const adapters = createPlatformAdapters({ transports });
    const platforms = createPlatformServices({ repository, adapters });

    assert.equal(ADAPTER_CONTRACT_VERSION, 1);
    assert.deepEqual(Object.keys(adapters), [...SUPPORTED_PLATFORMS]);
    for (const platform of SUPPORTED_PLATFORMS) {
      const adapter = adapters[platform];
      assert.equal(adapter.contractVersion, 1);
      assert.equal(adapter.platform, platform);
      assert.equal((await adapter.validateSession()).valid, false, 'mock cannot claim authenticated session');
      assert.equal(typeof adapter.initialize, 'function');
      assert.equal(typeof adapter.prepareContent, 'function');
      assert.equal(typeof adapter.preview, 'function');
      assert.equal(typeof adapter.publish, 'function');
      assert.equal(typeof adapter.status, 'function');
      assert.equal(typeof adapter.dispose, 'function');
      assert.equal(PLATFORM_CAPABILITIES[platform].requirements.length > 0, true);
    }
    assert.throws(() => createMockPlatformAdapter('whatsapp', { transport: transports.facebook }), /Unsupported platform/);

    const listing = repository.createListing({ title: 'Phase 10 synthetic fixture', price: '0', description: 'synthetic only' });
    async function makeApproved(platform, body) {
      const saved = await content.saveContentDraft({ listingId: listing.id, platform, body });
      assert.equal(saved.ok, true);
      assert.equal((await approvals.submitForApproval({ id: saved.data.id })).ok, true);
      assert.equal((await approvals.approveDraft({ id: saved.data.id })).data.status, 'approved');
      return saved.data.id;
    }
    const draftId = await makeApproved('facebook', 'fixture body');
    const prepared = await platforms.validateDraft({ draftId });
    assert.equal(prepared.ok, true);
    assert.deepEqual(prepared.data, { platform: 'facebook', body: 'fixture body', mediaRefs: [] });
    const account = repository.createAccount({ platform: 'facebook', label: 'Synthetic account' });
    const queued = await queue.queueDraft({ draftId, accountId: account.id });
    assert.equal(queued.ok, true);

    const noAuthRun = await queue.runOnce({ executor: { execute: (item) => platforms.executeQueueItem(item).then((result) => {
      if (result.ok) return { ok: true };
      return { ok: false, category: result.error.category || 'permanent', message: result.error.message };
    }) } });
    assert.equal(noAuthRun.ok, true);
    assert.equal(noAuthRun.data.item.status, 'failed');
    assert.equal(noAuthRun.data.item.error_category, 'user_action_required');
    assert.equal(calls.length, 0, 'unauthorized mock session never invokes publish transport');

    const secondId = await makeApproved('threads', 'queued approval fixture');
    const secondAccount = repository.createAccount({ platform: 'threads', label: 'Synthetic Threads account' });
    const secondQueued = await queue.queueDraft({ draftId: secondId, accountId: secondAccount.id });
    assert.equal(secondQueued.ok, true);
    const claim = repository.claimNextQueueItem({ workerId: 'phase10-test' });
    assert.equal(claim.id, secondQueued.data.id);
    const approvalChanged = repository.updateDraftStatus({ id: secondId, fromStatus: 'approved', toStatus: 'cancelled', notes: null, actor: 'fixture', scheduledAt: null });
    assert.equal(approvalChanged.status, 'cancelled');
    const staleApproval = await platforms.executeQueueItem(claim);
    assert.equal(staleApproval.ok, false);
    assert.match(staleApproval.error.message, /approval is no longer valid/);
    repository.failQueueItem({ id: claim.id, category: 'user_action_required', message: staleApproval.error.message });
    assert.equal(calls.length, 0);

    const invalidAccountId = await makeApproved('instagram', 'mismatch fixture');
    const wrongAccount = repository.createAccount({ platform: 'tiktok', label: 'Wrong platform' });
    const wrongQueue = await queue.queueDraft({ draftId: invalidAccountId, accountId: wrongAccount.id });
    assert.equal(wrongQueue.ok, true, 'queue retains historical behavior; execution validates account platform');
    const mismatch = await platforms.executeQueueItem(wrongQueue.data);
    assert.equal(mismatch.ok, false);
    assert.match(mismatch.error.message, /platform does not match/);

    const status = await platforms.status({ platform: 'tiktok', publishId: 'synthetic-id' });
    assert.equal(status.ok, true);
    assert.deepEqual(status.data, { status: 'mock_complete' });
    const capabilities = await platforms.getCapabilities();
    assert.equal(capabilities.data.executionMode, 'mock_only');
    assert.equal(capabilities.data.available, true);
    for (const platform of SUPPORTED_PLATFORMS) assert.equal(capabilities.data.platforms[platform].status, 'unavailable');
    assert.equal(JSON.stringify(capabilities).includes('access_token'), false, 'capability output contains no credential fields');
    assert.equal(JSON.stringify(capabilities).includes('client_secret'), false, 'capability output contains no client secret fields');

    const failingAdapter = createMockPlatformAdapter('facebook', { transport: { publish: async () => { throw new Error('synthetic isolated failure'); } } });
    await failingAdapter.initialize();
    await assert.rejects(() => failingAdapter.publish({ platform: 'facebook', body: 'x' }), /synthetic isolated failure/);
    assert.equal((await adapters.instagram.status({})).status, 'mock_complete', 'one adapter failure does not affect another');
    await Promise.all(SUPPORTED_PLATFORMS.map((platform) => adapters[platform].dispose()));
    console.log('Phase 10 checks passed');
  } finally {
    try { repository?.close(); } catch {}
    try { fs.rmSync(root, { recursive: true, force: true }); } catch {}
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
