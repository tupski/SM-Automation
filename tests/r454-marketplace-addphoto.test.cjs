'use strict';
// R-45.4-T3: regresi alasan khusus alur tambah-foto Marketplace (skenario J1-J9).
// Diuji: alasan resolver/probe khusus menggantikan label generik
// (photo-input-not-usable / photo-state-stale), pemulihan state basi berbatas,
// proteksi via-cdp & fase kirim, retry persiapan state-mismatch tepat 1x, dan
// label generik hanya lewat jalur benar-benar tidak diketahui.
// Harness: vm + halaman tiruan + jam virtual — pola
// tests/r453-marketplace-addphoto.test.cjs. Tanpa cookie/kredensial/HTML.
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
// photoSource mencakup resolvePhotoTarget … buildMarketplacePhotoResetScript
// (termasuk prepare/inject/assign/drop/probe) sampai penanda skrip halaman.
const photoSource = app.slice(
  app.indexOf('    function resolvePhotoTarget('),
  app.indexOf('    // ===== SKRIP DI DALAM HALAMAN')
);
const readinessSource = app.slice(
  app.indexOf('    async function ensureMarketplacePhotoReadiness('),
  app.indexOf('    async function startMarketplacePhotoUpload(')
);
const startSource = app.slice(
  app.indexOf('    async function startMarketplacePhotoUpload('),
  app.indexOf('    async function driveMarketplacePhotoFallback(')
);

const BOOTSTRAP = controlSource + '\n' + photoSource + '\n' + readinessSource + '\n' + startSource + `
  var __testHost = { ensure: (wv, photos, sp, log) => ensureMarketplacePhotoReadiness(wv, photos, sp, log) };
`;

const PHOTOS = count => Array.from({ length: count }, () => ({ name: 'f.png', data: 'data:image/png;base64,AA==' }));
const LOGS = [];
const resetLogs = () => { LOGS.length = 0; };
const makeLogger = tag => msg => LOGS.push(`${tag}: ${msg}`);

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
    parentElement: { tagName: 'BODY', parentElement: null, querySelectorAll: () => [] }
  };
  return input;
}

function makePhotoControl({ text = 'Tambahkan foto', tag = 'BUTTON', role = null, rect = { left: 0, top: 0, width: 200, height: 40 }, dialog = null, form = null } = {}) {
  const controlParent = { tagName: 'DIV', isConnected: true, parentElement: dialog || form, querySelectorAll: () => [] };
  const control = {
    tagName: tag, innerText: text, textContent: text,
    getAttribute: key => (key === 'role' ? role : null),
    getBoundingClientRect: () => rect,
    contains: () => false,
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
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => true,
    scrollIntoView() {},
    parentElement: controlParent
  };
  return control;
}

// throwOn(script) → evalScript melempar error (menyimulasikan halaman gagal
// mengeksekusi skrip tertentu, mis. inject / penulisan side-channel).
function makePageBox({ controlVisible = null, census = null, controlText, controlTag, controlRole, controlRect, elementFromPoint = null, dialog = null, form = null, throwOn = null } = {}) {
  const state = { clicked: 0, evalCount: 0 };
  const control = makePhotoControl({ text: controlText, tag: controlTag, role: controlRole, rect: controlRect, dialog, form });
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
    evalScript: script => {
      state.evalCount++;
      if (throwOn && throwOn(script)) throw new Error('eval-ditolak-harness');
      return vm.runInContext(script, ctx);
    },
    state, window: windowObj, control
  };
}

const tagScript = script =>
  script.includes('__smProbeReg') ? 'probe'
    : script.includes('data-sm-photo-target') ? 'prepare'
    : script.includes('marketplaceCenterInPage') ? 'center-real'
    : script.includes('__marketplacePhoto') ? 'inject'
    : 'eval';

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
  vm.runInContext(BOOTSTRAP, host);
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

