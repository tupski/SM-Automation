'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ListingStoreMod = require('../modules/listing-store.js');
const MediaStoreMod = require('../modules/media-store.js');
const WorkspaceMod = require('../modules/ui-workspace.js');

function storage() {
  const values = new Map();
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); }
  };
}

function workspaceFixture() {
  const oldWindow = global.window;
  const oldLocalStorage = global.localStorage;
  const oldAlert = global.alert;
  const oldConfirm = global.confirm;
  const prefs = storage();
  const listings = ListingStoreMod.createStore({ storage: storage() });
  const media = MediaStoreMod.createStore({ storage: storage() });
  listings.create({ id: 'lst_keep', title: 'Keep', price: 10 });
  media.addItem({ id: 'med_keep', name: 'keep.jpg' });
  global.window = { SMListingStore: listings, SMMediaStore: media };
  global.localStorage = prefs;
  global.alert = () => {};
  global.confirm = () => { throw new Error('Legacy confirm path must not run.'); };
  const event = data => ({ target: { files: [{ async text() { return JSON.stringify(data); } }], value: 'selected.json' } });
  return {
    listings, media, prefs, event,
    restore() { global.window = oldWindow; global.localStorage = oldLocalStorage; global.alert = oldAlert; global.confirm = oldConfirm; }
  };
}

test('cancel restore aborts without changing listings, media, or settings', async () => {
  const f = workspaceFixture();
  const listingBefore = f.listings.exportBackup();
  const mediaBefore = f.media.exportBackup();
  f.prefs.setItem('sm_zoom', '1.2');
  await WorkspaceMod.importAllBackup(f.event({ listings: [], media: [], settings: { sm_zoom: '1.8' } }), () => 'cancel');
  assert.deepEqual(f.listings.exportBackup().listings, listingBefore.listings);
  assert.deepEqual(f.media.exportBackup().media, mediaBefore.media);
  assert.equal(f.prefs.getItem('sm_zoom'), '1.2');
  f.restore();
});

test('merge restore combines records and restores settings', async () => {
  const f = workspaceFixture();
  await WorkspaceMod.importAllBackup(f.event({ version: 1, listings: [{ id: 'lst_new', title: 'New', price: 20 }], media: [{ id: 'med_new', name: 'new.jpg' }], settings: { sm_zoom: '1.4' } }), () => 'merge');
  assert.deepEqual(f.listings.getAll().map(item => item.id).sort(), ['lst_keep', 'lst_new']);
  assert.deepEqual(f.media.getAll().map(item => item.id).sort(), ['med_keep', 'med_new']);
  assert.equal(f.prefs.getItem('sm_zoom'), '1.4');
  f.restore();
});

test('replace restore replaces records and restores settings', async () => {
  const f = workspaceFixture();
  await WorkspaceMod.importAllBackup(f.event({ version: 1, listings: [{ id: 'lst_replace', title: 'Replace', price: 30 }], media: [{ id: 'med_replace', name: 'replace.jpg' }], settings: { sm_speed_mode: 'cepat' } }), () => 'replace');
  assert.deepEqual(f.listings.getAll().map(item => item.id), ['lst_replace']);
  assert.deepEqual(f.media.getAll().map(item => item.id), ['med_replace']);
  assert.equal(f.prefs.getItem('sm_speed_mode'), 'cepat');
  f.restore();
});

test('invalid backup changes no stores', async () => {
  const f = workspaceFixture();
  const listingsBefore = f.listings.exportBackup();
  const mediaBefore = f.media.exportBackup();
  await WorkspaceMod.importAllBackup(f.event({ listings: [{ id: 33 }], media: [] }), () => 'replace');
  assert.deepEqual(f.listings.exportBackup().listings, listingsBefore.listings);
  assert.deepEqual(f.media.exportBackup().media, mediaBefore.media);
  f.restore();
});

test('restore rolls back earlier store if a later store write fails', async () => {
  const f = workspaceFixture();
  const originalImport = f.listings.importBackup;
  f.listings.importBackup = () => ({ ok: false, error: 'listing write failed' });
  const mediaBefore = f.media.exportBackup().media.map(({ updatedAt, ...item }) => item);
  await WorkspaceMod.importAllBackup(f.event({ media: [{ id: 'med_partial', name: 'partial.jpg' }], listings: [{ id: 'lst_partial', title: 'Partial', price: 1 }] }), () => 'replace');
  assert.deepEqual(f.media.exportBackup().media.map(({ updatedAt, ...item }) => item), mediaBefore);
  f.listings.importBackup = originalImport;
  f.restore();
});

test('media deletion and scan naming logic remain present in workspace', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'modules', 'ui-workspace.js'), 'utf8');
  assert.match(source, /function removeMediaReferences\(ids\)/);
  assert.match(source, /removeMediaReferences\(\[id\]\)/);
  assert.match(source, /removeMediaReferences\(ids\)/);
  assert.match(source, /webkitRelativePath/);
});
