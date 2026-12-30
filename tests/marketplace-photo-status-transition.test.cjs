'use strict';

// Synthetic production trace fixture, driven by page stubs and a fake clock.
async function makePostTrace(source, enabled = false, outcome = 'verified') {
  const extract = (a, b) => {
    const i = source.indexOf(a), j = source.indexOf(b, i);
    assert.ok(i >= 0 && j > i, a);
    return source.slice(i, j);
  };
  let now = 100000, typeIndex = 0;
  const delays = [], events = [], logs = [], readiness = [];
  const page = { location: { pathname: '/marketplace/create' }, __typePlan: null, __locVerified: false, __marketplacePhoto: null };
  class FakeDate extends Date { constructor(...args) { super(...(args.length ? args : [now])); } static now() { return now; } }
  const advance = ms => { delays.push(ms); now += ms; };
  const statuses = ['NEED_TYPING', 'NEED_TYPING', 'NEED_TYPING', 'NEED_LOCATION', 'VERIFY_LOCATION', 'NEED_PHOTOS', outcome === 'verified' ? 'PHOTO_VERIFIED' : 'PHOTO_FAILED'];
  const host = vm.createContext({
    Date: FakeDate, Math: Object.create(Math), JSON, console: { warn() {}, error() {}, log() {} }, MARKETPLACE_HOME: 'fixture://home', ACC_STATE: {}, MAX_JOB_ATTEMPTS: 3,
    rand: min => min, sleep: async ms => advance(ms), setTimeout: (_fn, ms) => advance(ms), humanWait: async ms => advance(ms), waitForWebviewLoad: async () => {},
    safeExec: async (_wv, script) => {
      if (typeof script !== 'string') return null;
      if (script === 'window.__typePlan') return page.__typePlan;
      if (script.includes('[role="status"]')) return false;
      if (script.includes('const state = window.__marketplacePhoto')) return { connected: true, files: 2, assigned: 2, previews: outcome === 'verified' ? 2 : 0, expected: 2 };
      if (script.startsWith('(() => {') || script.startsWith('Array.from(')) return false;
      if (script === 'window.__locVerified = true;') { page.__locVerified = true; return true; }
      if (script.includes('window.__marketplacePhoto ? String')) return 'uploading';
      if (script.includes('window.__marketplacePhoto && window.__marketplacePhoto.via')) return 0;
      if (script.includes('findListingLocationFieldInPage')) return { text: 'Bandung' };
      if (script.includes('buildMarketplacePhotoResetScript')) return true;
      const status = statuses.shift();
      if (status === 'NEED_TYPING') page.__typePlan = { field: ['title', 'price', 'desc'][typeIndex], text: ['Synthetic title', '125000', 'Description'][typeIndex++] };
      return status || (outcome === 'verified' ? 'PHOTO_VERIFIED' : 'PHOTO_FAILED');
    },
    typeIntoField: async (_wv, plan) => { events.push(['type', plan.field, plan.text]); return true; },
    marketplaceControl: () => ({ el: null, ambiguous: false, candidateCount: 0 }), photoPreviewSnapshot() {}, marketplacePhotoStatus: () => 'PHOTO_VERIFIED', resolvePhotoTarget() {},
    buildFillScript: (data, submit, diagnostics) => { events.push(['fill', Boolean(data.title), Boolean(data.price), Boolean(data.desc), data.photoCount, submit, diagnostics]); return 'synthetic-fill'; },
    marketplaceCategoryDiagnosticLogger: () => () => {}, marketplaceCategoryV2Logger: () => () => {}, buildMarketplacePhotoResetScript: () => 'true', buildCenterScript: () => null,
    inPage: () => 'findListingLocationFieldInPage', findListingLocationFieldInPage() {}, locOk: () => true, withTimeout: promise => promise,
    selectListingLocation: async (_wv, location, _sp, query) => { events.push(['location', location, query]); return { ok: true, state: 'selected' }; },
    ensureMarketplacePhotoReadiness: async (_wv, photos, sp, log) => {
      readiness.push({ photos: photos.map(photo => ({ path: photo.path, data: photo.data })), mult: sp.mult, logger: typeof log });
      events.push(['readiness', photos.length]);
      page.__marketplacePhoto = { phase: 'uploading', inputs: [{ isConnected: true, files: { length: photos.length } }], assignedFileCount: photos.length, expected: photos.length, previewNew: outcome === 'verified' ? photos.length : 0 };
      return { ok: true };
    },
    finishAfterPublish: async () => events.push(['finish']), driveMarketplacePhotoFallback: async () => {}, logPhoto: (_name, line) => logs.push(line), followRunningCard() {},
    setCardState: (_id, state) => events.push(['card', state]), marketplaceTargetReady: async () => 'ready', waitUntilAccountReady: async () => true, loadRowPhotos: async () => ({ items: [], missing: [] }),
    sessionStorage: { removeItem() {}, setItem() {}, getItem: () => null }, window: page, document: { querySelectorAll: () => [], querySelector: () => null }, realClickWebview: () => false
  });
  let post = extract('    async function postOneListing(', '    async function runAccountQueue(');
  post = post.replace('}, false, true);', `}, false, ${enabled});`);
  const helpers = extract('    function marketplacePhotoStatus(', '    function buildPhotoCdpPrepareScript(') + '\n' + extract('    function marketplaceCategoryDiagnosticLogger(', '    // Antrean 1 layer:');
  const queue = extract('    async function runAccountQueue(', '    function setRunUi(');
  vm.runInContext(helpers + '\n' + post + '\n' + queue, host);
  const acc = { id: 'fixture-account', name: 'Fixture', groupId: 'fixture-group' }, run = { cancelled: false }, sp = { mult: 1 };
  const data = { title: 'Synthetic title', price: '125000', desc: 'Description', location: 'Bandung', categoryTarget: 'Home' };
  const photos = [{ path: 'one.jpg', data: 'photo-one' }, { path: 'two.jpg', data: 'photo-two' }];
  const wv = { isConnected: true, loadURL: url => events.push(['navigate', url]), clearHistory() {} };
  const result = await vm.runInContext('runAccountQueue(acc, [{ data }], { requireReady: true, run, sp, manualPhotos: photos }, wv)', Object.assign(host, { acc, run, sp, data, photos, wv }));
  return { result, events, logs, delays, readiness };
}
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const app = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');

