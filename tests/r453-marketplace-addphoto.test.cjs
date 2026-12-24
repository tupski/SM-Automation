'use strict';
// R-45.3-T3: regresi alur tambah-foto Marketplace (skenario A-I).
// Perbaikan yang diuji: asosiasi input berkas level-halaman (portal) saat area
// longgar (dialog/form/parentElement) dengan kriteria ketat + fail-close ambigu,
// guard klik gerbang saat dialog terbuka, rekonsiliasi assoc 'portal' pada probe,
// ID probe stabil, ringkasan kontrol terbatas, dan log transisi antar-probe.
// Harness: skrip asli app.js (marketplaceControl/resolvePhotoTarget/probe/
// readiness) dijalankan di konteks vm halaman tiruan; jam virtual membuat
// batas 20 detik deterministik & cepat. Tanpa cookie/kredensial/HTML.
const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const app = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');

const controlSource = app.slice(
  app.indexOf('    function marketplaceControl('),
  app.indexOf('    function buildCenterScript(')
);
const centerSource = app.slice(
  app.indexOf('    function buildCenterScript('),
  app.indexOf('    function logPhoto(')
);
const photoSource = app.slice(
  app.indexOf('    function resolvePhotoTarget('),
  app.indexOf('    // ===== SKRIP DI DALAM HALAMAN')
);
const probeSource = app.slice(
  app.indexOf('    function buildPhotoReadinessProbeScript('),
  app.indexOf('    // R-45: tunggu')
);
const readinessSource = app.slice(
  app.indexOf('    async function ensureMarketplacePhotoReadiness('),
  app.indexOf('    async function startMarketplacePhotoUpload(')
);

const BOOTSTRAP = controlSource + '\n' + photoSource + '\n' + probeSource + '\n' + readinessSource + `
  var __testHost = { ensure: (wv, photos, sp, log) => ensureMarketplacePhotoReadiness(wv, photos, sp, log) };
`;
const BOOTSTRAP_REAL_CENTER = BOOTSTRAP + '\n' + centerSource;

const PHOTOS = count => Array.from({ length: count }, () => ({ name: 'f.png', data: 'data:image/png;base64,AA==' }));
const LOGS = [];
const resetLogs = () => { LOGS.length = 0; };
const makeLogger = tag => msg => LOGS.push(`${tag}: ${msg}`);

// Input berkas tiruan; dialog/form adalah objek saudara untuk jalur
// diskualifikasi portal (dialog lain / form login-password).
function makeFileInput({ id = 'composer-photo-input', name = '', accept = 'image/*', multiple = true, disabled = false, files = [], isConnected = true, dialog = null, form = null } = {}) {
  const attrs = {};
  const input = {
    type: 'file', id, name, accept, multiple, disabled, files, isConnected,
    matches: selector => (selector === ':disabled' ? !!input.disabled : false),
    getClientRects: () => [1],
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }),
    getAttribute: key => (key in attrs ? attrs[key] : null),
    setAttribute: (key, value) => { attrs[key] = String(value); },
    removeAttribute: key => { delete attrs[key]; },
    closest: selector => {
      if (selector === 'form') return form;
      if (selector.includes('role="dialog"')) return dialog;
      return null;
    },
    addEventListener() {},
    dispatchEvent: () => true,
    // parentElement terpisah dari leluhur kontrol: jalur leluhur melihat 0,
    // sehingga asosiasi hanya lewat jalur portal (atau diskualifikasi).
    parentElement: { tagName: 'BODY', parentElement: null, querySelectorAll: () => [] }
  };
  return input;
}

