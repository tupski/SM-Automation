'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const MediaStore = require('../modules/media-store.js');
const ListingStore = require('../modules/listing-store.js');

test('Marketplace queue calls photo loader for inline-only and disk-backed rows', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  assert.match(app, /job\.row && \(job\.row\.photos \|\| \(Array\.isArray\(job\.row\._inlinePhotos\) && job\.row\._inlinePhotos\.length\)\)/);
  assert.match(app, /const data = await loadRowPhotos\(job\.row\)/);
  assert.match(app, /let photos = ctx\.manualPhotos/);
});

test('media backup excludes cached image payloads and documents media re-entry', () => {
  const store = MediaStore.createStore({ storage: null, backend: { load: () => ({ ok: true, items: [] }), save: () => ({ ok: true }) } });
  store.addItem({ id: 'med_backup_1', name: 'image.jpg', path: 'C:\\image.jpg', thumb: 'data:image/jpeg;base64,QUJD', dataUrl: 'data:image/png;base64,REVG' });
  const backup = store.exportBackup();
  assert.equal(backup.mediaPayloadsExcluded, true);
  assert.match(backup.restoreNote, /reselect media/i);
  assert.equal(Object.hasOwn(backup.media[0], 'thumb'), false);
  assert.equal(Object.hasOwn(backup.media[0], 'dataUrl'), false);
});

test('media backend persists metadata and image payload references without base64 image values', () => {
  let saved;
  const backend = {
    load: () => ({ ok: true, items: [] }),
    save(items) { saved = items; return { ok: true }; }
  };
  const store = MediaStore.createStore({ storage: null, backend });
  const item = store.addItem({ id: 'med_diskcache_1', name: 'image.jpg', thumb: 'data:image/jpeg;base64,QUJD', dataUrl: 'data:image/png;base64,REVG' });
  assert.ok(item);
  assert.match(saved[0].thumb, /^media-cache:med_diskcache_1-thumb\.jpg:/);
  assert.match(saved[0].dataUrl, /^media-cache:med_diskcache_1-full\.png:/);
  assert.doesNotMatch(JSON.stringify(saved), /data:image\//);
  assert.match(store.getById(item.id).thumb, /^data:image\/jpeg;base64,/);
});

test('media reference cleanup updates all listings atomically', () => {
  let writes = 0;
  const storage = {
    value: JSON.stringify([
      { id: 'lst_1', title: 'One', price: '1', mediaIds: ['med_1', 'med_keep'] },
      { id: 'lst_2', title: 'Two', price: '2', mediaIds: ['med_1'] }
    ]),
    getItem() { return this.value; },
    setItem(value) { writes += 1; if (writes === 1) throw new Error('write failed'); this.value = value; }
  };
  const store = ListingStore.createStore({ storage });
  const before = store.getAll();
  const result = store.updateMediaReferences(['lst_1', 'lst_2'], ['med_1']);
  assert.equal(result.ok, false);
  assert.deepEqual(store.getAll().map(item => item.mediaIds), before.map(item => item.mediaIds));
});

test('listing snapshot rollback and backup validation API available', () => {
  const store = ListingStore.createStore({ storage: { getItem: () => null, setItem() {} } });
  assert.equal(typeof store.snapshot, 'function');
  assert.equal(typeof store.restoreSnapshot, 'function');
  assert.equal(typeof MediaStore.createStore({ storage: null, backend: { load: () => ({ ok: true, items: [] }), save: () => ({ ok: true }) } }).validateBackup, 'function');
});

test('collapsed dynamic panels are hidden on collapse and when injected later', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'modules', 'ui-workspace.js'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'style.css'), 'utf8');
  for (const id of ['pf-tools', 'fb-groups-bar', 'popout-row', 'bot-pill']) assert.match(css, new RegExp(`#main-sidebar\\.sb-collapsed #${id}`));
  assert.match(source, /\['pf-tools', 'fb-groups-bar', 'popout-row', 'bot-pill', 'platform-tabs'\]/);
  assert.match(source, /applySidebarState/);
});

test('collapsed sidebar keeps nav hit areas constrained and destinations reachable', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'style.css'), 'utf8');
  assert.match(css, /#main-sidebar\.sb-collapsed\s*\{[^}]*min-width:\s*64px;[^}]*max-width:\s*64px;[^}]*overflow-x:\s*hidden;/s);
  assert.match(css, /#main-sidebar\.sb-collapsed #ws-nav button\s*\{[^}]*width:\s*100%;[^}]*min-width:\s*0;[^}]*min-height:\s*44px;/s);
  for (const view of ['browser', 'listings', 'media', 'settings']) {
    const button = html.match(new RegExp(`<button id="ws-nav-${view}"[^>]*>`));
    assert.ok(button, `Missing workspace nav button ${view}`);
    if (view === 'settings') assert.match(button[0], /Pengaturan/);
    else assert.match(button[0], /aria-label=/, `Missing accessible nav name for ${view}`);
    assert.match(button[0], new RegExp(`onclick="SMWorkspace\\.setWorkspaceView\\('${view}'\\)"`), `Missing destination for ${view}`);
  }
});

test('restore validates malformed media fields before mutation', () => {
  const oldWindow = global.window;
  const store = MediaStore.createStore({ storage: null, backend: { load: () => ({ ok: true, items: [] }), save: () => ({ ok: true }) } });
  global.window = { SMListingStore: ListingStore.createStore({ storage: null }), SMMediaStore: store };
  const invalid = store.validateBackup({ media: [{ id: 'med_bad', thumb: { unexpected: true } }] });
  assert.equal(invalid.ok, false);
  global.window = oldWindow;
});
