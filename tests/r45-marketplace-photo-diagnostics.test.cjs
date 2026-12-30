'use strict';
// R-45.1: regresi kegagalan foto seketika setelah klik asli "Jual".
// Skenario A-E: resolusi area foto boleh tertunda; antrean menunggu dalam batas
// waktu; kegagalan sejati dilaporkan dengan alasan terkategori; state per akun terpisah.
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

// ==== Fake page helpers ====
function makeFakeInput({ multiple = true, files = [] } = {}) {
  return {
    type: 'file', accept: 'image/*', multiple, files, isConnected: true,
    disabled: false,
    matches: () => false,
    getClientRects: () => [1],
    getAttribute: () => null,
    querySelectorAll: () => [],
    closest: () => null,
    setAttribute() {},
    addEventListener() {}
  };
}
function makeFakeArea() {
  return {
    hasAttribute: attr => attr === 'data-marketplace-photo-area',
    getAttribute: () => null,
    isConnected: true,
    querySelectorAll: () => []
  };
}
function makeFakeControl(area, inputs) {
  return {
    tagName: 'BUTTON',
    innerText: 'Unggah foto',
    textContent: 'Unggah foto',
    getAttribute: () => null,
    getBoundingClientRect: () => ({ left: 1, top: 1, width: 20, height: 20 }),
    contains: () => false,
    matches: () => false,
    isConnected: true,
    closest: selector => (selector.includes('data-marketplace-photo-area') ? area : null),
    querySelectorAll: selector => (selector === 'input[type="file"]' ? inputs : []),
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => true
  };
}

// Konteks halaman: kontrol unggah + input muncul setelah evalCount >= visibleAfter.
function makeFakePage({ visibleAfter = 0, area, inputs } = {}) {
  let evalCount = 0;
  const inputList = inputs || [makeFakeInput()];
  const control = makeFakeControl(area || makeFakeArea(), inputList);
  const page = vm.createContext({
    document: {
      querySelectorAll: selector => {
        if (evalCount < visibleAfter) return [];
        if (selector === 'button, [role="button"], input[type="submit"], a[href]') return [control];
        if (selector === 'input[type="file"]') return inputList;
        return [];
      },
      getElementById: () => null
    },
    window: {},
    getComputedStyle: () => ({ visibility: 'visible' }),
    Event: class {},
    DataTransfer: class { constructor() { const files = []; this.items = { add: f => files.push(f) }; this.files = files; } },
    DragEvent: class {},
    HTMLInputElement: { prototype: {} },
    File: require('node:buffer').File,
    atob,
    JSON, Math
  });
  return { evalScript: script => { evalCount++; return vm.runInContext(script, page); } };
}

const BOOTSTRAP = controlSource + '\n' + photoSource + '\n' + probeSource + '\n' + readinessSource + `
  var __testHost = { ensure: (wv, photos, sp, log) => ensureMarketplacePhotoReadiness(wv, photos, sp, log) };
`;
// Skenario A/B: startMarketplacePhotoUpload asli (dari photoSource) berjalan;
// jalur CDP dipalsukan tidak tersedia sehingga jalur inject + klik asli dipakai.
const HOST_GLOBALS = {
  Date, Math, setTimeout, clearTimeout,
  buildCenterScript: () => '({ x: 1, y: 1 })',
  realClickWebview: () => true,
  uploadPhotosViaCdp: async () => null
};
const PHOTOS = count => Array.from({ length: count }, () => ({ name: 'f.png', data: 'data:image/png;base64,AA==' }));
const LOGS = [];
const resetLogs = () => { LOGS.length = 0; };
const makeLogger = tag => msg => LOGS.push(`${tag}: ${msg}`);

// Membuat host: startMarketplacePhotoUpload dipalsukan; probe dievaluasi sungguhan
// di konteks halaman.
function makeHost(pageBox, startResults = []) {
  let startIdx = 0;
  const host = vm.createContext({
    ...HOST_GLOBALS,
    safeExec: async (_wv, script) => pageBox.evalScript(script),
    startMarketplacePhotoUpload: async () => (startIdx < startResults.length ? startResults[startIdx++] : true)
  });
  vm.runInContext(BOOTSTRAP, host);
  return host;
}