// Kontrol tombol foto. dialog/form = wadah longgar; bila keduanya null,
// area = control.parentElement (fallback longgar R-45.2). spanChild = anak
// bersarang untuk skenario F (struktur span di dalam root kontrol).
function makePhotoControl({ text = 'Tambahkan foto', tag = 'BUTTON', role = null, rect = { left: 0, top: 0, width: 200, height: 40 }, dialog = null, form = null, spanChild = null } = {}) {
  const controlParent = { tagName: 'DIV', isConnected: true, parentElement: dialog || form, querySelectorAll: () => [] };
  const control = {
    tagName: tag, innerText: text, textContent: text,
    getAttribute: key => (key === 'role' ? role : null),
    getBoundingClientRect: () => rect,
    contains: other => other === spanChild,
    matches: () => false,
    isConnected: true,
    closest: selector => {
      if (selector.includes('data-marketplace-photo-area') || selector.includes('fieldset') || selector.includes('role="group"')) return null;
      if (selector.includes('[hidden]') || selector.includes('inert') || selector.includes('aria-hidden') || selector.includes('aria-disabled')) return null;
      if (selector === 'label') return null;
      if (selector.includes('role="dialog"') && selector.includes('form')) return dialog || form || null;
      if (selector.includes('role="dialog"')) return dialog;
      if (selector === 'form') return form;
      return null;
    },
    querySelectorAll: selector => (selector === 'input[type="file"]' ? [] : []),
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => true,
    scrollIntoView() {},
    parentElement: controlParent
  };
  if (spanChild) spanChild.parentElement = control;
  return control;
}

// Halaman tiruan; census/controlVisible menerima state { clicked, evalCount }
// agar kemunculan input/kontrol dapat ditentukan per skenario.
function makePageBox({ controlVisible = null, census = null, controlText, controlTag, controlRole, controlRect, spanChild = null, elementFromPoint = null, dialog = null, form = null } = {}) {
  const state = { clicked: 0, evalCount: 0 };
  const control = makePhotoControl({ text: controlText, tag: controlTag, role: controlRole, rect: controlRect, dialog, form, spanChild });
  const visible = controlVisible || (() => true);
  const inputs = census || (() => []);
  const doc = {
    querySelectorAll: selector => {
      if (selector.startsWith('button, [role="button"]')) return visible(state) ? [control] : [];
      if (selector === 'input[type="file"]') return inputs(state);
      if (selector === '[data-sm-photo-target]') return inputs(state).filter(i => i.getAttribute('data-sm-photo-target') === '1');
      return [];
    },
    querySelector: selector => (selector === 'input[type="file"]' ? inputs(state)[0] || null : null),
    getElementById: () => null,
    ...(elementFromPoint ? { elementFromPoint: () => elementFromPoint } : {})
  };
  const windowObj = {};
  const ctx = vm.createContext({
    document: doc, window: windowObj,
    getComputedStyle: () => ({ visibility: 'visible' }),
    Event: class { constructor(type) { this.type = type; } },
    DataTransfer: class { constructor() { const files = []; this.items = { add: f => files.push(f) }; this.files = files; } },
    DragEvent: class {},
    HTMLInputElement: { prototype: {} },
    File: require('node:buffer').File,
    atob
  });
  return {
    evalScript: script => { state.evalCount++; return vm.runInContext(script, ctx); },
    state, window: windowObj, control, document: doc
  };
}

// Penanda urutan skrip: probe / prepare (penanda data-sm-photo-target) /
// center nyata / inject (pemasangan fase armed) / evaluasi lain.
const tagScript = script =>
  script.includes('__smProbeReg') ? 'probe'
    : script.includes('data-sm-photo-target') ? 'prepare'
    : script.includes('marketplaceCenterInPage') ? 'center-real'
    : script.includes('__marketplacePhoto') ? 'inject'
    : 'eval';

// Host dengan jam virtual: Date.now() maju hanya lewat setTimeout palsu,
// sehingga batas 20 detik readiness berjalan dalam belasan iterasi millisik.
function makeHost(pageBox, { realCenter = false } = {}) {
  let clock = 100000;
  const events = [];
  const points = [];
  const contextObj = {
    Date: { now: () => clock },
    setTimeout: (fn, ms) => { clock += ms || 0; fn(); },
    clearTimeout() {},
    realClickWebview: (_wv, point) => { pageBox.state.clicked++; points.push(point); events.push('click'); return true; },
    uploadPhotosViaCdp: async () => { events.push('cdp'); return null; },
    safeExec: async (_wv, script) => {
      try {
        events.push(tagScript(script));
        return pageBox.evalScript(script);
      } catch (error) { return null; }
    }
  };
  if (!realCenter) contextObj.buildCenterScript = () => { events.push('center'); return '({ x: 1, y: 1 })'; };
  const host = vm.createContext(contextObj);
  vm.runInContext(realCenter ? BOOTSTRAP_REAL_CENTER : BOOTSTRAP, host);
  return {
    host, events, points,
    clicks: () => events.filter(event => event === 'click').length
  };
}

