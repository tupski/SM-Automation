'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ListingStoreMod = require('../modules/listing-store.js');
const MediaStoreMod = require('../modules/media-store.js');
const WorkspaceMod = require('../modules/ui-workspace.js');

function createMockStorage(initial) {
  const map = new Map(Object.entries(initial || {}));
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
    snapshot() { return new Map(map); }
  };
}

function createBackend(file) {
  return {
    load() {
      try { return { ok: true, items: JSON.parse(fs.readFileSync(file, 'utf8')) }; }
      catch (error) { return error.code === 'ENOENT' ? { ok: true, items: [] } : { ok: false, error: error.message }; }
    },
    save(items) {
      const temp = `${file}.${process.pid}.tmp`;
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(temp, JSON.stringify(items));
        fs.renameSync(temp, file);
        return { ok: true };
      } catch (error) { try { fs.unlinkSync(temp); } catch (_) {} return { ok: false, error: error.message }; }
    }
  };
}

test('SMListingStore rejects writes atomically when persistence fails', () => {
  const storage = { getItem: () => null, setItem() { throw new Error('quota/full'); } };
  const listings = ListingStoreMod.createStore({ storage });
  assert.equal(listings.create({ title: 'Unit', price: 100 }), null);
  assert.equal(listings.getAll().length, 0);
  assert.equal(listings.getPersistenceError(), 'quota/full');
});

test('SMListingStore CRUD and persistence across restarts', () => {
  const storage = createMockStorage();
  const store1 = ListingStoreMod.createStore({ storage });
  assert.equal(store1.validate({ title: '', price: '' }).ok, false);
  const created = store1.create({ title: 'Apartemen Treepark BSD Studio', price: '1.500.000', category: 'Persewaan', location: 'BSD City; Tangerang', desc: 'Full furnished, AC, Wifi', tags: 'apartemen, bsd', platformTarget: 'all', status: 'ready' });
  assert.ok(created.id.startsWith('lst_'));
  assert.equal(created.price, '1500000');
  assert.deepEqual(created.tags, ['apartemen', 'bsd']);
  const store2 = ListingStoreMod.createStore({ storage });
  assert.equal(store2.getAll()[0].title, created.title);
  assert.equal(store2.update(created.id, { price: '1750000', status: 'draft' }).price, '1750000');
  const copy = store2.duplicate(created.id);
  assert.ok(copy && copy.id !== created.id);
  assert.equal(store2.search({ query: 'treepark', status: 'draft' }).length, 2);
  assert.equal(store2.remove(copy.id), true);
});

test('automation rows preserve disk and inline media references', () => {
  const storage = createMockStorage();
  const media = MediaStoreMod.createStore({ storage });
  const listings = ListingStoreMod.createStore({ storage });
  const disk = media.addItem({ name: 'disk.jpg', path: 'C:\\foto\\disk.jpg' });
  const inline = media.addItem({ name: 'inline.jpg', dataUrl: 'data:image/jpeg;base64,AAA' });
  const listing = listings.create({ title: 'Unit', price: '3000', mediaIds: [disk.id, inline.id] });
  const row = listings.toAutomationRow(listing, media);
  assert.equal(row.photos, 'C:\\foto\\disk.jpg');
  assert.equal(row._inlinePhotos.length, 1);
  assert.equal(row._inlinePhotos[0].data, 'data:image/jpeg;base64,AAA');
});

test('Excel importer keeps disk paths containing commas intact', () => {
  const listings = ListingStoreMod.createStore({ storage: createMockStorage() });
  const row = listings.importFromRows([{ title: 'Unit', price: 10, photos: 'C:\\Users\\Smith, John\\foto.jpg;D:\\img\\second.jpg' }])[0];
  assert.deepEqual(row.photoPaths, ['C:\\Users\\Smith, John\\foto.jpg', 'D:\\img\\second.jpg']);
});

