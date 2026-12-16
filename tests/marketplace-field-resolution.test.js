const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const app = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');
const routingStart = app.indexOf('    function marketplaceQueueView(');
const queueSource = app.slice(routingStart, app.indexOf('      const run = { cancelled: false, finished: false };', routingStart)) + `
      handoff(activeAccounts, queues);
    }`;
const loaderStart = app.indexOf('    window.smLoadRowsToMarketplace =');
const loaderSource = app.slice(loaderStart, app.indexOf('    window.smLoadRowsToCarousell =', loaderStart));

async function queueListing(ids, currentIds, laterIds = [], initialMode = 'manual') {
  const mode = { value: initialMode };
  const accounts = currentIds.map(id => ({ id }));
  const alerts = [];
  const jobs = [];
  const context = vm.createContext({
    window: {}, excelRows: [], excelBaseDir: '', currentExcelIndex: 0, currentRun: null,
    accountList: accounts, FB_GROUPS: [{ id: 'active' }], FB_ACTIVE: 'active',
    fbAllowed: () => true, fbGridId: () => 'grid', CSS: { escape: value => value },
    applyExcelRow() {}, stripPlus: value => value,
    document: {
      querySelectorAll: selector => accounts.filter(account => selector === '#wv-' + account.id),
      getElementById: id => id === 'excel-mode' ? mode : id === 'grid' ? { contains: account => accounts.includes(account) } : { value: '1000' }
    },
    getExcelMode: () => mode.value, readMarketplacePhotos: async () => [], getSpeed: () => 1,
    alert: message => alerts.push(message),
    handoff: (selected, queues) => selected.forEach((account, i) => queues[i].forEach(job => jobs.push([account.id, job.data.title])))
  });
  vm.runInContext(queueSource + loaderSource, context);
  context.window.smLoadRowsToMarketplace([{ title: 'Saved listing', price: '2000', facebookTargetAccountIds: ids }]);
  accounts.push(...laterIds.map(id => ({ id })));
  await vm.runInContext('postToAllBrowsers()', context);
  return { alerts, jobs };
}

test('a single listing resets old split mode and queues current form values on each target', async () => {
  const result = await queueListing(['a', 'b'], ['a', 'b'], [], 'split');
  assert.deepEqual(result.alerts, []);
  assert.deepEqual(result.jobs, [['a', '1000'], ['b', '1000']]);
});

test('Marketplace queue rejects explicit empty snapshots and missing cross-group targets', async () => {
  const empty = await queueListing([], ['current']);
  assert.deepEqual(empty.jobs, []);
  assert.match(empty.alerts[0], /Pilih akun target/);
  const crossGroup = await queueListing(['current', 'other-group'], ['current']);
  assert.deepEqual(crossGroup.jobs, []);
  assert.match(crossGroup.alerts[0], /tidak tersedia/);
});