// ==== J1: input portal satu-berkas (!multiple) dengan count>1 → alasan khusus
// dengan ringkasan kandidat; count=1 dengan input sama tetap bisa dipakai.
test('R-45.4 J1: input portal !multiple + count>1 ditolak spesifik (bukan nol diam-diam, bukan ambigu)', async () => {
  resetLogs();
  const input = makeFileInput({ multiple: false });
  const pageBox = makePageBox({ census: () => [input] });
  const fixture = makeHost(pageBox);
  const report = runProbe(pageBox, fixture.host, 2);
  assert.equal(report.reason, 'photo-input-not-usable', failDetail(report));
  assert.equal(report.fail.where, 'resolve-portal-candidates');
  assert.equal(report.fail.count, 2);
  // Perbandingan lintas-realm vm: cocokkan properti, bukan deepEqual referensi.
  assert.equal(report.fail.candidates.length, 1);
  assert.equal(report.fail.candidates[0].multiple, false);
  assert.equal(report.fail.candidates[0].disabled, false);
  assert.equal(report.fail.candidates[0].accept, 'image/*');
  assert.equal(report.fail.candidates[0].filesLen, 0);
  assert.notEqual(report.reason, 'photo-target-ambiguous');
  assert.notEqual(report.reason, 'photo-input-not-found');
  // ensure: alasan khusus muncul tanpa efek samping (tidak ada persiapan/kirim/klik).
  const result = await runEnsure(fixture.host, 'J1', 2);
  assert.equal(result.ok, false, failDetail(result));
  assert.equal(result.reason, 'photo-input-not-usable', failDetail(result));
  assert.deepEqual(fixture.events, ['probe'], failDetail(result));
  // Kontras: jumlah 1 dengan input sama → kegunaan berbeda → siap.
  const ready = runProbe(pageBox, fixture.host, 1);
  assert.equal(ready.reason, 'ready');
});

// ==== J2: input yang sudah membawa berkas ditolak resolver (rejection berkas).
test('R-45.4 J2: input pembawa berkas ditolak resolver sebagai photo-input-not-usable', () => {
  const input = makeFileInput({ files: [{ name: 'x.png' }] });
  const pageBox = makePageBox({ census: () => [input] });
  const fixture = makeHost(pageBox);
  const report = runProbe(pageBox, fixture.host, 1);
  assert.equal(report.reason, 'photo-input-not-usable');
  assert.equal(report.fail.where, 'resolve-portal-candidates');
  assert.equal(report.fail.count, 1);
  assert.equal(report.fail.candidates[0].filesLen, 1);
  assert.equal(report.fail.candidates[0].multiple, true);
});

// ==== J3: state basi prepared-with-baseline (via !== cdp) → photo-state-stale;
// pemulihan menjalankan reset bersih sekali, probe kedua siap, alur lanjut.
test('R-45.4 J3: state basi prepared-with-baseline → photo-state-stale; reset memulihkan ke ready', async () => {
  resetLogs();
  const input = makeFileInput();
  const pageBox = makePageBox({ census: () => [input] });
  pageBox.window.__marketplacePhoto = { phase: 'prepared', via: null, expected: 1, baseline: new Set(['lama']) };
  const fixture = makeHost(pageBox);
  const result = await runEnsure(fixture.host, 'J3');
  assert.equal(result.ok, true, failDetail(result));
  // probe → reset (bertag inject karena menyentuh __marketplacePhoto) → probe → start sekali.
  assert.deepEqual(fixture.events, ['probe', 'inject', 'probe', 'prepare', 'cdp', 'inject', 'center', 'eval', 'click'], failDetail(result));
  assert.ok(
    LOGS.some(m => m.includes('reset bersih state R-44') && m.includes('probe-state-baseline baselineSize=1 statePhase=prepared via=null')),
    failDetail(result)
  );
  assert.equal(pageBox.window.__marketplacePhoto.phase, 'armed', failDetail(result));
});

