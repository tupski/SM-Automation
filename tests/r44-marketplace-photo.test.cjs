'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const app = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');
const main = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');

function fixture({ unrelated = false, cdp = { ok: true }, twoInputs = false, single = false, previewLimit = Infinity, eventPreview = false, cdpOnly = false, nestedPreview = false } = {}) {
  let now = 10000;
  const images = [];
  const fileInputs = [];
  const control = {
    getAttribute: () => null,
    querySelectorAll: selector => selector === 'input[type="file"]' ? fileInputs : [],
    contains: image => nestedPreview && images.includes(image),
    isConnected: true,
    closest: selector => selector === 'label' ? unrelated ? null : { control: input } : selector === 'form,[role="dialog"]' ? (cdpOnly ? null : scope) : area,
    dispatchEvent: event => { controlEvents.push(event.type); return true; }
  };
  const input = { type: 'file', accept: 'image/*', multiple: !single, files: [], isConnected: true,
    matches: () => false, setAttribute() {},
    dispatchEvent: event => {
      inputEvents.push(event.type);
      if (eventPreview && event.bubbles && input.files.length === 1) {
        eventsForPreview.push(event.type);
        if (eventsForPreview.join(',') === 'input,change') add(images, 'blob:from-events');
      }
      return true;
    } };
  const area = { isConnected: true, hasAttribute: () => true, querySelectorAll: () => images };
  const globalImages = [];
  const inputEvents = [];
  const eventsForPreview = [];
  const controlEvents = [];
  const scope = { isConnected: true, contains: node => node === area || node === control || node === document.control || node === replacement };
  let replacement;
  const document = { querySelector: () => null, querySelectorAll: selector => selector === 'img' ? globalImages : [], getElementById: () => null };
  control.addEventListener = () => {};
  if (twoInputs) fileInputs.push(input, { type: 'file', accept: 'image/*', multiple: true, files: [], isConnected: true });
  const clock = { now: () => now };
  const page = vm.createContext({ document, window: {}, Date: clock, File: require('node:buffer').File, atob,
    getComputedStyle: image => ({ visibility: image.visibility }),
    Event: class { constructor(type, options = {}) { this.type = type; this.bubbles = options.bubbles; } },
    DataTransfer: class { constructor() { const files = []; this.items = { add: file => files.push(file) }; this.files = files; } },
    DragEvent: class { constructor(type, options = {}) { this.type = type; this.dataTransfer = options.dataTransfer; this.bubbles = options.bubbles; this.cancelable = options.cancelable; } } });
  let calls = 0;
  let clicks = 0;
  let assigns = 0;
  let drops = 0;
  const host = vm.createContext({
    marketplaceControl: function (kind) { return { el: kind === 'addphoto' ? document.control : null }; },
    safeExec: async (_, script) => vm.runInContext(script, page),
    Date: clock,
    sleep: async delay => { now += delay; },
    uploadPhotosViaCdp: async (_, batch) => {
      calls++;
      if (cdpOnly) input.files = batch;
      if (!single) return cdp;
      assert.equal(batch.length, 1);
      if (calls <= previewLimit) add(images, `blob:photo-${calls}`);
      return { ok: true, count: 1 };
    },
    buildCenterScript: () => '({x: 1, y: 1})',
    realClickWebview: () => { clicks++; return true; }
  });
  document.control = control;
  vm.runInContext(app.slice(app.indexOf('    function resolvePhotoTarget('), app.indexOf('    // ===== SKRIP DI DALAM HALAMAN')), host);
  const add = (list, src, visibility = 'visible') => {
    list.push({ currentSrc: src, complete: true, naturalWidth: 1, getClientRects: () => [1], visibility });
  };
  const photos = count => Array.from({ length: count }, () => ({ name: 'f.png', data: 'data:image/png;base64,AA==' }));
  return {
    start: count => host.startMarketplacePhotoUpload({}, photos(count)),
    state: () => page.window.__marketplacePhoto,
    fileCount: () => input.files.length,
    status: now => vm.runInContext(`(() => {
      const photoPreviewSnapshot = ${host.photoPreviewSnapshot};
      return (${host.marketplacePhotoStatus})(window.__marketplacePhoto, ${now}, ${host.marketplaceControl}, ${host.resolvePhotoTarget});
    })()`, page),
    replacePhotoArea: () => {
      area.isConnected = false;
      control.isConnected = false;
      replacement = { ...area, isConnected: true };
      document.control = { ...control, isConnected: true, closest: selector => selector === 'label' ? { control: input } : replacement };
    },
    addPhoto: (src, visibility) => add(images, src, visibility),
    addUnrelated: src => add(globalImages, src),
    stats: () => [calls, clicks],
    counts: () => ({ calls, clicks, assigns, drops }),
    runAssign: async count => { const ok = vm.runInContext(host.buildPhotoAssignScript(photos(count)), page); if (ok) assigns++; return ok; },
    runDrop: async count => { const ok = vm.runInContext(host.buildPhotoDropScript(photos(count)), page); if (ok) drops++; return ok; },
    inputEvents,
    controlEvents,
    input
  };
}