function sourceBetween(start, end) {
  const first = app.indexOf(start);
  const last = app.indexOf(end, first);
  assert.ok(first >= 0 && last > first);
  return app.slice(first, last);
}

for (const route of ['nearby', 'search', 'missing', 'wrong displayed value']) {
  test(`listing location: ${route}`, async () => {
    const actions = [];
    const fixture = vm.createContext({
      humanWait: async () => {},
      inPage: fn => fn.name,
      realClickWebview: (_, point) => { actions.push(point.field ? 'open' : 'pick'); return true; },
      focusMarkedAndType: async () => { actions.push('type'); return { ok: true }; },
      buildCenterScript: () => 'confirm',
      marketplaceControl() {}, findListingLocationFieldInPage() {}, findPickerSearchInputInPage() {},
      findLocationSearchInputInPage() {}, markExistingInputsInPage() {}, prepareTargetInPage() {}, pageStateInPage() {},
      safeExec: async (_, script) => {
        if (script === 'findListingLocationFieldInPage') return { text: actions.includes('pick') && route !== 'wrong displayed value' ? 'Bandung, Jawa Barat' : 'Bandung Barat' };
        if (script === 'prepareTargetInPage') return { hit: true, field: true };
        if (script === 'pageStateInPage') return { isForm: true };
        if (script.startsWith('(findLocationSearchInputInPage')) return { tag: 'INPUT' };
        if (script.startsWith('(function listingLocationOptionInPage')) {
          return route === 'nearby' || route === 'wrong displayed value' || (route === 'search' && actions.includes('type')) ? { hit: true } : null;
        }
        return null;
      }
    });
    const select = vm.runInContext(sourceBetween('    function locOk(', '    // Saran lokasi yang paling cocok') +
      sourceBetween('    function listingLocationOptionInPage(', '    // Bila pemilihan lokasi macet') + '\nselectListingLocation', fixture);
    const result = await select({}, 'Bandung', { mult: 1 });
    assert.equal(result.ok, route === 'nearby' || route === 'search');
    assert.deepEqual(actions, route === 'missing' ? ['open', 'type'] : route === 'search' ? ['open', 'type', 'pick'] : ['open', 'pick']);
  });
}

