'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const MediaStore = require('../modules/media-store.js');

function fakeStorage(value) {
  let stored = value;
  return {
    getItem() { return stored; },
    setItem(_key, next) { stored = String(next); },
    removeItem() { stored = null; },
    peek() { return stored; }
  };
}

test('legacy data remains until migration save succeeds', () => {
  const legacy = [{ id: 'med_keep_old', name: 'legacy.jpg', thumb: 'data:image/jpeg;base64,QUJD' }];
  const storage = fakeStorage(JSON.stringify(legacy));
  let persisted = [];
  let fail = true;
  const backend = {
    load: () => ({ ok: true, items: [] }),
    save(items) {
      if (fail) return { ok: false, error: 'disk full' };
      persisted = items;
      return { ok: true };
    }
  };
  const store = MediaStore.createStore({ storage, backend });
  assert.equal(store.getById('med_keep_old').id, 'med_keep_old');
  assert.ok(storage.peek(), 'old value remains when persistence fails');
  fail = false;
  assert.equal(store.save(), true);
  storage.removeItem();
  assert.equal(storage.peek(), null);
  assert.equal(persisted[0].id, 'med_keep_old');
  assert.doesNotMatch(JSON.stringify(persisted), /data:image\//);
});

test('legacy inline image data round-trips through controlled cache references', () => {
  const storage = fakeStorage(JSON.stringify([{ id: 'med_inline_old', name: 'inline.jpg', dataUrl: 'data:image/png;base64,QUJD' }]));
  let persisted;
  const backend = {
    load: () => ({ ok: true, items: [] }),
    save(items) { persisted = items; return { ok: true }; }
  };
  const store = MediaStore.createStore({ storage, backend });
  assert.equal(store.getById('med_inline_old').dataUrl, 'data:image/png;base64,QUJD');
  assert.match(persisted[0].dataUrl, /^media-cache:med_inline_old-full\.png:/);
  assert.doesNotMatch(JSON.stringify(persisted), /data:image\//);
});