function runProbe(pageBox, fixtureHost, count = 1) {
  const script = vm.runInContext(`buildPhotoReadinessProbeScript(${count})`, fixtureHost);
  return pageBox.evalScript(script);
}

async function runEnsure(fixtureHost, tag, count = 1) {
  const ensure = vm.runInContext('__testHost.ensure', fixtureHost);
  return ensure({}, PHOTOS(count), { mult: 1 }, makeLogger(tag));
}

const failDetail = result => `hasil=${JSON.stringify(result)}\nlog:\n${LOGS.join('\n')}`;

test('named photo popup opens once and uses one armed upload click', async () => {
  const page = makePageBox();
  const dialog = {
    getBoundingClientRect: () => ({ width: 100, height: 100 }),
    getAttribute: name => name === 'aria-label' ? 'Tambahkan Foto' : null,
    closest: () => null, isConnected: true,
    querySelectorAll: selector => selector.startsWith('button') ? [upload] : []
  };
  const upload = makePhotoControl({ text: 'Unggah Foto', dialog });
  const query = page.document.querySelectorAll;
  page.document.querySelectorAll = selector => selector === 'dialog, [role="dialog"]' && page.state.clicked ? [dialog] : query(selector);
  const fixture = makeHost(page);
  const result = await runEnsure(fixture.host, 'named-popup');
  assert.equal(result.ok, true, failDetail(result));
  assert.equal(fixture.clicks(), 2);
  assert.equal(page.window.__marketplacePhoto.control, upload);
  assert.equal(page.window.__marketplacePhoto.phase, 'armed');
});

test('named photo popup scopes upload resolution and blocks missing controls', () => {
  const page = makePageBox();
  const dialog = {
    getBoundingClientRect: () => ({ width: 100, height: 100 }),
    getAttribute: name => name === 'aria-label' ? 'Tambahkan Foto' : null,
    closest: () => null,
    querySelectorAll: selector => selector.startsWith('button') ? [upload] : []
  };
  const upload = makePhotoControl({ text: 'Unggah Foto', dialog });
  const host = vm.createContext({
    document: { querySelectorAll: selector => selector === 'dialog, [role="dialog"]' ? [dialog] : [page.control] },
    getComputedStyle: () => ({ visibility: 'visible' })
  });
  const resolve = vm.runInContext(app.slice(app.indexOf('    function marketplaceControl('), app.indexOf('    function buildCenterScript(')) + '\nmarketplaceControl', host);
  assert.equal(resolve('unggah').el, upload);
  dialog.querySelectorAll = () => [];
  assert.equal(resolve('unggah').el, null);
  assert.equal(resolve('unggah').photoDialog, true);
});

// ==== Skenario A: tombol terlihat, input belum tersedia; re-resolusi terbatas ====
test('R-45.3 A: input muncul terlambat; gerbang mengklik sekali lalu asosiasi portal', async () => {
  resetLogs();
  const input = makeFileInput();
  const pageBox = makePageBox({
    // Input muncul disabled setelah klik gerbang; menjadi usable pada probe berikutnya.
    census: state => {
      if (state.clicked >= 1 && state.evalCount >= 3) {
        input.disabled = state.evalCount < 4;
        return [input];
      }
      return [];
    }
  });
  const fixture = makeHost(pageBox);
  const result = await runEnsure(fixture.host, 'A');
  assert.equal(result.ok, true, failDetail(result));
  assert.deepEqual(fixture.events, ['probe', 'center', 'eval', 'click', 'probe', 'probe', 'prepare', 'inject', 'center', 'eval', 'click']);
  assert.ok(LOGS.some(m => m.includes('photo-input-not-found')), failDetail(result));
  assert.ok(LOGS.some(m => m.includes('jumlah 0=1')), `transisi jumlah input tidak dilog: ${LOGS.join(' | ')}`);
  assert.equal(input.getAttribute('data-sm-photo-target'), '1');
  // Tanpa klik tepercaya pada kontrol, berkas tidak pernah diisi.
  assert.equal(input.files.length, 0);
});