for (const [phase, result, publishes, categoryState] of [
  ['verified', 'OK', 1],
  ['verified', 'OK', 1, 'custom picker'],
  ['verified', 'OK', 1, 'wrapped Kategori'],
  ['verified', 'CATEGORY_MANUAL_REQUIRED', 0, 'ambiguous wrapped Kategori'],
  ['failed', 'GAGAL: foto', 0],
  ['prepared', 'GAGAL: foto', 0],
  ['verified', 'CATEGORY_MANUAL_REQUIRED', 0, 'missing'],
  ['verified', 'CATEGORY_MANUAL_REQUIRED', 0, 'ambiguous'],
  ['verified', 'CATEGORY_MANUAL_REQUIRED', 0, 'list missing'],
  ['verified', 'CATEGORY_MANUAL_REQUIRED', 0, 'reverted'],
  ['verified', 'CATEGORY_MANUAL_REQUIRED', 0, 'reset after upload'],
  ['verified', 'CATEGORY_MANUAL_REQUIRED', 0, 'reset before dispatch']
]) {
  test(`photo delivery precedes fields and publication requires verification (${categoryState || phase})`, async () => {
    const d = { title: 'PRIVATE_TITLE', price: '100', desc: 'PRIVATE_DESC', location: 'City', categoryTarget: 'PRIVATE_CATEGORY' };
    const events = [];
    const diagnostics = [];
    const fields = Object.fromEntries(['title', 'price', 'description'].map(id => [id, {
      id, tagName: id === 'description' ? 'TEXTAREA' : 'INPUT', type: 'text', value: '',
      getAttribute: () => null, matches: () => false, closest: () => null, setAttribute() {}, focus() {},
      getBoundingClientRect: () => ({ width: 1, height: 1 })
    }]));
    const option = { textContent: d.categoryTarget, value: 'PRIVATE_VALUE', matches: () => false };
    const otherOption = { ...option, textContent: 'Other' };
    let listOpen = false;
    const localLabel = categoryState?.endsWith('wrapped Kategori');
    const localAmbiguous = categoryState === 'ambiguous wrapped Kategori';
    const custom = localLabel || categoryState === 'custom picker' || categoryState === 'list missing';
    const customOption = { ...option, focus() {}, dispatchEvent(event) {
      if (event.type !== 'click') return;
      listOpen = false;
      category.textContent = d.categoryTarget;
      events.push('category');
    } };
    const list = { querySelectorAll: () => [customOption], getBoundingClientRect: () => ({ width: 1, height: 1 }), closest: () => null };
    const category = { ...fields.title, id: 'PRIVATE_ID', tagName: custom ? 'BUTTON' : 'SELECT', textContent: 'PRIVATE_TEXT', options: [otherOption, option], selectedIndex: 0,
       getAttribute: name => !localLabel && name === 'aria-labelledby' ? 'category-label PRIVATE_ATTR' : null,
      get selectedOptions() { return [this.options[this.selectedIndex]]; },
      set value(value) { this.selectedIndex = this.options.findIndex(item => item.value === value); },
      dispatchEvent(event) {
        if (custom && event.type === 'click') {
          if (localLabel) events.push('open');
          listOpen = true;
          return;
        }
        if (event.type !== 'change') return;
        events.push('category');
        if (categoryState === 'reverted' || (window.__marketplacePhoto && categoryState?.startsWith('reset'))) {
          this.selectedIndex = 0;
        }
      }
    };
    const label = { ...fields.title, tagName: 'SPAN', textContent: 'Kategori' };
    const labelWrap = { textContent: 'Kategori Required', children: [label], contains: el => el === label };
    const otherControl = { ...category, dispatchEvent(event) { if (event.type === 'click') events.push('wrong control'); } };
    const unlabeledControl = { ...otherControl, getAttribute: () => null };
    const triggerWrap = { textContent: '', children: localAmbiguous ? [category, otherControl] : [category],
      contains: el => el === category || (localAmbiguous && el === otherControl) };
    const field = { children: [labelWrap, triggerWrap] };
    if (localLabel) {
      label.parentElement = labelWrap;
      labelWrap.parentElement = triggerWrap.parentElement = field;
      labelWrap.nextElementSibling = triggerWrap;
      category.parentElement = triggerWrap;
      if (localAmbiguous) otherControl.parentElement = triggerWrap;
    }
    const publish = { focus() {}, dispatchEvent(event) { if (event.type === 'click') events.push('publish'); } };
    const window = {};
    const sessionStorage = new Map();
    let now = 10000;
    const Date = { now: () => now };
    class Event { constructor(type) { this.type = type; } }
    const page = vm.createContext({ window, Date, Event, PointerEvent: Event, MouseEvent: Event,
      sessionStorage: { getItem: key => sessionStorage.get(key), setItem: (key, value) => sessionStorage.set(key, value), removeItem: key => sessionStorage.delete(key) },
      getComputedStyle: () => ({ visibility: 'visible' }),
      document: { querySelector: () => null,
        getElementById: id => ({ textContent: id === 'category-label' ? 'Category' : 'Other' }),
        querySelectorAll: selector => selector === 'input, textarea' ? Object.values(fields).filter(field => !custom || localLabel || field.id !== 'price' || events.includes('category')) :
          selector === 'span, div, label' && localLabel ? [label] :
          selector.includes('listbox') ? (listOpen && categoryState !== 'list missing' ? [list] : []) :
          selector.startsWith('select') && categoryState === 'missing' ? (selector === 'select' ? [] : [unlabeledControl, { ...unlabeledControl }]) :
          selector.startsWith('select') ?
            (selector === 'select' && localLabel ? [] : localLabel ? [category, otherControl] :
              categoryState === 'ambiguous' ? Array.from({ length: 12 }, () => ({ ...category })) : [category]) : [] },
      publish, placeholder: { ...fields.title, tagName: 'BUTTON' }
    });
    const host = vm.createContext({ Date, MARKETPLACE_HOME: 'fixture', ACC_STATE: {},
      marketplaceControl: function (kind) { return { el: kind === 'publish' ? publish :
        kind === 'option' && arguments[1]?.querySelectorAll ? arguments[1].querySelectorAll()[0] :
        kind === 'category' && document.querySelectorAll('select').length ? placeholder : null }; },
      resolvePhotoTarget: function () {}, photoPreviewSnapshot: function () {},
      logPhoto(name, line) {
        if (line.startsWith('[marketplace-category-diag v1] ')) diagnostics.push([name, line]);
      }, waitForWebviewLoad: async () => {}, humanWait: async () => {},
      buildMarketplacePhotoResetScript: () => 'true',
      sleep: async ms => { now += ms; }, setTimeout(fn, ms) { now += ms; fn(); }, console,
      safeExec: async (_, script) => {
        if (!script.startsWith('Array.from(document.querySelectorAll(\'[role="status"]')) return vm.runInContext(script, page);
        if (categoryState === 'reset before dispatch') category.selectedIndex = 0;
        return events.includes('publish');
      },
      typeIntoField: async (_, plan) => {
        fields[plan.field === 'desc' ? 'description' : plan.field].value = plan.text;
        events.push(plan.field);
        return true;
      },
      inPage: () => '({ text: "City" })', findListingLocationFieldInPage() {}, locOk: () => true,
      withTimeout: promise => promise,
      selectListingLocation: async () => { events.push('location'); return { ok: true }; },
      ensureMarketplacePhotoReadiness: async () => {
        events.push('delivery');
        window.__marketplacePhoto = { phase };
        if (categoryState === 'reset after upload') category.selectedIndex = 0;
        return { ok: true };
      },
      finishAfterPublish: async () => {}
    });
    const post = vm.runInContext(
      sourceBetween('    function marketplacePhotoStatus(', '    function buildPhotoCdpPrepareScript(') +
      sourceBetween('    function marketplaceCategoryDiagnosticLogger(', '    // Antrean 1 layer:') + '\npostOneListing', host);
    const account = { id: 'PRIVATE_ACCOUNT_ID', name: 'PRIVATE_ACCOUNT' };
    const navigations = [];
    const view = { isConnected: true, loadURL(url) { navigations.push(url); } };
    const run = { cancelled: false };
    const sp = { mult: 1 };
    let actual;
    if (categoryState === 'missing') {
      const logs = [];
      const states = [];
      const runQueue = vm.runInNewContext(sourceBetween('    async function runAccountQueue(', '    function setRunUi(') + '\nrunAccountQueue', {
        MAX_JOB_ATTEMPTS: 3, marketplaceTargetReady: async () => 'ready', postOneListing: post,
        followRunningCard() {}, setTimeout() {}, logPhoto: (_, line) => logs.push(line),
        setCardState: (_, state, detail) => states.push([state, detail])
      });
      const outcome = await runQueue(account, [{ rowIndex: 0, data: d }, { rowIndex: 1, data: { ...d, title: 'Next row' } }],
        { requireReady: true, run, sp, manualPhotos: [{}] }, view);
      assert.equal(outcome.status, 'category-manual-required');
      assert.equal(outcome.okCount, 0);
      assert.equal(outcome.failCount, 1);
      assert.match(states.at(-1)[1], /Perlu tindakan/);
      assert.ok(logs.some(line => line.includes('publikasi secara manual')));
      assert.equal(fields.title.value, d.title);
      assert.equal(fields.price.value, d.price);
      assert.ok(!events.includes('wrong control'));
      actual = 'CATEGORY_MANUAL_REQUIRED';
    } else {
      actual = await post(account, view, d, [{}], sp, run);
    }
    assert.deepEqual(navigations, ['fixture']);
    const expectedDiagnostics = {
      missing: ['reason=missing bucket=none visible=2 candidates=0 openAttempted=false scopedLists=unchecked'],
      ambiguous: ['reason=ambiguous bucket=labeled visible=9 candidates=9 openAttempted=false scopedLists=unchecked'],
      'custom picker': ['reason=opening bucket=labeled visible=1 candidates=1 openAttempted=true scopedLists=unchecked'],
      'wrapped Kategori': ['reason=opening bucket=nearby visible=2 candidates=1 openAttempted=true scopedLists=unchecked'],
      'ambiguous wrapped Kategori': ['reason=ambiguous bucket=nearby visible=2 candidates=2 openAttempted=false scopedLists=unchecked'],
      'list missing': [
        'reason=opening bucket=labeled visible=1 candidates=1 openAttempted=true scopedLists=unchecked',
        'reason=list-check bucket=labeled visible=1 candidates=1 openAttempted=true scopedLists=0'
      ]
    };
    assert.deepEqual(diagnostics, (expectedDiagnostics[categoryState] || []).map(line => [null, `[marketplace-category-diag v1] ${line}`]));
    assert.equal(actual, result);
    if (categoryState === 'list missing') {
      assert.deepEqual(events, ['delivery', 'title', 'desc']);
      return;
    }
    if (localLabel) {
      assert.deepEqual(events, localAmbiguous ? ['delivery', 'title', 'price', 'desc'] :
        ['delivery', 'title', 'price', 'desc', 'open', 'category', 'location', 'publish']);
      return;
    }
    if (custom) {
      assert.deepEqual(events, ['delivery', 'title', 'desc', 'category', 'price', 'location', 'publish']);
      return;
    }
    if (phase !== 'verified') {
      assert.deepEqual(events, ['delivery']);
      return;
    }
    assert.deepEqual(events.slice(0, 4), ['delivery', 'title', 'price', 'desc']);
    if (['missing', 'ambiguous', 'reverted', 'reset after upload', 'reset before dispatch'].includes(categoryState)) {
      assert.ok(events.slice(4).every(event => event === 'category'));
      assert.equal(events.includes('category'), !['missing', 'ambiguous'].includes(categoryState));
    } else {
      assert.deepEqual(events.slice(4, 6), ['category', 'location']);
      assert.equal(events.filter(event => event === 'publish').length, publishes);
    }
  });
}