test('unrelated singleton does not qualify for CDP', () => {
  const source = app.slice(app.indexOf('    function resolvePhotoTarget('), app.indexOf('    function usablePhotoInput('));
  const resolve = vm.runInNewContext(source + '\nresolvePhotoTarget');
  const control = { closest: selector => selector === 'label' ? null : { hasAttribute: () => true },
    getAttribute: () => null, querySelectorAll: () => [] };
  const result = resolve(kind => ({ el: kind === 'addphoto' ? control : null }), {
    querySelectorAll: () => [{ type: 'file' }]
  });
  assert.equal(result.inputs.length, 0);
});

test('orchestration retains baseline and waits for exact stable preview count', async () => {
  const f = fixture();
  assert.equal(await f.start(2), true);
  const baseline = f.state().baseline;
  const started = f.state().started;
  f.addUnrelated('outside');
  assert.equal(f.status(started + 500), 'WAITING_UPLOAD');
  f.addPhoto('blob:first');
  f.addPhoto('blob:first');
  assert.equal(f.status(started + 4000), 'WAITING_UPLOAD');
  assert.equal(await f.start(2), false);
  assert.equal(f.state().baseline, baseline);
  f.addPhoto('blob:second');
  assert.equal(f.status(started + 5000), 'WAITING_UPLOAD');
  assert.equal(f.status(started + 8000), 'PHOTO_VERIFIED');
  assert.deepEqual(f.stats(), [1, 0]);
});

test('unknown CDP delivery with partial previews expires without replay', async () => {
  const f = fixture({ cdp: { ok: false, error: 'TIMEOUT' } });
  assert.equal(await f.start(2), true);
  f.addPhoto('blob:partial');
  assert.equal(f.status(f.state().started + 25000), 'PHOTO_FAILED');
  assert.equal(await f.start(2), false);
  assert.deepEqual(f.stats(), [1, 0]);
});

for (const single of [false, true]) {
  test(`one photo dispatches bubbling input/change through the upload entry point (multiple=${!single})`, async () => {
    const f = fixture({ single, eventPreview: true });
    const other = fixture({ single, eventPreview: true });
    assert.equal(await f.start(1), true);
    const started = f.state().started;
    assert.deepEqual(f.inputEvents, ['input', 'change']);
    assert.equal(f.input.files[0].name, 'f.png');
    assert.equal(f.status(started), 'WAITING_UPLOAD');
    assert.equal(await f.start(1), false);
    assert.equal(f.status(started + 3000), 'PHOTO_VERIFIED');
    assert.deepEqual(f.inputEvents, ['input', 'change']);
    assert.deepEqual(f.stats(), [0, 0]);
    assert.deepEqual(other.inputEvents, []);
    assert.equal(other.state(), undefined);
  });
}

test('one photo without preview expires without dispatching again', async () => {
  const f = fixture();
  assert.equal(await f.start(1), true);
  f.addUnrelated('blob:outside');
  assert.equal(f.status(f.state().started + 25000), 'PHOTO_FAILED');
  assert.equal(await f.start(1), false);
  assert.deepEqual(f.inputEvents, ['input', 'change']);
  assert.deepEqual(f.stats(), [0, 0]);
});

test('pre-dispatch rejection arms one native click without resetting baseline', async () => {
  const f = fixture({ cdp: { ok: false, dispatched: false } });
  assert.equal(await f.start(2), true);
  assert.equal(f.state().phase, 'armed');
  assert.equal(await f.start(2), false);
  assert.deepEqual(f.stats(), [1, 1]);
});

test('CDP success without React reaction fails closed without replay or fallback', async t => {
  const f = fixture();
  assert.equal(await f.start(2), true);
  assert.equal(f.state().phase, 'sent');
  assert.equal(f.state().via, 'cdp');
  // Kiriman CDP tak diketahui: tidak ada pratinjau, tidak ada React state -> gagal tanpa fallback/replay.
  assert.equal(f.status(f.state().started + 25000), 'PHOTO_FAILED');
  assert.equal(await f.start(2), false);
  assert.deepEqual(f.stats(), [1, 0]);
  assert.equal(f.state().phase, 'failed');
});

test('single-photo preview remains observable after photo area remounts in the same form', async () => {
  const f = fixture();
  assert.equal(await f.start(1), true);
  f.replacePhotoArea();
  f.addPhoto('blob:remounted');
  const started = f.state().started;
  assert.equal(f.status(started + 500), 'WAITING_UPLOAD');
  assert.equal(f.status(started + 3500), 'PHOTO_VERIFIED');
  assert.deepEqual(f.stats(), [0, 0]);
});