// ==== J4: via-cdp / fase kirim TIDAK basi → tanpa reset; alasan photo-state-stale
// dengan bukti (proteksi unggahan berjalan utuh).
test('R-45.4 J4: via=cdp dan fase kirim tidak direset — proteksi unggahan berjalan utuh', async () => {
  // J4a: prepared + via 'cdp' + baseline terisi → cabut terminal probe.
  resetLogs();
  const inputA = makeFileInput();
  const boxA = makePageBox({ census: () => [inputA] });
  const stateA = { phase: 'prepared', via: 'cdp', expected: 1, baseline: new Set(['cdp-lama']) };
  boxA.window.__marketplacePhoto = stateA;
  const hostA = makeHost(boxA);
  const resA = await runEnsure(hostA.host, 'J4a');
  assert.equal(resA.ok, false, failDetail(resA));
  assert.equal(resA.reason, 'photo-state-stale', failDetail(resA));
  assert.deepEqual(hostA.events, ['probe'], failDetail(resA)); // tidak ada reset
  assert.equal(boxA.window.__marketplacePhoto, stateA, failDetail(resA)); // referensi utuh
  assert.equal(stateA.via, 'cdp', failDetail(resA));
  assert.ok(LOGS.some(m => m.includes('probe terminal photo-state-stale') && m.includes('"via":"cdp"')), failDetail(resA));
  assert.ok(LOGS.some(m => m.includes('TIDAK direset')), failDetail(resA));

  // J4b: fase kirim 'sent' (jalur inject, tanpa via) → cabut statePhase asing pada ensure.
  resetLogs();
  const inputB = makeFileInput();
  const boxB = makePageBox({ census: () => [inputB] });
  const stateB = { phase: 'sent', via: null, expected: 1, baseline: new Set() };
  boxB.window.__marketplacePhoto = stateB;
  const hostB = makeHost(boxB);
  const resB = await runEnsure(hostB.host, 'J4b');
  assert.equal(resB.ok, false, failDetail(resB));
  assert.equal(resB.reason, 'photo-state-stale', failDetail(resB));
  // Baca via berisi '__marketplacePhoto' → bertag inject (bukan eval).
  assert.deepEqual(hostB.events, ['probe', 'inject'], failDetail(resB)); // baca via saja, tanpa reset
  assert.equal(boxB.window.__marketplacePhoto, stateB, failDetail(resB));
  assert.equal(stateB.phase, 'sent', failDetail(resB));
  assert.ok(LOGS.some(m => m.includes('area siap tetapi state R-44 fase=sent via=null')), failDetail(resB));
  assert.ok(LOGS.some(m => m.includes('TIDAK direset')), failDetail(resB));
});

// ==== J5: probe 'ready' + statePhase asing ('failed') → jalur pemulihan khusus,
// bukan kegagalan generik; reset sekali lalu alur lanjut sampai klik kirim.
test('R-45.4 J5: probe ready + statePhase asing → pemulihan khusus; alur lanjut sampai kirim', async () => {
  resetLogs();
  const input = makeFileInput();
  const pageBox = makePageBox({ census: () => [input] });
  pageBox.window.__marketplacePhoto = { phase: 'failed', via: null, expected: 1, baseline: new Set() };
  const fixture = makeHost(pageBox);
  const result = await runEnsure(fixture.host, 'J5');
  assert.equal(result.ok, true, failDetail(result));
  // Baca via berisi '__marketplacePhoto' → bertag inject; reset juga inject.
  assert.deepEqual(fixture.events, ['probe', 'inject', 'inject', 'probe', 'prepare', 'cdp', 'inject', 'center', 'eval', 'click'], failDetail(result));
  assert.ok(LOGS.some(m => m.includes('area siap tetapi state R-44 fase=failed via=null')), failDetail(result));
  assert.ok(LOGS.some(m => m.includes('reset bersih') && m.includes('fase=failed via=null')), failDetail(result));
  assert.equal(pageBox.window.__marketplacePhoto.phase, 'armed', failDetail(result));
});

// ==== J6: persiapan menolak state-mismatch → re-resolve + retry persiapan tepat
// sekali; kegagalan kedua membawa alasan persiapan (bukan label generik).
test('R-45.4 J6: state-mismatch → satu re-resolve + retry persiapan; alasan akhir bukan generik', async () => {
  resetLogs();
  const input = makeFileInput();
  const pageBox = makePageBox({ census: () => [input] });
  // state fase 'prepared' dengan area/kontrol lain → mismatch terhadap target segar.
  pageBox.window.__marketplacePhoto = { phase: 'prepared', area: {}, control: {}, expected: 1, baseline: new Set() };
  const fixture = makeHost(pageBox);
  const result = await runEnsure(fixture.host, 'J6');
  assert.equal(result.ok, false, failDetail(result));
  assert.equal(result.reason, 'state-mismatch(stale-DOM-atau-fase-asing)', failDetail(result));
  assert.notEqual(result.reason, 'photo-upload-not-started', failDetail(result));
  assert.equal(fixture.events.filter(e => e === 'prepare').length, 2, failDetail(result)); // retry tepat 1x
  assert.ok(LOGS.some(m => m.includes('state-mismatch — re-resolve sekali')), failDetail(result));
  assert.ok(
    LOGS.some(m => m.includes('persiapan ulang juga DITOLAK') && m.includes('state-mismatch(stale-DOM-atau-fase-asing)')),
    failDetail(result)
  );
  assert.equal(pageBox.window.__smStartReason, 'state-mismatch(stale-DOM-atau-fase-asing)', failDetail(result));
});