test('Marketplace queue excludes accounts added after listing load', async () => {
  assert.deepEqual(await queueListing(['selected'], ['selected'], ['added']), {
    alerts: [], jobs: [['selected', '1000']]
  });
});
function routingFixture() {
  const calls = [];
  const accounts = [{ id: 'a' }];
  const other = [{ id: 'b' }];
  const popoutWins = {};
  const root = {};
  const child = { opener: root, closed: false };
  const groups = [{ id: 'g1' }, { id: 'g2' }];
  // Kesiapan target mengikuti logika asli marketplaceTargetReady; popout
  // mengekspos marketplaceQueueView sebagai global window seperti app.js.
  const ownerSource = app.slice(routingStart, app.indexOf('    async function postToAllBrowsers()', routingStart));
  let closeOnDispatch = false;
  let onWait = () => {};
  const rendered = [];
  const views = {};
  for (const [window, groupId, list, id] of [[root, 'g1', accounts, 'a'], [child, 'g2', other, 'b']]) {
    const makeView = () => ({
      isConnected: true, __domReady: true, partition: 'persist:fb_session_static_' + id,
      url: 'https://m.facebook.com/marketplace/', getURL() { return this.url; },
      getAttribute() { return this.partition; }
    });
    views[id] = makeView();
    const context = vm.createContext({
      window, POPOUT: window === child ? 'facebook' : '', POPOUT_GID: window === child ? groupId : '', popoutWins: window === root ? popoutWins : {},
      FB_GROUPS: groups, FB_ACTIVE: groupId, accountList: list, currentRun: null,
      fbAllowed: group => group === groupId, fbGridId: group => group, fbAccKey: group => group,
      localStorage: { getItem: group => JSON.stringify(group === 'g1' ? accounts : other) },
      CSS: { escape: value => value }, document: {
        querySelectorAll: selector => selector === '#wv-' + id && views[id] ? [views[id]] : [],
        getElementById: group => group === groupId ? { contains: el => el === views[id] } : null
      }, setInterval, clearInterval, URL,
      sleep: async () => onWait(views[id]),
      checkAccountReady: async () => 'ready',
      renderGridCard(account, group, options) {
        assert.equal(account.id, id);
        assert.equal(group, groupId);
        assert.equal(options.queueTarget, true);
        rendered.push(id);
        views[id] = makeView();
        views[id].__domReady = false;
      },
      fbPlaceGrids() {},
      setRunUi: on => calls.push([groupId, on]),
      runAccountQueue: async (account, queue, ctx, selectedView) => {
        assert.equal(selectedView, views[id]);
        calls.push([groupId, account.id, queue[0]?.data?.title, selectedView.partition]);
        if (closeOnDispatch) {
          window.closed = true;
          await new Promise(() => {});
        }
      }
    });
    vm.runInContext(ownerSource + '\nObject.assign(window, { marketplaceQueueOwner, marketplaceQueueView, marketplaceQueueDispatch, marketplaceQueueRoute, marketplaceQueueAccounts });', context);
  }
  popoutWins['facebook:g2'] = child;
  const select = ids => root.marketplaceQueueAccounts(accounts, [{ facebookTargetAccountIds: ids }]);
  const send = (account, origin = root, run = { cancelled: false }) => origin.marketplaceQueueRoute({ ...account, owner: origin.marketplaceQueueOwner(account.groupId) }, [{ rowIndex: 0, data: { title: 'Synthetic', price: '100' } }], { run });
  return { calls, accounts, other, select, send, child, views, rendered,
    onWait(callback) { onWait = callback; }, closeDuringDispatch() { closeOnDispatch = true; } };
}

test('Marketplace queue dispatches only snapshot targets through owning windows and partitions', async () => {
  const fixture = routingFixture();
  const selected = fixture.select(['a', 'b']);
  fixture.other.push({ id: 'later' });
  assert.equal(await fixture.send(selected[0], fixture.child), 'finished');
  assert.equal(await fixture.send(selected[1]), 'finished');
  assert.deepEqual(fixture.calls, [
    ['g1', true], ['g1', 'a', 'Synthetic', 'persist:fb_session_static_a'], ['g1', false],
    ['g2', true], ['g2', 'b', 'Synthetic', 'persist:fb_session_static_b'], ['g2', false]
  ]);
});

test('Marketplace queue loads one unloaded cross-group view and shares concurrent dispatch', async () => {
  const fixture = routingFixture();
  const [selected] = fixture.select(['b']);
  delete fixture.views.b;
  let ready;
  fixture.onWait(view => new Promise(resolve => {
    ready = () => { view.__domReady = true; resolve(); };
  }));
  const run = { cancelled: false };
  const first = fixture.send(selected, undefined, run);
  const duplicate = fixture.send(selected, undefined, run);
  assert.equal(await fixture.send(selected), 'owner-busy');
  assert.deepEqual(fixture.rendered, ['b']);
  assert.deepEqual(fixture.calls, [['g2', true]]);
  ready();
  assert.deepEqual(await Promise.all([first, duplicate]), ['finished', 'finished']);
  assert.deepEqual(fixture.calls, [
    ['g2', true], ['g2', 'b', 'Synthetic', 'persist:fb_session_static_b'], ['g2', false]
  ]);
});

test('Marketplace queue accepts the selected signed-in Facebook view from the feed', async () => {
  const fixture = routingFixture();
  const [selected] = fixture.select(['b']);
  fixture.views.b.url = 'https://m.facebook.com/';
  assert.equal(await fixture.send(selected), 'finished');
  fixture.views.b.url = 'https://example.test/';
  assert.equal(await fixture.send(selected), 'view-unavailable');
});

test('Marketplace queue reports login and detached views before job handoff', async () => {
  const fixture = routingFixture();
  const [selected] = fixture.select(['b']);
  delete fixture.views.b;
  fixture.onWait(view => {
    view.__domReady = true;
    view.url = 'https://m.facebook.com/checkpoint/';
  });
  assert.equal(await fixture.send(selected), 'login-required');
  fixture.views.b.__domReady = false;
  fixture.onWait(view => { view.isConnected = false; });
  assert.equal(await fixture.send(selected), 'view-unavailable');
  assert.deepEqual(fixture.calls, [['g2', true], ['g2', false], ['g2', true], ['g2', false]]);
});