// ==== Skenario B: input tak terkait tunggal (avatar) tidak pernah diasosiasikan ====
test('R-45.3 B: input avatar tetap di luar cakupan; alasan sama seperti pra-perbaikan', async () => {
  resetLogs();
  const avatar = makeFileInput({ id: 'avatar-upload' });
  const pageBox = makePageBox({ census: () => [avatar] });
  const fixture = makeHost(pageBox);
  const report = runProbe(pageBox, fixture.host);
  assert.equal(report.reason, 'photo-input-not-found');
  assert.equal(report.inputs[0].id, 'smi1');
  assert.equal(report.inputs[0].assoc, 'outside-scope');
  const result = await runEnsure(fixture.host, 'B');
  assert.equal(result.ok, false, failDetail(result));
  assert.equal(result.reason, 'photo-input-not-found');
  // Perilaku klik gerbang sama seperti pra-perbaikan (dialog tidak terbuka):
  // 4 klik dalam 20 detik virtual (t=0s, 5.2s, 10.4s, 15.6s; jeda klik 4 detik).
  assert.equal(fixture.clicks(), 1);
  // Tidak ada persiapan/kirim: start tidak pernah berjalan tanpa target.
  assert.ok(!fixture.events.includes('prepare'));
  assert.ok(!fixture.events.includes('inject'));
  assert.ok(!fixture.events.includes('cdp'));
  assert.equal(avatar.files.length, 0);
  assert.equal(avatar.getAttribute('data-sm-photo-target'), null);
});

// ==== Skenario B2: matriks diskualifikasi portal + kandidat tunggal yang absah ====
test('R-45.3 B2: matriks diskualifikasi portal menjaga input tak terkait di luar; kandidat absah diasosiasikan', () => {
  const formOf = (id, withPassword) => ({
    tagName: 'FORM', id, isConnected: true, parentElement: null, contains: () => false,
    querySelector: selector => (withPassword && selector === 'input[type="password"]' ? { type: 'password' } : null)
  });
  const otherDialog = { tagName: 'DIV', getAttribute: () => null, isConnected: true, querySelectorAll: () => [], contains: () => false, parentElement: null };
  const cases = [
    ['id avatar', { id: 'avatar-upload' }],
    ['nama profile', { name: 'profile_uploader' }],
    ['id cover', { id: 'cover-image-input' }],
    ['accept non-gambar', { accept: 'application/pdf' }],
    ['form bernama login', { form: formOf('login-form', false) }],
    ['form dengan password', { form: formOf('auth-form', true) }],
    ['dialog lain', { dialog: otherDialog }]
  ];
  for (const [label, opts] of cases) {
    const input = makeFileInput({ id: 'composer-photo-input', ...opts });
    const pageBox = makePageBox({ census: () => [input] });
    const fixture = makeHost(pageBox);
    const report = runProbe(pageBox, fixture.host);
    assert.equal(report.reason, 'photo-input-not-found', label);
    assert.equal(report.inputs[0].assoc, 'outside-scope', label);
  }
  // Kontras: kandidat tunggal yang memenuhi kriteria portal diasosiasikan
  // (resolver) → probe siap. Label assoc 'portal' diuji di uji bukti-bug di bawah.
  const good = makeFileInput({ id: 'composer-photo-input' });
  const goodBox = makePageBox({ census: () => [good] });
  const goodHost = makeHost(goodBox);
  const goodReport = runProbe(goodBox, goodHost.host);
  assert.equal(goodReport.reason, 'ready');
  assert.equal(goodReport.stage, 'area-relaxed');
});

