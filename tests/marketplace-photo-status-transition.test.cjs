'use strict';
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
  test(`fields precede first photo delivery and publication requires verification (${categoryState || phase})`, async () => {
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
        assert.equal(window.__locVerified, true);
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
      assert.deepEqual(events, ['title', 'desc']);
      return;
    }
    if (localLabel) {
      assert.deepEqual(events, localAmbiguous ? ['title', 'price', 'desc'] :
        ['title', 'price', 'desc', 'open', 'category', 'location', 'delivery', 'publish']);
      return;
    }
    if (custom) {
      assert.deepEqual(events, ['title', 'desc', 'category', 'price', 'location', 'delivery', 'publish']);
      return;
    }
    assert.deepEqual(events.slice(0, 3), ['title', 'price', 'desc']);
    if (['missing', 'ambiguous', 'reverted'].includes(categoryState)) {
      assert.ok(events.slice(3).every(event => event === 'category'));
      assert.equal(events.includes('category'), categoryState === 'reverted');
    } else {
      assert.deepEqual(events.slice(3, 6), ['category', 'location', 'delivery']);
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
