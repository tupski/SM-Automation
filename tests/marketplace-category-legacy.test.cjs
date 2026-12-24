'use strict';

// Regression: FB mobile category row is label "Kategori" + a "Pilih" div/span
// (often outside the title/price <form>), not a labelled category control.
// The strict inline resolver reported candidates=0 and the queue stalled in
// WAITING_CATEGORY_CONTROL. The legacy main-branch flow clicked "Pilih" to
// open the "Ubah Kategori" page; that fallback must run before giving up.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const app = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');

function sourceBetween(start, end) {
  const first = app.indexOf(start);
  const last = app.indexOf(end, first);
  assert.ok(first >= 0 && last > first, start);
  return app.slice(first, last);
}

function makePage(pilihRows, options = {}) {
  const clicks = [];
  class Event { constructor(type) { this.type = type; } }
  const form = { querySelectorAll: () => [] };
  const field = (id, tagName, type, value) => ({
    id, name: '', tagName, type, value, placeholder: '', labels: [], form,
    readOnly: false, parentElement: null,
    getAttribute: () => null,
    matches: () => false,
    closest: () => null,
    getBoundingClientRect: () => ({ width: 100, height: 20 })
  });
  const fields = [
    field('title', 'INPUT', 'text', options.titleValue ?? 'Sewa apartemen'),
    field('price', 'INPUT', 'text', '150000'),
    field('description', 'TEXTAREA', 'textarea', 'Deskripsi')
  ];
  const pilihEls = pilihRows.map(entry => {
    const rowText = typeof entry === 'string' ? entry : entry.row;
    const elText = typeof entry === 'string' ? 'Pilih' : entry.text;
    const row = {
      textContent: rowText, parentElement: null,
      focus() {},
      dispatchEvent(event) { if (event.type === 'click') clicks.push('row:' + rowText); }
    };
    return {
      tagName: 'DIV', innerText: elText, textContent: elText, parentElement: row,
      getAttribute: () => null,
      matches: () => false,
      closest: () => null,
      contains: () => false,
      focus() {},
      getBoundingClientRect: () => ({ width: 60, height: 20 }),
      dispatchEvent(event) { if (event.type === 'click') clicks.push('pilih:' + rowText); }
    };
  });
  const window = { location: { pathname: '/marketplace/create', href: 'https://m.facebook.com/marketplace/create' } };
  if (options.photoVerified !== false) window.__marketplacePhoto = { phase: 'verified' };
  const document = {
    querySelector: () => null,
    getElementById: () => null,
    querySelectorAll(selector) {
      if (selector === 'input, textarea') return fields;
      if (selector === 'div, span, button, a, [role="button"]') return pilihEls;
      return [];
    }
  };
  const page = vm.createContext({
    window, document, Event, PointerEvent: Event, MouseEvent: Event, console,
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    getComputedStyle: () => ({ visibility: 'visible', display: 'block' })
  });
  return { page, window, clicks };
}

function makeFillScript() {
  const host = vm.createContext({ console });
  const helpers =
    sourceBetween('    function marketplaceControl(', '    function buildCenterScript(') +
    sourceBetween('    function resolvePhotoTarget(', '    function buildPhotoCdpPrepareScript(') +
    sourceBetween('    function buildFillScript(', '    // Selesaikan kolom listing');
  const buildFillScript = vm.runInContext(helpers + '\nbuildFillScript', host);
  return buildFillScript(
    { categoryTarget: 'Persewaan', location: '', price: '150000', title: 'Sewa apartemen', desc: 'Deskripsi', photoCount: 5 },
    false, true);
}

test('legacy Pilih row next to Kategori label is clicked instead of stalling', () => {
  const { page, window, clicks } = makePage(['Kategori Pilih', 'Kondisi Pilih']);
  const script = makeFillScript();
  const first = vm.runInContext(script, page);
  assert.equal(first.status, 'CATEGORY_CLICKED');
  assert.deepEqual(clicks, ['pilih:Kategori Pilih', 'row:Kategori Pilih']);
  // The dedicated "Ubah Kategori" page handler must still be allowed to
  // click the target option, so the legacy click must not consume its flag.
  assert.ok(!window.__categoryClickAttempted);
  // Immediate re-run waits for the page transition instead of clicking again.
  const second = vm.runInContext(script, page);
  assert.equal(second, 'WAITING_CATEGORY_RETURN');
  assert.equal(clicks.length, 2);
});

test('single Pilih element without category label still falls back (main behavior)', () => {
  const { page, clicks } = makePage(['Pilih']);
  const result = vm.runInContext(makeFillScript(), page);
  assert.equal(result.status, 'CATEGORY_CLICKED');
  assert.deepEqual(clicks, ['pilih:Pilih', 'row:Pilih']);
});

test('ambiguous Pilih elements stay fail-closed', () => {
  const { page, clicks } = makePage(['Kondisi Pilih', 'Lokasi Pilih']);
  const result = vm.runInContext(makeFillScript(), page);
  assert.equal(result.status, 'WAITING_CATEGORY_CONTROL');
  assert.equal(result.categoryDiagnostic.reason, 'missing');
  assert.deepEqual(clicks, []);
});

test('photos upload first, before typing/category/location (main order)', () => {
  const { page } = makePage(['Kategori Pilih'], { photoVerified: false, titleValue: '' });
  const result = vm.runInContext(makeFillScript(), page);
  assert.equal(result, 'NEED_PHOTOS');
});

test('after dedicated selection, selected value in category row verifies', () => {
  const { page, window } = makePage([{ text: 'Persewaan', row: 'Kategori Persewaan' }]);
  window.__categoryClickAttempted = true;
  const result = vm.runInContext(makeFillScript(), page);
  assert.equal(result.status, 'CATEGORY_LEGACY_VERIFIED');
});

test('after dedicated selection, Pilih gone verifies instead of timing out', () => {
  const { page, window } = makePage([]);
  window.__categoryClickAttempted = true;
  const result = vm.runInContext(makeFillScript(), page);
  assert.equal(result.status, 'CATEGORY_LEGACY_VERIFIED');
});