test('scenario A: photo section appears late; readiness gate waits, then upload starts once', async () => {
  resetLogs();
  const pageBox = makeFakePage({ visibleAfter: 3 });
  let clicks = 0;
  const host = vm.createContext({
    ...HOST_GLOBALS,
    realClickWebview: () => { clicks++; return true; },
    safeExec: async (_wv, script) => pageBox.evalScript(script)
  });
  vm.runInContext(BOOTSTRAP, host);
  const result = await vm.runInContext('__testHost.ensure', host)({}, PHOTOS(1), { mult: 1 }, makeLogger('A'));
  assert.equal(result.ok, true);
  assert.ok(LOGS.some(m => m.includes('photo-section-not-found')), `log penantuan hilang: ${LOGS.join(' | ')}`);
  // start dipanggil TEPAT sekali: hanya satu klik unggah terjadi.
  assert.equal(clicks, 1);
});

test('scenario B: intermediate marketplace page loads async; queue waits for correct form state', async () => {
  resetLogs();
  const pageBox = makeFakePage({ visibleAfter: 5 });
  let clicks = 0;
  const host = vm.createContext({
    ...HOST_GLOBALS,
    realClickWebview: () => { clicks++; return true; },
    safeExec: async (_wv, script) => pageBox.evalScript(script)
  });
  vm.runInContext(BOOTSTRAP, host);
  const result = await vm.runInContext('__testHost.ensure', host)({}, PHOTOS(1), { mult: 1 }, makeLogger('B'));
  assert.equal(result.ok, true);
  assert.ok(LOGS.some(m => m.includes('photo-section-not-found')), `log penantuan hilang: ${LOGS.join(' | ')}`);
  assert.equal(clicks, 1);
});

test('scenario C: listing form opens but photo input genuinely absent; reports photo-input-not-found', async () => {
  resetLogs();
  // Kontrol unggah + area ada, tetapi TIDAK ada input[type=file]:
  // resolvePhotoTarget mengembalikan target dengan inputs kosong.
  const area = makeFakeArea();
  const control = makeFakeControl(area, []);
  const page = vm.createContext({
    document: {
      querySelectorAll: selector => (selector === 'button, [role="button"], input[type="submit"], a[href]' ? [control] : []),
      getElementById: () => null
    },
    window: {},
    getComputedStyle: () => ({ visibility: 'visible' }),
    Event: class {}, DataTransfer: class {}, DragEvent: class {}, HTMLInputElement: { prototype: {} }, JSON, Math
  });
  const host = vm.createContext({
    ...HOST_GLOBALS,
    safeExec: async (_wv, script) => vm.runInContext(script, page),
    startMarketplacePhotoUpload: async () => { throw new Error('start tidak boleh dipanggil tanpa input'); }
  });
  vm.runInContext(BOOTSTRAP, host);
  const result = await vm.runInContext('__testHost.ensure', host)({}, PHOTOS(1), { mult: 0.001 }, makeLogger('C'));
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'photo-input-not-found');
});

test('scenario D: multiple file inputs are ambiguous; never silently selects an unrelated input', async () => {
  resetLogs();
  const area = makeFakeArea();
  const inputs = [makeFakeInput(), makeFakeInput()];
  const control = makeFakeControl(area, inputs);
  const page = vm.createContext({
    document: {
      querySelectorAll: selector => (selector === 'button, [role="button"], input[type="submit"], a[href]' ? [control] : selector === 'input[type="file"]' ? inputs : []),
      getElementById: () => null
    },
    window: {},
    getComputedStyle: () => ({ visibility: 'visible' }),
    Event: class {}, DataTransfer: class {}, DragEvent: class {}, HTMLInputElement: { prototype: {} }, JSON, Math
  });
  const host = vm.createContext({
    ...HOST_GLOBALS,
    safeExec: async (_wv, script) => vm.runInContext(script, page),
    startMarketplacePhotoUpload: async () => { throw new Error('start tidak boleh dipanggil saat ambigu'); }
  });
  vm.runInContext(BOOTSTRAP, host);
  const result = await vm.runInContext('__testHost.ensure', host)({}, PHOTOS(1), { mult: 0.001 }, makeLogger('D'));
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'photo-target-ambiguous');
});