test('two independent photo screens verify a nested CDP preview or fail closed without replay', async () => {
  const screens = [fixture({ cdpOnly: true, nestedPreview: true }), fixture({ cdpOnly: true, nestedPreview: true })];
  for (const screen of screens) {
    assert.equal(await screen.start(1), true);
    assert.equal(screen.fileCount(), 1);
    assert.equal(screen.status(screen.state().started + 500), 'WAITING_UPLOAD');
    assert.equal(screen.state().previewNew, 0);
    screen.addPhoto('https://example.invalid/add-photo-icon.png');
  }
  const [withPreview, withHiddenPreview] = screens;
  withPreview.addPhoto('blob:fixture-upload');
  withHiddenPreview.addPhoto('blob:fixture-upload', 'hidden');
  assert.equal(withPreview.status(withPreview.state().started + 1000), 'WAITING_UPLOAD');
  assert.equal(withHiddenPreview.status(withHiddenPreview.state().started + 1000), 'WAITING_UPLOAD');
  assert.equal(withPreview.status(withPreview.state().started + 4000), 'PHOTO_VERIFIED');
  assert.equal(withHiddenPreview.status(withHiddenPreview.state().started + 4000), 'WAITING_UPLOAD');
  assert.equal(withHiddenPreview.state().previewNew, 0);
  assert.equal(withHiddenPreview.status(withHiddenPreview.state().started + 25000), 'PHOTO_FAILED');
  for (const screen of screens) assert.deepEqual(screen.stats(), [1, 0]);
});

test('Excel photo lookup requires the exact filename and explains a missing extension dot', () => {
  const source = app.slice(app.indexOf('    function resolvePhotoRefs('), app.indexOf('    // Membaca file foto satu baris Excel'));
  const exact = 'Untitled design (3).png';
  const mistyped = 'Untitled design (3)png';
  const resolve = vm.runInNewContext(source + '\nresolvePhotoRefs', {
    IMG_EXT: /\.(?:png)$/i,
    nodeModules: () => ({ path, fs: { statSync(candidate) {
      if (path.basename(candidate) !== exact) throw new Error('missing');
      return { isDirectory: () => false, isFile: () => true };
    } } })
  });
  const invalid = resolve(mistyped, 'fixture');
  assert.equal(invalid.files.length, 0);
  assert.match(invalid.missing[0], /cek titik sebelum ekstensi/);
  assert.equal(resolve(exact, 'fixture').files[0], path.join('fixture', exact));
});

test('linked single input sends five files with a verified preview between sends', async () => {
  const f = fixture({ single: true });
  assert.equal(await f.start(5), true);
  assert.equal(f.state().phase, 'verified');
  assert.equal(f.state().singlePreviews.size, 5);
  assert.deepEqual(f.stats(), [5, 0]);
});

test('linked single input stops after a dispatch without a new preview', async () => {
  const f = fixture({ single: true, previewLimit: 1 });
  assert.equal(await f.start(5), false);
  assert.equal(f.state().phase, 'failed');
  assert.equal(f.state().singlePreviews.size, 1);
  assert.deepEqual(f.stats(), [2, 0]);
});

test('preview present before start aborts before any CDP or click', async () => {
  const f = fixture();
  f.addPhoto('blob:already');
  assert.equal(await f.start(2), false);
  assert.deepEqual(f.stats(), [0, 0]);
  // Persiapan menemukan pratinjau sebelum unggah: baseline tidak kosong, tidak ada penanda CDP.
  assert.equal(f.state().phase, 'prepared');
  assert.ok(f.state().baseline.size > 0);
  assert.ok(!('data-sm-photo-target' in f.input));
  assert.equal(await f.start(2), false);
  assert.deepEqual(f.stats(), [0, 0]);
});

test('non-blob preview URLs count as verified previews', async () => {
  const f = fixture({ cdp: { ok: true, dispatched: true } });
  assert.equal(await f.start(1), true);
  const started = f.state().started;
  f.addPhoto('https://example.com/photo.jpg');
  assert.equal(f.status(started + 500), 'WAITING_UPLOAD');
  assert.equal(f.status(started + 4000), 'PHOTO_VERIFIED');
});

test('multi-input page refuses prepare with no CDP mark and no replay', async () => {
  const f = fixture({ cdp: { ok: false, dispatched: false }, twoInputs: true });
  assert.equal(await f.start(1), false);
  assert.deepEqual(f.stats(), [0, 0]);
  assert.equal(f.state(), undefined);
});

