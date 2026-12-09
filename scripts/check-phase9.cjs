const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createDataRepository } = require('../src/shared/data-repository.cjs');
const { createAppServices } = require('../src/shared/app-services.cjs');
const { createApprovalServices } = require('../src/shared/approval-services.cjs');
const { createQueueServices, createMockExecutor } = require('../src/shared/queue-services.cjs');
const { createSchedulerServices, normalizeSettings, normalizeInstant } = require('../src/shared/scheduler-services.cjs');

async function run() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'phase9-'));
  const databasePath = path.join(root, 'app.sqlite');
  let now = Date.parse('2026-03-01T00:00:00.000Z');
  const clock = () => now;
  const timers = new Map();
  let timerId = 0;
  const timerHost = {
    setTimeout(callback, delay) { const id = ++timerId; timers.set(id, { callback, delay }); return id; },
    clearTimeout(id) { timers.delete(id); }
  };
  let repository = createDataRepository({ DatabaseSync, databasePath, clock: () => new Date(now).toISOString() });
  try {
    const content = createAppServices({ repository, secureStorageAvailable: true });
    const approval = createApprovalServices({ repository });
    const queue = createQueueServices({ repository, executor: createMockExecutor(), clock: () => new Date(now).toISOString(), workerId: 'phase9-worker' });
    const scheduler = createSchedulerServices({ repository, queue, clock, timerHost, workerId: 'phase9-main' });
    scheduler.start();
    const listing = repository.createListing({ title: 'Scheduler fixture', price: '1', description: 'synthetic' });
    async function approvedDraft(body, platform = 'facebook') {
      const created = await content.saveContentDraft({ listingId: listing.id, platform, body });
      assert.equal(created.ok, true);
      await approval.submitForApproval({ id: created.data.id });
      const approved = await approval.approveDraft({ id: created.data.id });
      assert.equal(approved.data.status, 'approved');
      return approved.data;
    }

    assert.deepEqual(normalizeSettings({ enabled: false, intervalMs: 250, timeZone: 'Asia/Jakarta', concurrency: 1 }), { enabled: false, intervalMs: 250, timeZone: 'Asia/Jakarta', concurrency: 1 });
    assert.throws(() => normalizeSettings({ enabled: true, intervalMs: 100, timeZone: 'UTC', concurrency: 1 }), /intervalMs/);
    assert.throws(() => normalizeSettings({ enabled: true, intervalMs: 1000, timeZone: 'Not/AZone', concurrency: 1 }), /IANA time zone/);
    assert.equal(normalizeInstant('2026-03-01T07:00:00+07:00'), '2026-03-01T00:00:00.000Z');
    assert.throws(() => normalizeInstant('2026-03-01T07:00'), /explicit offset/);

    const future = await approvedDraft('future scheduled');
    const scheduleFuture = await scheduler.scheduleDraft({ id: future.id, scheduledAt: '2026-03-02T00:00:00Z', timeZone: 'Asia/Jakarta' });
    assert.equal(scheduleFuture.ok, true);
    assert.equal(scheduleFuture.data.status, 'scheduled');
    assert.equal(repository.getSetting('scheduler.time_zones')[future.id].timeZone, 'Asia/Jakarta');
    const futureTick = await scheduler.tick();
    assert.equal(futureTick.data.enqueued, 0, 'future drafts stay out of queue');
    assert.equal(repository.listQueueItems({}).length, 0);

    const due = await approvedDraft('due scheduled', 'instagram');
    await scheduler.scheduleDraft({ id: due.id, scheduledAt: '2026-03-01T00:00:00Z', timeZone: 'UTC' });
    const dueTick = await scheduler.tick();
    assert.equal(dueTick.ok, true);
    assert.equal(dueTick.data.enqueued, 1);
    let dueItem = repository.listQueueItems({}).find((item) => item.draft_id === due.id);
    assert.ok(dueItem);
    assert.equal(dueItem.status, 'pending');
    assert.equal(dueItem.scheduled_at, '2026-03-01T00:00:00.000Z');
    const secondDueTick = await scheduler.tick();
    assert.equal(secondDueTick.data.enqueued, 0, 'repeated tick does not duplicate queue entry');
    assert.equal(repository.listQueueItems({}).filter((item) => item.draft_id === due.id).length, 1);

    await queue.setGlobalPause({ paused: true });
    const pausedDraft = await approvedDraft('due during pause', 'threads');
    await scheduler.scheduleDraft({ id: pausedDraft.id, scheduledAt: '2026-03-01T00:00:00Z', timeZone: 'UTC' });
    const pausedTick = await scheduler.tick();
    assert.equal(pausedTick.data.enqueued, 0, 'global queue pause blocks scheduler transfer');
    await queue.setGlobalPause({ paused: false });
    assert.equal((await scheduler.tick()).data.enqueued, 1);

    const rescheduled = await scheduler.rescheduleDraft({ id: future.id, scheduledAt: '2026-03-03T05:00:00Z', timeZone: 'America/New_York' });
    assert.equal(rescheduled.ok, true);
    assert.equal(repository.getDraft(future.id).scheduled_at, '2026-03-03T05:00:00.000Z');
    assert.equal((await scheduler.listUpcoming({})).data.find((item) => item.id === future.id).time_zone, 'America/New_York');
    const cancelled = await scheduler.cancelSchedule({ id: future.id });
    assert.equal(cancelled.ok, true);
    assert.equal(repository.getDraft(future.id).status, 'cancelled');
    assert.equal((await scheduler.listUpcoming({})).data.some((item) => item.id === future.id), false);

    const pausedItemDraft = await approvedDraft('paused scheduled queue item', 'tiktok');
    await scheduler.scheduleDraft({ id: pausedItemDraft.id, scheduledAt: '2026-03-01T00:00:00Z', timeZone: 'UTC' });
    await scheduler.tick();
    const pausedItem = repository.listQueueItems({}).find((item) => item.draft_id === pausedItemDraft.id);
    await queue.pauseItem({ id: pausedItem.id });
    const laterSchedule = await scheduler.rescheduleDraft({ id: pausedItemDraft.id, scheduledAt: '2026-03-04T00:00:00Z', timeZone: 'UTC' });
    assert.equal(laterSchedule.ok, true);
    assert.equal(repository.getQueueItem(pausedItem.id).ready_at, '2026-03-04T00:00:00.000Z');
    await scheduler.cancelSchedule({ id: pausedItemDraft.id });
    assert.equal(repository.getQueueItem(pausedItem.id).status, 'cancelled');

    const beforeRestart = await approvedDraft('restart due', 'facebook');
    await scheduler.scheduleDraft({ id: beforeRestart.id, scheduledAt: '2026-03-01T00:00:00Z', timeZone: 'UTC' });
    const processingDraft = await approvedDraft('interrupted queue item', 'facebook');
    const processingItem = repository.enqueueDraft({ draftId: processingDraft.id });
    for (const item of repository.listQueueItems({ statuses: ['pending'] })) {
      if (item.id !== processingItem.id) repository.setQueueItemStatus({ id: item.id, status: 'paused', expectedStatus: 'pending' });
    }
    const claimedInterrupted = repository.claimNextQueueItem({ workerId: 'crashed-worker' });
    assert.equal(claimedInterrupted.id, processingItem.id);
    assert.equal(repository.getQueueItem(processingItem.id).status, 'processing');
    const idsBefore = repository.listQueueItems({}).map((item) => item.id).sort();
    scheduler.stop();
    repository.close();
    repository = createDataRepository({ DatabaseSync, databasePath, clock: () => new Date(now).toISOString() });
    const restartedQueue = createQueueServices({ repository, executor: createMockExecutor(), clock: () => new Date(now).toISOString(), workerId: 'restart-worker' });
    const restartedScheduler = createSchedulerServices({ repository, queue: restartedQueue, clock, timerHost, workerId: 'restart-main' });
    restartedScheduler.start();
    const restartTick = await restartedScheduler.tick();
    assert.equal(restartTick.ok, true);
    assert.equal(repository.getQueueItem(processingItem.id).status, 'pending', 'stale processing item recovers on restart');
    assert.ok(repository.listQueueEvents(processingItem.id).some((event) => event.event === 'stale_recovered'));
    const afterRestartTick = await restartedScheduler.tick();
    assert.equal(afterRestartTick.data.enqueued, 0, 'restart recovery does not duplicate existing queue rows');
    const idsAfter = repository.listQueueItems({}).map((item) => item.id);
    assert.ok(idsBefore.every((id) => idsAfter.includes(id)), 'restart recovery preserves all existing queue IDs');
    assert.equal(idsAfter.length, idsBefore.length + 1, 'one due schedule transfers exactly once after restart');
    assert.equal(repository.listQueueItems({}).filter((item) => item.draft_id === beforeRestart.id).length, 1, 'restart due schedule creates one queue item');
    assert.equal(timers.size, 1, 'one main-process timer armed');
    const timer = [...timers.values()][0];
    assert.equal(timer.delay, 1000);
    await restartedScheduler.setSettings({ enabled: false, intervalMs: 1000, timeZone: 'UTC', concurrency: 1 });
    assert.equal(timers.size, 0, 'disable clears scheduler timer');
    restartedScheduler.stop();

    console.log('Phase 9 checks passed');
  } finally {
    try { repository.close(); } catch {}
    try { fs.rmSync(root, { recursive: true, force: true }); } catch {}
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