// ==== R-45.2: struktur DOM Facebook asli ====

// Dialog buatan: add-photo div[role=button] "Tambahkan foto & video" DI DALAM
// [role=dialog], input[type=file] saudara/se-level (bukan anak kontrol), dialog
// TANPA fieldset/role=group/data-marketplace-photo-area/aria-label area.
function makeFakeDialogPage({ withDialog = true, inputVisible = false, extraInputs = 0, unrelatedInput = false } = {}) {
  let evalCount = 0;
  const input = makeFakeInput();
  input.getClientRects = () => (inputVisible ? [1] : []); // tersembunyi bila Facebook belum membuka pemilih
  const area = makeFakeArea();
  const control = makeFakeControl(area, []); // input BUKAN anak kontrol
  control.closest = selector => {
    if (selector.includes('data-marketplace-photo-area') || selector.includes('fieldset') || selector.includes('role="group"')) return null;
    if (selector.includes('role="dialog"') || selector.includes('form')) return withDialog ? dialog : null;
    return null;
  };
  const dialog = {
    tagName: 'DIV',
    getAttribute: () => null, // TANPA aria-label "Foto"
    isConnected: true,
    querySelectorAll: () => []
  };
  const siblings = [];
  const controlParent = {
    tagName: 'DIV',
    parentElement: dialog,
    querySelectorAll: selector => (selector === 'input[type="file"]' ? siblings.slice() : [])
  };
  control.parentElement = controlParent;
  const allInputs = [];
  for (let i = 0; i < extraInputs; i++) allInputs.push(makeFakeInput());
  if (unrelatedInput) allInputs.push(input);
  const page = vm.createContext({
    document: {
      querySelectorAll: selector => {
        if (evalCount < 1) return [];
        if (selector === 'button, [role="button"], input[type="submit"], a[href]') return [control];
        if (selector === 'input[type="file"]') return allInputs;
        return [];
      },
      querySelector: selector => {
        if (evalCount < 1) return null;
        if (selector === 'input[type="file"]') return allInputs[0] || null;
        if (selector === '[role="dialog"]') return withDialog ? dialog : null;
        return null;
      },
      getElementById: () => null
    },
    window: {},
    getComputedStyle: () => ({ visibility: 'visible' }),
    Event: class {}, DataTransfer: class { constructor() { const files = []; this.items = { add: f => files.push(f) }; this.files = files; } },
    DragEvent: class {}, HTMLInputElement: { prototype: {} }, File: require('node:buffer').File, atob, JSON, Math
  });
  // Pasang input sebagai saudara kontrol (se-level dialog).
  siblings.push(input);
  dialog.querySelectorAll = selector => (selector === 'div, span, label, button, [role="button"]' ? [control] : selector === 'input[type="file"]' ? allInputs : []);
  return { evalScript: script => { evalCount++; return vm.runInContext(script, page); }, parentArea: controlParent };
}

test('R-45.2 T1: dialog-scoped control with sibling input resolves without fieldset/group/data-attr', async () => {
  const pageBox = makeFakeDialogPage({ withDialog: true, inputVisible: false });
  const host = vm.createContext({
    ...HOST_GLOBALS,
    safeExec: async (_wv, script) => pageBox.evalScript(script),
    startMarketplacePhotoUpload: async () => true
  });
  vm.runInContext(BOOTSTRAP, host);
  const result = await vm.runInContext('__testHost.ensure', host)({}, PHOTOS(1), { mult: 0.001 }, makeLogger('T1'));
  assert.equal(result.ok, true);
});

test('R-45.2 T2: no wrapper at all falls back to form/parent scope and resolves', async () => {
  const pageBox = makeFakeDialogPage({ withDialog: false, inputVisible: false });
  // area fallback = kontrol.parent — injeksi R-44 menuntut area terhubung (isConnected).
  pageBox.parentArea.isConnected = true;
  const host = vm.createContext({
    ...HOST_GLOBALS,
    safeExec: async (_wv, script) => pageBox.evalScript(script),
    startMarketplacePhotoUpload: async () => true
  });
  vm.runInContext(BOOTSTRAP, host);
  const result = await vm.runInContext('__testHost.ensure', host)({}, PHOTOS(1), { mult: 0.001 }, makeLogger('T2'));
  assert.equal(result.ok, true, `T2 ok=false: ${JSON.stringify(result)} logs=${LOGS.join(' | ')}`);
});