test('fallback #2 runs only after fallback #1 verifiably fails', async () => {
  const f = fixture({ cdp: { ok: false, dispatched: false } });
  assert.equal(await f.start(2), true);
  assert.equal(f.state().phase, 'armed');
  assert.equal(await f.start(2), false);
  assert.deepEqual(f.stats(), [1, 1]);
  // Klik #1 tidak menghasilkan pratinjau -> mesin fase turun ke percobaan #2.
  assert.equal(f.status(f.state().started + 25000), 'PHOTO_RETRY_2');
  assert.equal(f.state().phase, 'assign2');
  const assigned = await f.runAssign(2);
  assert.equal(assigned, true);
  assert.equal(f.state().phase, 'sent2');
  assert.deepEqual(f.counts(), { calls: 1, clicks: 1, assigns: 1, drops: 0 });
  assert.deepEqual(f.inputEvents, ['input', 'change']);
  assert.equal(f.input.files.length, 2);
});

test('fallback #3 runs only after fallback #2 verifiably fails', async () => {
  const f = fixture({ cdp: { ok: false, dispatched: false } });
  assert.equal(await f.start(2), true);
  assert.equal(f.status(f.state().started + 25000), 'PHOTO_RETRY_2');
  // #2 ambigu: input terkait tidak persis satu -> gagal-close ke percobaan #3.
  f.state().inputs = [];
  assert.equal(await f.runAssign(2), false);
  assert.equal(f.state().phase, 'drop3');
  assert.equal(f.status(f.state().started), 'PHOTO_RETRY_3');
  assert.equal(await f.runDrop(2), true);
  assert.equal(f.state().phase, 'sent3');
  assert.deepEqual(f.counts(), { calls: 1, clicks: 1, assigns: 0, drops: 1 });
  assert.deepEqual(f.controlEvents, ['dragenter', 'dragover', 'drop']);
});

test('retry does not duplicate photos when previews appear mid-retry', async () => {
  const f = fixture({ cdp: { ok: false, dispatched: false } });
  assert.equal(await f.start(2), true);
  assert.equal(f.status(f.state().started + 25000), 'PHOTO_RETRY_2');
  // Pratinjau muncul di antara percobaan: verifikasi dipatok sebelum fallback #2 jalan.
  f.addPhoto('blob:late');
  f.addPhoto('blob:late-second');
  assert.equal(f.status(f.state().started), 'PHOTO_RETRY_2');
  assert.equal(f.status(f.state().started + 4000), 'PHOTO_VERIFIED');
  assert.equal(f.state().phase, 'verified');
  // Ulangi start & skrip fallback: tidak ada file tambahan, tidak ada pengiriman ganda.
  assert.equal(await f.start(2), false);
  assert.equal(await f.runAssign(2), false);
  assert.equal(await f.runDrop(2), false);
  assert.equal(f.input.files.length, 0);
  assert.deepEqual(f.inputEvents, []);
  assert.deepEqual(f.counts(), { calls: 1, clicks: 1, assigns: 0, drops: 0 });
  assert.equal(f.status(f.state().started + 5000), 'PHOTO_VERIFIED');
});

test('registered IPC routes parallel guests and refuses zero or multiple marks', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r44-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const files = ['a.png', 'b.png'].map(name => path.join(dir, name));
  for (const file of files) fs.writeFileSync(file, 'fixture');
  const sender = {};
  const dispatched = [];
  let handler;
  const guests = new Map([1, 2, 3, 4].map(id => [id, {
    hostWebContents: sender, isDestroyed: () => false,
    debugger: {
      isAttached: () => false, attach() {}, detach() {},
      async sendCommand(command, args) {
        if (command === 'DOM.getDocument') return { root: { nodeId: id } };
        if (command === 'DOM.querySelectorAll') {
          assert.equal(args.selector, 'input[type="file"][data-sm-photo-target="1"]');
          return { nodeIds: id === 3 ? [] : id === 4 ? [40, 41] : [id * 10] };
        }
        if (command === 'DOM.setFileInputFiles') dispatched.push([id, args.nodeId, args.files[0]]);
      }
    }
  }]));
  const context = { fs, path, webContents: { fromId: id => guests.get(id) }, ipcMain: { handle: (_, fn) => { handler = fn; } } };
  vm.runInNewContext(main.slice(main.indexOf('const UPLOAD_IMAGE_EXT'), main.indexOf('function createWindow()')) + '\nregisterMarketplaceUploadIpc();', context);
  const invoke = (id, file, owner = sender) => handler({ sender: owner }, { webContentsId: id, files: [file] });
  const results = await Promise.all([invoke(1, files[0]), invoke(2, files[1]), invoke(3, files[0]), invoke(4, files[1]), invoke(1, files[0], {})]);
  assert.deepEqual(results.map(result => result.ok), [true, true, false, false, false]);
  assert.deepEqual(dispatched, [[1, 10, files[0]], [2, 20, files[1]]]);
});
