const test = require('node:test');
const assert = require('node:assert/strict');
const { resolve, insert } = require('../modules/listing-template');
const listings = require('../modules/listing-store');
const fs = require('node:fs');
const vm = require('node:vm');

const profile = { id: 'a', active: true, name: '{lokasi}', whatsapp: '08123' };

test('resolves aliases, literal listing name, grouped rupiah and zero in one pass', () => {
  const draft = Object.freeze({ title: 'Unit A', agentProfileId: 'a', price: '1.250.000', location: 'BSD', category: 'Sewa', desc: '{nama_listing} {nama_agent} {no_wa}/{nomor_wa} {harga} {lokasi} {kategori}' });
  assert.deepEqual(resolve(draft, profile), { title: 'Unit A', desc: 'Unit A {lokasi} 08123/08123 1.250.000 BSD Sewa', missing: [] });
  assert.equal(resolve({ price: 0, desc: '{harga}' }).desc, '0');
  assert.equal(resolve({ price: '1250000', desc: '{harga}' }).desc, '1.250.000');
});

test('keeps unresolved tokens for missing, inactive or mismatched profiles and templated names', () => {
  const draft = { title: 'Unit {lokasi}', desc: '{nama_listing} {no_wa} {nama_agent} {unknown} {unknown}', agentProfileId: 'a', location: 'BSD' };
  for (const reference of [undefined, { ...profile, active: false }, { ...profile, id: 'b' }]) {
    assert.deepEqual(resolve(draft, reference), { title: 'Unit BSD', desc: draft.desc, missing: ['nama_listing', 'no_wa', 'nama_agent', 'unknown'] });
  }
});

test('inserts at the caret or replaces selection and restores focus', () => {
  for (const [start, end, expected] of [[1, 1, 'A{harga}BCD'], [1, 3, 'A{harga}D']]) {
    const control = {
      value: 'ABCD', selectionStart: start, selectionEnd: end,
      setRangeText(text, from, to, mode) {
        assert.equal(mode, 'end');
        this.value = this.value.slice(0, from) + text + this.value.slice(to);
        this.selectionStart = this.selectionEnd = from + text.length;
      },
      focus() { this.focused = true; }
    };
    insert(control, 'harga');
    assert.equal(control.value, expected);
    assert.equal(control.selectionStart, 8);
    assert.equal(control.selectionEnd, 8);
    assert.equal(control.focused, true);
  }
});

test('raw templates and profile survive save and reopen through listing storage', () => {
  const data = new Map();
  const storage = { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) };
  const draft = { title: 'Unit {lokasi}', desc: '  {nama_agent}\n{harga}\n', location: 'BSD', price: '0', agentProfileId: 'a' };
  const preview = resolve(draft, profile);
  assert.notEqual(preview.title, draft.title);
  const store = listings.createStore({ storage });
  const saved = store.create(draft);
  const reopened = listings.createStore({ storage }).getById(saved.id);
  for (const key of Object.keys(draft)) assert.equal(reopened[key], draft[key]);
});

for (const active of [true, false]) {
  test(`Marketplace handoff with ${active ? 'active' : 'inactive'} listing profile`, () => {
    const data = new Map();
    const store = listings.createStore({ storage: { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) } });
    const saved = store.create({ title: 'Unit {lokasi}', desc: 'Kontak {no_wa}\n{harga}', location: 'BSD', price: '1250000', agentProfileId: 'a', mediaIds: ['fixture-image'], platformTarget: 'facebook' });
    const photo = { name: 'fixture.png', dataUrl: 'data:image/png;base64,AA==' };
    const rows = [], alerts = [], targets = [];
    const window = {
      SMListingStore: store,
      SMListingTemplate: { resolve },
      SMAgentProfiles: { getById: id => id === 'a' ? { ...profile, active } : null },
      SMMediaStore: { getByIds: ids => ids.includes('fixture-image') ? [photo] : [] },
      smLoadRowsToMarketplace: value => rows.push(...value)
    };
    const source = fs.readFileSync(require.resolve('../modules/ui-workspace'), 'utf8');
    const handoff = source.slice(source.indexOf('function sendListingsBatchToMarketplace('), source.indexOf('function sendListingToMarketplace('));
    vm.runInNewContext(`${handoff}\nsendListingsBatchToMarketplace([id]);`, { id: saved.id, window, alert: value => alerts.push(value), setWorkspaceView() {}, setPlatform: value => targets.push(value) });
    if (active) {
      assert.deepEqual(targets, ['facebook']);
      assert.deepEqual(alerts, []);
      assert.equal(rows.length, 1);
      assert.equal(rows[0].title, 'Unit BSD');
      assert.equal(rows[0].desc, 'Kontak 08123\n1.250.000');
      assert.equal(rows[0]._inlinePhotos[0].data, photo.dataUrl);
    } else {
      assert.deepEqual(rows, []);
      assert.deepEqual(targets, []);
      assert.match(alerts[0], /\{no_wa\}/);
    }
    assert.equal(store.getById(saved.id).desc, 'Kontak {no_wa}\n{harga}');
  });
}
