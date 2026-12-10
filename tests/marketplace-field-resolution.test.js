const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const app = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');
const queueSource = app.slice(app.indexOf('    function marketplaceQueueAccounts('), app.indexOf('      const run = { cancelled: false, finished: false };', app.indexOf('    function marketplaceQueueAccounts('))) + `
      handoff(activeAccounts, queues);
    }`;
const loaderStart = app.indexOf('    window.smLoadRowsToMarketplace =');
const loaderSource = app.slice(loaderStart, app.indexOf('    window.smLoadRowsToCarousell =', loaderStart));

async function queueListing(ids, currentIds, laterIds = []) {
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
      getElementById: id => id === 'grid' ? { contains: account => accounts.includes(account) } : { value: '1000' }
    },
    getExcelMode: () => 'manual', readMarketplacePhotos: async () => [], getSpeed: () => 1,
    alert: message => alerts.push(message),
    handoff: (selected, queues) => selected.forEach((account, i) => queues[i].forEach(job => jobs.push([account.id, job.data.title])))
  });
  vm.runInContext(queueSource + loaderSource, context);
  context.window.smLoadRowsToMarketplace([{ facebookTargetAccountIds: ids }]);
  accounts.push(...laterIds.map(id => ({ id })));
  await vm.runInContext('postToAllBrowsers()', context);
  return { alerts, jobs };
}

test('Marketplace queue rejects explicit empty and cross-group selections', async () => {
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
    ['What are you selling', 'Price', 'Description'],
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