test('Marketplace queue reports disabled, ambiguous, mismatched partition, and closed owners', async () => {
  const fixture = routingFixture();
  const [selected] = fixture.select(['b']);
  fixture.other[0].disabled = true;
  assert.throws(() => fixture.select(['b']), /tidak aktif/);
  assert.equal(await fixture.send(selected), 'account-unavailable');
  fixture.other[0].disabled = false;
  fixture.accounts.push({ id: 'b' });
  assert.throws(() => fixture.select(['b']), /tidak unik/);
  fixture.accounts.pop();
  fixture.views.b.partition = 'persist:fb_session_static_a';
  assert.equal(await fixture.send(selected), 'view-unavailable');
  fixture.child.closed = true;
  assert.equal(await fixture.send(selected), 'window-unavailable');
  assert.deepEqual(fixture.calls, []);
});

test('Marketplace queue finishes waiting when an owner closes during dispatch', async () => {
  const fixture = routingFixture();
  fixture.closeDuringDispatch();
  assert.equal(await fixture.send(fixture.select(['b'])[0]), 'window-unavailable');
});

test('create-route listing field wait is bounded and reports unavailable controls', () => {
  assert.ok(app.includes("Date.now() - window.__listingFieldsWaitAt < 30000"));
  assert.ok(app.includes("return 'LISTING_FIELDS_UNAVAILABLE'"));
  assert.ok(app.includes("window.__listingFieldsWaitAt = 0; sessionStorage.removeItem('__smLocDone')"));
  assert.ok(app.includes("if (status === 'LISTING_FIELDS_UNAVAILABLE')"));
  assert.ok(app.includes("result = 'GAGAL: kolom listing tidak tersedia'"));
});

const source = app.match(/function findFormFields\(\) \{[\s\S]*?\n            \}/)[0];
const generated = vm.runInNewContext('`' + source + '`');
const form = {};
function control(options = {}) {
  const { attrs = {}, disabled = false, hidden = false, ...props } = options;
  return { tagName: 'INPUT', type: 'text', form, value: '', visible: true,
    matches: () => disabled, closest: () => hidden,
    getAttribute: key => attrs[key] ?? null, ...props };
}
function resolve(controls, labels = {}) {
  return vm.runInNewContext(generated + '\nfindFormFields()', {
    document: { querySelectorAll: () => controls, getElementById: id => labels[id] },
    isVisible: el => el.visible
  });
}

test('form fields without a form owner remain a single valid scope', () => {
  const title = control({ name: 'title', form: null });
  const price = control({ name: 'price', form: null });
  const desc = control({ tagName: 'TEXTAREA', name: 'description', form: null });
  const fields = resolve([title, price, desc]);
  assert.deepEqual({ title: fields.titleEl === title, price: fields.priceEl === price,
    desc: fields.descEl === desc, ambiguous: fields.ambiguous },
  { title: true, price: true, desc: true, ambiguous: false });
});

test('identifiers win over localized placeholders; mapped target receives only its own value', () => {
  const title = control({ name: 'title', placeholder: '未知' });
  const price = control({ id: 'price', type: 'number' });
  const decoy = control({ placeholder: 'Judul' });
  const fields = resolve([decoy, price, title]);
  assert.equal(fields.ambiguous, false);
  assert.equal(fields.priceEl, price);
  fields.titleEl.value = 'Meja';
  assert.equal(title.value, 'Meja');
  assert.equal(decoy.value, '');
});

test('Indonesian, English and Spanish exact labels resolve independently of order', () => {
  for (const [titleText, priceText, descText] of [
    ['Apa yang   Anda jual', 'Harga', 'Keterangan'],
    ['Apa yang Anda jual?', 'Harga (Rp)', 'Keterangan'],
    ['What are you selling', 'Price', 'Description'],
    ['What are you selling?', 'Price (IDR)', 'Description'],
    ['Título', 'Precio', 'Descripción']
  ]) {
    const title = control({ labels: [{ textContent: titleText }] });
    const price = control({ attrs: { 'aria-labelledby': 'price-label' } });
    const desc = control({ tagName: 'TEXTAREA', placeholder: descText });
    const fields = resolve([desc, price, title], { 'price-label': { textContent: priceText } });
    assert.equal(fields.titleEl, title);
    assert.equal(fields.priceEl, price);
    assert.equal(fields.descEl, desc);
    assert.equal(fields.ambiguous, false);
  }
});