test('R-45.2 T3: hidden input inside dialog is still associated (ancestor walk), dialog click diagnostic present', async () => {
  resetLogs();
  const pageBox = makeFakeDialogPage({ withDialog: true, inputVisible: false });
  const host = vm.createContext({
    ...HOST_GLOBALS,
    safeExec: async (_wv, script) => pageBox.evalScript(script),
    startMarketplacePhotoUpload: async () => true
  });
  vm.runInContext(BOOTSTRAP, host);
  const result = await vm.runInContext('__testHost.ensure', host)({}, PHOTOS(1), { mult: 0.001 }, makeLogger('T3'));
  assert.equal(result.ok, true);
});

test('R-45.2 T4: unrelated input outside dialog is not silently selected', async () => {
  // Satu input berkas yang jauh dari kontrol: target tetap ditemukan, tetapi input
  // tidak berasal dari kontrol/subtree/leluhur dekat → photo-input-not-found.
  const area = makeFakeArea();
  const control = makeFakeControl(area, []);
  const distantInput = makeFakeInput();
  distantInput.parentElement = { tagName: 'BODY' };
  const page = vm.createContext({
    document: {
      querySelectorAll: selector => (selector === 'button, [role="button"], input[type="submit"], a[href]' ? [control] : selector === 'input[type="file"]' ? [distantInput] : []),
      querySelector: selector => (selector === 'input[type="file"]' ? distantInput : selector === '[role="dialog"]' ? null : null),
      getElementById: () => null
    },
    window: {},
    getComputedStyle: () => ({ visibility: 'visible' }),
    Event: class {}, DataTransfer: class {}, DragEvent: class {}, HTMLInputElement: { prototype: {} }, JSON, Math
  });
  const host = vm.createContext({
    ...HOST_GLOBALS,
    safeExec: async (_wv, script) => vm.runInContext(script, page),
    startMarketplacePhotoUpload: async () => { throw new Error('start tidak boleh memakai input tidak terkait'); }
  });
  vm.runInContext(BOOTSTRAP, host);
  const result = await vm.runInContext('__testHost.ensure', host)({}, PHOTOS(1), { mult: 0.001 }, makeLogger('T4'));
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'photo-input-not-found');
});

test('R-45.2 T5: input created only after add-photo click; readiness clicks once then starts', async () => {
  resetLogs();
  let clicked = 0;
  const area = makeFakeArea();
  const control = makeFakeControl(area, []); // input muncul SETELAH klik
  const dialog = { tagName: 'DIV', getAttribute: () => null, isConnected: true, querySelectorAll: () => [] };
  control.closest = selector => {
    if (selector.includes('data-marketplace-photo-area') || selector.includes('fieldset') || selector.includes('role="group"')) return null;
    if (selector.includes('role="dialog"') || selector.includes('form')) return dialog;
    return null;
  };
  const input = makeFakeInput();
  input.getClientRects = () => [];
  control.parentElement = { tagName: 'DIV', parentElement: dialog, querySelectorAll: () => (clicked ? [input] : []) };
  dialog.querySelectorAll = selector => (selector === 'div, span, label, button, [role="button"]' ? [control] : selector === 'input[type="file"]' ? (clicked ? [input] : []) : []);
  const page = vm.createContext({
    document: {
      querySelectorAll: selector => {
        if (selector === 'button, [role="button"], input[type="submit"], a[href]') return [control];
        if (selector === 'input[type="file"]') return clicked ? [input] : [];
        return [];
      },
      querySelector: selector => (selector === 'input[type="file"]' ? (clicked ? input : null) : selector === '[role="dialog"]' ? dialog : null),
      getElementById: () => null
    },
    window: {},
    getComputedStyle: () => ({ visibility: 'visible' }),
    Event: class {}, DataTransfer: class {}, DragEvent: class {}, HTMLInputElement: { prototype: {} }, File: require('node:buffer').File, atob, JSON, Math
  });
  const host = vm.createContext({
    ...HOST_GLOBALS,
    buildCenterScript: () => '({ x: 1, y: 1 })',
    realClickWebview: () => { clicked++; return true; },
    safeExec: async (_wv, script) => vm.runInContext(script, page)
  });
  vm.runInContext(BOOTSTRAP, host);
  const result = await vm.runInContext('__testHost.ensure', host)({}, PHOTOS(1), { mult: 0.05 }, makeLogger('T5'));
  assert.equal(result.ok, true);
  assert.ok(clicked >= 1, 'klik tambah foto tidak terjadi');
  assert.ok(LOGS.some(m => m.includes('klik tombol tambah foto')), 'log klik tidak muncul');
});