// ==== Skenario C: klik menciptakan input baru; penanda hanya pada target terverifikasi ====
test('R-45.3 C: input baru setelah klik; marker hanya pada target terverifikasi', async () => {
  resetLogs();
  const input = makeFileInput();
  const pageBox = makePageBox({
    census: state => (state.clicked >= 1 && state.evalCount >= 3 ? [input] : [])
  });
  const fixture = makeHost(pageBox);
  const result = await runEnsure(fixture.host, 'C');
  assert.equal(result.ok, true, failDetail(result));
  assert.deepEqual(fixture.events, ['probe', 'center', 'eval', 'click', 'probe', 'prepare', 'inject', 'center', 'eval', 'click']);
  assert.equal(pageBox.state.clicked, 2); // klik gerbang + klik kirim
  assert.equal(pageBox.window.__marketplacePhoto.phase, 'armed');
  assert.equal(pageBox.window.__marketplacePhoto.kind, 'addphoto');
  assert.equal(input.getAttribute('data-sm-photo-target'), '1');
  assert.equal(input.files.length, 0);
});

// ==== Skenario D: transisi kegunaan input dikenali pada level probe ====
test('R-45.3 D: transisi kegunaan dikenali; input diasosiasikan setelah enable', () => {
  const input = makeFileInput({ disabled: true });
  const pageBox = makePageBox({ census: () => [input] });
  const fixture = makeHost(pageBox);
  const before = runProbe(pageBox, fixture.host);
  assert.equal(before.reason, 'photo-input-not-found');
  assert.equal(before.inputs[0].usable, false);
  assert.equal(before.inputs[0].assoc, 'outside-scope');
  const idBefore = before.inputs[0].id;
  input.disabled = false;
  const after = runProbe(pageBox, fixture.host);
  assert.equal(after.inputs[0].id, idBefore); // ID stabil antar-probe (__smProbeReg)
  assert.equal(after.inputs[0].usable, true);
  assert.equal(after.reason, 'ready'); // input terasosiasi (portal) → siap
});

// ==== Skenario D2: e2e input disabled → klik gerbang → asosiasi → start sekali ====
test('R-45.3 D2: input disabled jadi usable setelah klik; unggah mulai sekali', async () => {
  resetLogs();
  const input = makeFileInput();
  const pageBox = makePageBox({
    census: state => {
      input.disabled = state.clicked < 1;
      return [input];
    }
  });
  const fixture = makeHost(pageBox);
  const result = await runEnsure(fixture.host, 'D2');
  assert.equal(result.ok, true, failDetail(result));
  assert.deepEqual(fixture.events, ['probe', 'center', 'eval', 'click', 'probe', 'prepare', 'inject', 'center', 'eval', 'click']);
  assert.ok(LOGS.some(m => m.includes('photo-input-not-found')), failDetail(result));
  assert.equal(input.getAttribute('data-sm-photo-target'), '1');
  assert.equal(pageBox.window.__marketplacePhoto.phase, 'armed');
  assert.equal(input.files.length, 0);
});

// ==== Skenario E: kontrol muncul asinkron; kirim hanya setelah target terverifikasi ====
test('R-45.3 E: kontrol asinkron; kirim ketat setelah verifikasi; tanpa kirim ganda', async () => {
  resetLogs();
  const input = makeFileInput();
  const pageBox = makePageBox({
    controlVisible: state => state.evalCount >= 2,
    census: state => (state.clicked >= 1 && state.evalCount >= 4 ? [input] : [])
  });
  const fixture = makeHost(pageBox);
  const result = await runEnsure(fixture.host, 'E');
  assert.equal(result.ok, true, failDetail(result));
  assert.deepEqual(fixture.events, ['probe', 'probe', 'center', 'eval', 'click', 'probe', 'prepare', 'inject', 'center', 'eval', 'click']);
  assert.ok(LOGS.some(m => m.includes('photo-section-not-found')), failDetail(result));
  assert.ok(LOGS.some(m => m.includes('photo-input-not-found')), failDetail(result));
  assert.equal(input.getAttribute('data-sm-photo-target'), '1');
  assert.equal(pageBox.window.__marketplacePhoto.phase, 'armed');
  assert.equal(fixture.events.filter(event => event === 'cdp').length, 0); // portal tanpa scope: legacy-inject, bukan CDP
  assert.equal(fixture.events.filter(event => event === 'inject').length, 1);
});