test('media metadata and thumbnail survive restart through backend', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-media-'));
  const file = path.join(dir, 'media.json');
  const first = MediaStoreMod.createStore({ storage: createMockStorage(), backend: createBackend(file) });
  const item = first.addItem({ id: 'med_restart_1', name: 'thumb.jpg', thumb: 'data:image/jpeg;base64,QUJD', folder: 'Restart' });
  assert.ok(item);
  const restarted = MediaStoreMod.createStore({ storage: createMockStorage(), backend: createBackend(file) });
  assert.equal(restarted.getById(item.id).folder, 'Restart');
  assert.equal(restarted.getById(item.id).thumb, 'data:image/jpeg;base64,QUJD');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('legacy media migration preserves IDs and listing media references', () => {
  const legacy = [{ id: 'med_legacy', name: 'old.jpg', path: 'C:\\old.jpg', thumb: 'data:image/jpeg;base64,QUJD' }];
  const storage = createMockStorage({ sm_media_library_v1: JSON.stringify(legacy) });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-migrate-'));
  const file = path.join(dir, 'media.json');
  const store = MediaStoreMod.createStore({ storage, backend: createBackend(file) });
  assert.equal(store.getById('med_legacy').id, 'med_legacy');
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).map(x => x.id), ['med_legacy']);
  assert.equal(storage.getItem('sm_media_library_v1'), null);
  const listing = ListingStoreMod.createStore({ storage: createMockStorage() }).create({ title: 'linked', price: 10, mediaIds: ['med_legacy'] });
  assert.deepEqual(listing.mediaIds, ['med_legacy']);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('media persistence errors reject writes without silent data loss', () => {
  const store = MediaStoreMod.createStore({ storage: createMockStorage(), backend: { load: () => ({ ok: true, items: [] }), save: () => ({ ok: false, error: 'quota/full' }) } });
  assert.equal(store.addItem({ name: 'x.jpg' }), null);
  assert.equal(store.getAll().length, 0);
  assert.equal(store.getPersistenceError(), 'quota/full');
});

test('backup restore validation rejects malformed sections before mutation', () => {
  const originalWindow = global.window;
  const listingStorage = createMockStorage();
  const mediaStorage = createMockStorage();
  global.window = {
    SMListingStore: ListingStoreMod.createStore({ storage: listingStorage }),
    SMMediaStore: MediaStoreMod.createStore({ storage: mediaStorage })
  };
  global.window.SMListingStore.create({ title: 'keep', price: 1 });
  const beforeListings = global.window.SMListingStore.exportBackup();
  const beforeMedia = global.window.SMMediaStore.exportBackup();
  const invalid = WorkspaceMod.validateCompleteBackup({ listings: [{ id: 2 }], media: [] });
  assert.equal(invalid.ok, false);
  assert.deepEqual(global.window.SMListingStore.exportBackup().listings, beforeListings.listings);
  assert.deepEqual(global.window.SMMediaStore.exportBackup().media, beforeMedia.media);
  global.window = originalWindow;
});

test('restore decision dialog offers merge, replace, and cancel', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  for (const choice of ['merge', 'replace', 'cancel']) assert.match(html, new RegExp(`data-restore-choice="${choice}"`));
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '..', 'modules', 'ui-workspace.js'), 'utf8'), /Klik OK untuk MENGGABUNGKAN.*Cancel untuk MENGGANTI/);
});

test('media deletion workflow clears listing references for single and bulk deletion', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'modules', 'ui-workspace.js'), 'utf8');
  assert.match(source, /function removeMediaReferences\(ids\)/);
  assert.match(source, /removeMediaReferences\(\[id\]\)/);
  assert.match(source, /removeMediaReferences\(ids\)/);
});

test('index keeps global zoom outside account controls and sidebar rail hides dynamic panels', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'style.css'), 'utf8');
  assert.match(html, /fa-table-cells/);
  assert.doesNotMatch(html, /fa-grid-2/);
  assert.match(css, /#main-sidebar\.sb-collapsed #pf-tools/);
  assert.match(css, /#main-sidebar\.sb-collapsed #fb-groups-bar/);
  assert.match(css, /#main-sidebar\.sb-collapsed #popout-row/);
  assert.match(css, /#main-sidebar\.sb-collapsed #bot-pill/);
  const workspace = fs.readFileSync(path.join(__dirname, '..', 'modules', 'ui-workspace.js'), 'utf8');
  assert.match(workspace, /applySidebarState/);
  assert.ok(html.indexOf('id="zoom-label"') > html.indexOf('id="sb-sec-body-accounts"'));
  assert.match(workspace, /webkitRelativePath/);
  assert.match(workspace, /split\(\/\[\\\\\/\]\/\)/);
});

test('Electron media IPC confines files under userData, prunes deleted image references, and preserves legacy session flags', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  const preload = fs.readFileSync(path.join(__dirname, '..', 'preload.js'), 'utf8');
  assert.match(main, /app\.getPath\('userData'\)/);
  assert.match(main, /path\.relative\(parent, target\)/);
  assert.match(main, /renameSync\(tempMetadata, metadata\)/);
  assert.match(main, /collectMediaFiles\(items\)/);
  assert.match(main, /if \(!retained\.has\(filename\)\)/);
  assert.match(main, /nodeIntegration: true/);
  assert.match(main, /contextIsolation: false/);
  assert.match(main, /webviewTag: true/);
  assert.match(main, /preload: path\.join\(__dirname, 'preload\.js'\)/);
  assert.match(preload, /sm-media-storage:load/);
  assert.match(preload, /sm-media-storage:save/);
});

test('index.html has required IDs and SMWorkspace handlers', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  for (const id of ['main-sidebar', 'main-grid-area', 'grid-container', 'ws-nav', 'ws-nav-browser', 'ws-nav-listings', 'ws-nav-media', 'ws-nav-settings', 'listings-page', 'media-page', 'settings-page', 'listing-modal', 'media-picker-modal', 'new-acc-name', 'excel-file-input', 'post-category', 'post-title', 'post-price', 'post-location', 'post-desc', 'post-photos', 'publish-all-btn', 'stop-all-btn', 'speed-btn-lambat', 'speed-btn-sedang', 'speed-btn-cepat', 'typing-btn-manusia', 'typing-btn-tempel', 'led-panel', 'max-parallel', 'follow-switch', 'report-page', 'inbox-page', 'group-desktop-page']) assert.ok(html.includes(`id="${id}"`), `Missing id ${id}`);
  for (const match of html.matchAll(/SMWorkspace\.([a-zA-Z0-9_]+)\s*\(/g)) assert.equal(typeof WorkspaceMod[match[1]], 'function', `Missing SMWorkspace.${match[1]}`);
});