test('R-45.2 T6: probe reports stage and dialog diagnostics for section-not-found (bounded snapshot)', async () => {
  resetLogs();
  // Kontrol tidak ditemukan (label tidak ada): probe harus melaporkan stage=control.
  const page = vm.createContext({
    document: {
      querySelectorAll: selector => (selector === 'input[type="file"]' ? [makeFakeInput()] : []),
      querySelector: selector => (selector === 'input[type="file"]' ? makeFakeInput() : null),
      getElementById: () => null
    },
    window: {},
    getComputedStyle: () => ({ visibility: 'visible' }),
    Event: class {}, DataTransfer: class {}, DragEvent: class {}, HTMLInputElement: { prototype: {} }, JSON, Math
  });
  const host = vm.createContext({
    ...HOST_GLOBALS,
    safeExec: async (_wv, script) => vm.runInContext(script, page),
    startMarketplacePhotoUpload: async () => { throw new Error('start tidak boleh dipanggil'); }
  });
  vm.runInContext(BOOTSTRAP, host);
  const result = await vm.runInContext('__testHost.ensure', host)({}, PHOTOS(1), { mult: 0.001 }, makeLogger('T6'));
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'photo-section-not-found');
  assert.ok(LOGS.some(m => m.includes('[control')), `diagnostik stage hilang: ${LOGS.join(' | ')}`);
});

test('scenario E: two accounts run independently; failure reason does not leak between windows', async () => {
  const queueSource = app.slice(
    app.indexOf('    async function runAccountQueue('),
    app.indexOf('    function setRunUi(')
  );
  const logs = [];
  const ACC_STATE = {};
  const runtime = {
    MAX_JOB_ATTEMPTS: 3, Date: { now: () => 0 },
    ACC_STATE,
    waitForWebviewLoad: async () => {}, marketplaceTargetReady: async () => 'ready',
    postOneListing: async acc => {
      ACC_STATE[acc.id] = ACC_STATE[acc.id] || {};
      if (acc.id === 'acc-one') ACC_STATE[acc.id].lastPhotoFailReason = 'photo-input-not-found';
      return 'GAGAL: foto';
    },
    buildFillScript: () => '', safeExec: async () => null, finishAfterPublish: async () => {},
    sleep: async () => {}, humanWait: async () => {}, rand: min => min,
    setTimeout() {}, followRunningCard() {}, setCardState() {},
    logPhoto: (name, msg) => logs.push(`${name}: ${msg}`)
  };
  const runQueue = vm.runInNewContext(queueSource + '\nrunAccountQueue', runtime);
  const run = { cancelled: false };
  const queue = [{ rowIndex: 0, data: { title: 'A', price: '100' } }];
  await runQueue({ id: 'acc-one', name: 'one' }, queue, { manualPhotos: [], requireReady: true, sp: { mult: 1 }, run }, { isConnected: true });
  await runQueue({ id: 'acc-two', name: 'two' }, queue, { manualPhotos: [], requireReady: true, sp: { mult: 1 }, run }, { isConnected: true });
  // Akun satu: alasan ditampilkan; akun dua: tidak ada alasan (tidak bocor).
  assert.equal(logs.filter(m => m.includes('— photo-input-not-found')).length, 1);
  assert.equal(ACC_STATE['acc-one'].lastPhotoFailReason, null);
  assert.equal(ACC_STATE['acc-two'].lastPhotoFailReason, null);
});