// ==== Skenario F: struktur bersarang — klik menuju root kontrol, bukan anak ====
test('R-45.3 F: span bersarang gelembung ke root; klik memakai pusat root dan interaksi berhasil', async () => {
  resetLogs();
  const spanChild = {
    tagName: 'SPAN', innerText: 'Tambahkan foto', textContent: 'Tambahkan foto',
    isConnected: true, getAttribute: () => null,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 20, height: 20 }),
    matches: () => false, closest: () => null, querySelectorAll: () => [],
    contains: () => false, parentElement: null, scrollIntoView() {}
  };
  const input = makeFileInput();
  const pageBox = makePageBox({
    controlTag: 'DIV', controlRole: 'button', spanChild,
    elementFromPoint: spanChild,
    census: () => [input]
  });
  const fixture = makeHost(pageBox, { realCenter: true });
  const result = await runEnsure(fixture.host, 'F');
  assert.equal(result.ok, true, failDetail(result));
  assert.deepEqual(fixture.events, ['probe', 'prepare', 'inject', 'center-real', 'click']);
  // Pusat root kontrol (200x40) = {x:100,y:20}; span anak akan memberi {x:10,y:10}.
  // Perbandingan lintas-realm vm: cocokkan properti, bukan deepEqual referensi.
  assert.equal(fixture.points[0].x, 100);
  assert.equal(fixture.points[0].y, 20);
  assert.equal(input.getAttribute('data-sm-photo-target'), '1');
  assert.equal(pageBox.window.__marketplacePhoto.kind, 'addphoto');
  assert.equal(pageBox.window.__marketplacePhoto.phase, 'armed');
});

// ==== Skenario G: dua kandidat portal absah → fail-close ambigu ====
test('R-45.3 G: dua kandidat portal absah gagal-close sebagai photo-target-ambiguous', async () => {
  resetLogs();
  const p1 = makeFileInput({ id: 'composer-photo-1' });
  const p2 = makeFileInput({ id: 'composer-photo-2' });
  const pageBox = makePageBox({ census: () => [p1, p2] });
  const fixture = makeHost(pageBox);
  const report = runProbe(pageBox, fixture.host);
  assert.equal(report.reason, 'photo-target-ambiguous');
  const result = await runEnsure(fixture.host, 'G');
  assert.equal(result.ok, false, failDetail(result));
  assert.equal(result.reason, 'photo-target-ambiguous');
  // Tidak ada pilihan diam-diam: tanpa persiapan/kirim, tanpa klik gerbang
  // (gerbang hanya untuk photo-input-not-found).
  assert.ok(!fixture.events.includes('prepare'));
  assert.ok(!fixture.events.includes('inject'));
  assert.ok(!fixture.events.includes('cdp'));
  assert.equal(fixture.clicks(), 0);
  assert.equal(p1.getAttribute('data-sm-photo-target'), null);
  assert.equal(p2.getAttribute('data-sm-photo-target'), null);
});

// ==== Skenario G2: kandidat kedua terdiskualifikasi tidak menyebabkan ambigu palsu ====
test('R-45.3 G2: kandidat terdiskualifikasi tidak memicu ambigu; kandidat absah ditandai', async () => {
  resetLogs();
  const avatar = makeFileInput({ id: 'avatar-upload' });
  const good = makeFileInput({ id: 'composer-photo-input' });
  const pageBox = makePageBox({ census: () => [avatar, good] });
  const fixture = makeHost(pageBox);
  const report = runProbe(pageBox, fixture.host);
  assert.equal(report.reason, 'ready');
  // Perbandingan lintas-realm vm: cocokkan elemen per indeks, bukan deepEqual array.
  assert.equal(report.inputs.map(item => item.id).join(','), 'smi1,smi2');
  const result = await runEnsure(fixture.host, 'G2');
  assert.equal(result.ok, true, failDetail(result));
  assert.equal(good.getAttribute('data-sm-photo-target'), '1');
  assert.equal(avatar.getAttribute('data-sm-photo-target'), null);
  assert.equal(fixture.clicks(), 1); // hanya klik kirim; siap sejak probe pertama
});