// ==== J7: probe PERTAMA sudah terminal → snapshot Stage-A terlog sebelum kembali
// (perbaikan anomali nol-log), tanpa memasuki putaran tunggu.
test('R-45.4 J7: probe pertama terminal — snapshot terlog, alasan khusus, tanpa putaran tunggu', async () => {
  resetLogs();
  const input = makeFileInput({ files: [{ name: 'x.png' }] });
  const pageBox = makePageBox({ census: () => [input] });
  const fixture = makeHost(pageBox);
  const result = await runEnsure(fixture.host, 'J7');
  assert.equal(result.ok, false, failDetail(result));
  assert.equal(result.reason, 'photo-input-not-usable', failDetail(result));
  assert.deepEqual(fixture.events, ['probe'], failDetail(result));
  assert.ok(
    LOGS.some(m => m.includes('probe terminal photo-input-not-usable') && m.includes('fail=')),
    `snapshot Stage-A tidak terlog:\n${LOGS.join('\n')}`
  );
});

// ==== J8: semua sisi-saluran tidak tersedia (inject melempar, penulisan
// __smStartReason gagal) → label generik satu-satunya jalan keluar, dengan bukti.
test('R-45.4 J8: fallback generik hanya lewat jalur benar-benar tidak diketahui; bukti terlog', async () => {
  resetLogs();
  const input = makeFileInput();
  const pageBox = makePageBox({
    census: () => [input],
    throwOn: script => script.includes('function intercept') || script.includes('__smStartReason =')
  });
  const fixture = makeHost(pageBox);
  const result = await runEnsure(fixture.host, 'J8');
  assert.equal(result.ok, false, failDetail(result));
  assert.equal(result.reason, 'photo-upload-not-started', failDetail(result));
  const genericHits = LOGS.filter(m => m.includes('photo-upload-not-started'));
  assert.equal(genericHits.length, 1, failDetail(result)); // satu-satunya kemunculan
  assert.ok(genericHits[0].includes('__smStartReason/__smPrepareLast=null'), failDetail(result));
  assert.ok(genericHits[0].includes('recheck=ready'), failDetail(result));
  assert.ok(LOGS.some(m => m.includes('inject DITOLAK')), failDetail(result));
  // Baca fase pasca-inject berisi '__marketplacePhoto' → bertag inject.
  assert.deepEqual(fixture.events, ['probe', 'prepare', 'cdp', 'inject', 'inject', 'eval', 'eval', 'probe'], failDetail(result));
});

// ==== J9: >1 kandidat portal absah tetap gagal-close ambigu (proteksi R-45.3
// utuh) pada probe DAN jalur persiapan.
test('R-45.4 J9: dua kandidat portal absah tetap ambigu — fail-close di probe dan persiapan', () => {
  const p1 = makeFileInput({ id: 'composer-photo-1' });
  const p2 = makeFileInput({ id: 'composer-photo-2' });
  const pageBox = makePageBox({ census: () => [p1, p2] });
  const fixture = makeHost(pageBox);
  const report = runProbe(pageBox, fixture.host);
  assert.equal(report.reason, 'photo-target-ambiguous');
  const prepareScript = vm.runInContext('buildPhotoCdpPrepareScript(1)', fixture.host);
  const plan = pageBox.evalScript(prepareScript);
  assert.equal(plan, null);
  assert.equal(pageBox.window.__smPrepareLast, 'inputs-ambiguous');
  assert.equal(p1.getAttribute('data-sm-photo-target'), null);
  assert.equal(p2.getAttribute('data-sm-photo-target'), null);
});