test('photo terminal diagnostics run once on status transition', async () => {
  const transition = app.slice(app.indexOf('        const statusChanged = status !== lastStatus;'), app.indexOf('        if ([\'NEED_TYPING\'', app.indexOf('        const statusChanged = status !== lastStatus;')));
  const handlerStart = app.indexOf("          if (status === 'WAITING_UPLOAD' && statusChanged)");
  const handler = app.slice(handlerStart, app.indexOf("          if (status === 'PHOTO_PREVIEW')", handlerStart));
  assert.ok(transition && handler);
  const logs = [];
  const context = vm.createContext({ lastStatus: null, sameSince: 0, Date, logs,
    log: message => logs.push(message), wv: {}, safeExec: async () => ({ connected: true, files: 1, assigned: null, previews: 0, expected: 1 }) });
  const run = vm.runInContext(`(async status => { ${transition} ${handler} })`, context);
  await run('WAITING_UPLOAD');
  await run('WAITING_UPLOAD');
  await run('PHOTO_FAILED');
  await run('PHOTO_FAILED');
  assert.equal(logs.filter(line => line.includes('unggah berjalan')).length, 1);
  assert.equal(logs.filter(line => line.includes('preview=timeout')).length, 1);
  assert.match(logs.find(line => line.includes('preview=timeout')), /new=0 expected=1 input=1 files=1 assigned=\?/);
});