// ==== Skenario H: dialog terbuka menekan klik gerbang (guard !info.dialog) ====
test('R-45.3 H: dialog terbuka menekan klik gerbang; tidak ada klik berulang', async () => {
  resetLogs();
  const d1 = { tagName: 'DIV', getAttribute: () => null, isConnected: true, querySelectorAll: () => [], contains: () => false, parentElement: null };
  const d2 = { tagName: 'DIV', getAttribute: () => null, isConnected: true, querySelectorAll: () => [], contains: () => false, parentElement: null };
  const d2Input = makeFileInput({ id: 'other-dialog-file', dialog: d2 });
  const pageBox = makePageBox({ dialog: d1, census: () => [d2Input] });
  const fixture = makeHost(pageBox);
  const report = runProbe(pageBox, fixture.host);
  assert.equal(report.reason, 'photo-input-not-found');
  assert.equal(report.dialog, true); // input di dalam dialog → guard klik aktif
  const result = await runEnsure(fixture.host, 'H');
  assert.equal(result.ok, false, failDetail(result));
  assert.equal(result.reason, 'photo-input-not-found');
  // Guard R-45.3: tanpa itu gerbang akan mengklik 4x dalam 20 detik virtual.
  assert.equal(fixture.clicks(), 0);
  assert.ok(!fixture.events.includes('center'));
  assert.ok(!fixture.events.includes('prepare'));
  assert.ok(!fixture.events.includes('inject'));
  assert.ok(!fixture.events.includes('cdp'));
});

// ==== Skenario I: tanpa target terverifikasi — tidak ada assign/kirim berkas ====
test('R-45.3 I: tanpa target terverifikasi, tidak ada assign atau kirim berkas', async () => {
  resetLogs();
  const pdf = makeFileInput({ id: 'doc-upload-input', accept: 'application/pdf' });
  const pageBox = makePageBox({ census: () => [pdf] });
  const fixture = makeHost(pageBox);
  const report = runProbe(pageBox, fixture.host);
  assert.equal(report.reason, 'photo-input-not-found');
  assert.equal(report.inputs[0].assoc, 'outside-scope');
  const result = await runEnsure(fixture.host, 'I');
  assert.equal(result.ok, false, failDetail(result));
  assert.equal(result.reason, 'photo-input-not-found');
  assert.equal(pdf.files.length, 0);
  assert.equal(pdf.getAttribute('data-sm-photo-target'), null);
  assert.ok(!fixture.events.includes('prepare'));
  assert.ok(!fixture.events.includes('inject'));
  assert.ok(!fixture.events.includes('cdp'));
  assert.equal(fixture.clicks(), 1);
});

// ==== R-45.3-T2 #4 (reconsciliation assoc): BUG SUDAH DIPERBAIKI (T2b) ====
// Sebelumnya buildPhotoReadinessProbeScript memetakan census input berkas menjadi
// objek ringkasan polos (.map), lalu loop rekonsiliasi membandingkan ringkasan itu
// dengan elemen hidup di target.inputs (includes/===). Identitas tak pernah cocok,
// sehingga assoc selalu 'outside-scope'. T2b memperbaikinya di app.js melalui
// rekonsiliasi elemen hidup censusEls di buildPhotoReadinessProbeScript(). Uji ini
// kini LULUS dan memverifikasi assoc === 'portal' untuk input terasosiasi portal.
test('R-45.3 BUG: assoc harus portal untuk input terasosiasi portal (fixed in T2b)', () => {
  const good = makeFileInput({ id: 'composer-photo-input' });
  const pageBox = makePageBox({ census: () => [good] });
  const fixture = makeHost(pageBox);
  const report = runProbe(pageBox, fixture.host);
  assert.equal(report.reason, 'ready');
  assert.equal(report.inputs[0].assoc, 'portal');
});