test('Facebook Lite sibling wrapper labels resolve when label/aria-label are absent', () => {
  const wrap = (labelText, el) => {
    const parent = { children: [{ textContent: labelText }, el], textContent: labelText };
    el.parentElement = parent;
    return el;
  };
  const title = wrap('Apa yang Anda jual?', control());
  const price = wrap('Harga (Rp)', control());
  const desc = wrap('Keterangan', control({ tagName: 'TEXTAREA' }));
  const fields = resolve([desc, price, title]);
  assert.equal(fields.titleEl, title);
  assert.equal(fields.priceEl, price);
  assert.equal(fields.descEl, desc);
  assert.equal(fields.ambiguous, false);
});

test('duplicate candidates, overlapping identities and mixed forms are rejected', () => {
  const title = control({ placeholder: 'Judul' });
  assert.equal(resolve([title, control({ placeholder: 'Title' })]).ambiguous, true);
  assert.equal(resolve([control({ id: 'title', name: 'price' })]).ambiguous, true);
  assert.equal(resolve([title, control({ name: 'price', form: {} })]).ambiguous, true);
});

test('hidden, disabled and unrelated controls are not selected', () => {
  const fields = resolve([control({ name: 'title', disabled: true }),
    control({ name: 'price', hidden: true }), control({ type: 'number', placeholder: '0' }),
    control({ placeholder: 'Search by title' }), control({ tagName: 'TEXTAREA' })]);
  assert.equal(fields.titleEl, null);
  assert.equal(fields.priceEl, null);
  assert.equal(fields.descEl, null);
});

function fixtureControl(text, options = {}) {
  return {
    tagName: 'BUTTON', textContent: text, matches: () => false, closest: () => null,
    contains(other) { return other === this; }, getAttribute: () => null,
    getBoundingClientRect: () => ({ width: 40, height: 20, left: 0, top: 0 }),
    scrollIntoView() {}, ...options
  };
}

function marketplaceFixture(controls, hit = controls[0]) {
  const document = {
    querySelectorAll: selector => controls.filter(el => {
      if (el.tagName === 'H1') return selector.startsWith('h1');
      if (el.tagName === 'INPUT') return selector.includes('input[type="search"]');
      return selector.startsWith('button');
    }),
    getElementById: () => null,
    elementFromPoint: () => hit
  };
  const start = app.indexOf('    function marketplaceControl(');
  const end = app.indexOf('    function buildLegacyCenterScript(', start);
  return vm.runInNewContext(app.slice(start, end) + '\n({ resolve: marketplaceControl, center: buildCenterScript })', {
    document, getComputedStyle: () => ({ visibility: 'visible' })
  });
}

for (const [locale, labels] of Object.entries({
  id: ['Pilih Kategori', 'Cari kota', 'Tambahkan foto', 'Unggah foto', 'Simpan', 'Publikasikan', 'Lewati'],
  en: ['Select a category', 'Search for a city', 'Add photos', 'Upload photos', 'Save', 'Publish', 'Skip'],
  es: ['Seleccionar categoría', 'Buscar ciudad', 'Añadir fotos', 'Subir fotos', 'Guardar', 'Publicar', 'Omitir']
})) {
  test(`${locale} Marketplace actions and location search resolve exact labels`, () => {
    ['category', 'locationSearch', 'addphoto', 'unggah', 'simpan', 'publish', 'lewati'].forEach((kind, i) => {
      const target = kind === 'locationSearch'
        ? fixtureControl('', { tagName: 'INPUT', placeholder: labels[i] }) : fixtureControl(labels[i]);
      const decoy = fixtureControl(labels[i] + ' settings');
      assert.equal(marketplaceFixture([decoy, target]).resolve(kind).el, target);
    });
  });
}

test('coordinate action scrolls one target and rejects duplicates and overlays', () => {
  let scrolls = 0;
  const target = fixtureControl('Guardar', { scrollIntoView() { scrolls++; } });
  const overlay = fixtureControl('Other');
  function center(controls, hit) {
    const { center } = marketplaceFixture(controls, hit);
    return vm.runInNewContext(center('simpan'), {
      document: { querySelectorAll: () => controls, elementFromPoint: () => hit },
      getComputedStyle: () => ({ visibility: 'visible' })
    });
  }
  assert.deepEqual({ ...center([target], target) }, { x: 20, y: 10 });
  assert.equal(center([target, fixtureControl('Save')], target), null);
  assert.equal(scrolls, 1);
  assert.equal(center([target], overlay), null);
});