test('actual post and queue parity, simulated timeout, and retry', async () => {
  const { execFileSync } = require('node:child_process');
  const baseline = execFileSync('git', ['show', 'HEAD:app.js'], { cwd: path.join(__dirname, '..'), encoding: 'utf8' });
  const base = await makePostTrace(baseline);
  const off = await makePostTrace(app);
  const on = await makePostTrace(app, true);
  const core = trace => JSON.stringify({ result: trace.result, events: trace.events, delays: trace.delays, readiness: trace.readiness });
  for (const trace of [base, off, on]) {
    assert.deepEqual(trace.result, { okCount: 0, failCount: 1 });
    assert.ok(trace.events.length > 0);
    assert.ok(trace.delays.some(ms => ms >= 1300), 'polling delay advances fake clock');
    assert.ok(trace.events.some(event => event[0] === 'type' && event[2]));
    assert.equal(trace.readiness.length, 1);
    assert.equal(trace.readiness[0].photos.length, 2);
    assert.equal(trace.events.filter(event => event[0] === 'fill' && event[5]).length, 0);
  }
  assert.equal(core(off), core(base));
  assert.equal(core(on), core(off));
  const timeout = await makePostTrace(app, false, 'timeout');
  assert.ok(timeout.logs.some(line => line.includes('preview=timeout')));
  assert.equal(timeout.readiness.length, 1);
  assert.equal(timeout.events.filter(event => event[0] === 'fill' && event[5]).length, 0);

  let attempts = 0;
  const retryEvents = [];
  const start = app.indexOf('    async function runAccountQueue('), end = app.indexOf('    function setRunUi(', start);
  const retryHost = vm.createContext({ MAX_JOB_ATTEMPTS: 3, Math: Object.create(Math), Date, ACC_STATE: {}, rand: min => min,
    humanWait: async ms => retryEvents.push(['wait', ms]), sleep: async () => {}, setTimeout() {}, marketplaceTargetReady: async () => 'ready', waitUntilAccountReady: async () => true,
    postOneListing: async (_acc, _wv, _data, photos) => { attempts++; retryEvents.push(['attempt', attempts, photos.length]); return attempts === 1 ? 'GAGAL: retryable fixture' : 'OK'; },
    setCardState() {}, logPhoto() {}, followRunningCard() {}, loadRowPhotos: async () => ({ items: [], missing: [] }) });
  const runQueue = vm.runInNewContext(app.slice(start, end) + '\nrunAccountQueue', retryHost);
  const retry = await runQueue({ id: 'retry', name: 'Retry', groupId: 'retry' }, [{ data: { title: 'Retry', price: '100' } }],
    { requireReady: true, run: { cancelled: false }, sp: { mult: 1 }, manualPhotos: [{ path: 'retry.jpg' }] }, { isConnected: true });
  assert.equal(attempts, 2);
  assert.deepEqual(retryEvents.filter(event => event[0] === 'attempt'), [['attempt', 1, 1], ['attempt', 2, 1]]);
  assert.equal(retry.okCount, 1);
  assert.equal(retry.failCount, 0);
});
