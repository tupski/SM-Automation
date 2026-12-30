const test = require('node:test');
const assert = require('node:assert/strict');
const createProfiles = require('../modules/agent-profiles');
const { createStore } = require('../modules/listing-store');

function fixture() {
  const data = new Map();
  const storage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  let id = 0;
  return { storage, profiles: createProfiles(storage, () => `agent-${++id}`) };
}

const input = { name: 'Agen Sintetis', whatsapp: '+62 812 0000 0000' };

test('profiles persist CRUD with stable ID and soft deactivation', () => {
  const { storage, profiles } = fixture();
  assert.throws(() => profiles.create({ ...input, whatsapp: 'bad' }), /WhatsApp/);
  const row = profiles.create(input);
  assert.equal(row.active, true);
  const reopened = createProfiles(storage);
  assert.deepEqual(reopened.getById(row.id), row);
  assert.equal(reopened.update(row.id, { ...input, name: 'Edited' }).id, row.id);
  assert.equal(reopened.deactivate(row.id).active, false);
  assert.equal(profiles.getById(row.id).name, 'Edited');
  assert.equal(profiles.getById(row.id).active, false);
});

test('manual selection rejects blank, unknown and inactive but preserves existing attribution', () => {
  const { profiles } = fixture();
  const row = profiles.create(input);
  for (const id of ['', 'unknown']) assert.throws(() => profiles.validateSelection(id, null), /aktif/);
  profiles.validateSelection(row.id, null);
  profiles.deactivate(row.id);
  assert.throws(() => profiles.validateSelection(row.id, null), /aktif/);
  profiles.validateSelection(row.id, { agentProfileId: row.id });
  profiles.validateSelection('missing', { agentProfileId: 'missing' });
  profiles.validateSelection('', {});
});

test('listing reopen and backup retain attribution independently of shared account and legacy rows', () => {
  const { storage, profiles } = fixture();
  const a = profiles.create(input);
  const b = profiles.create({ ...input, name: 'Other' });
  const store = createStore({ storage });
  const legacy = store.create({ title: 'Legacy', price: '1', accountId: 'shared', akun: 'Group' });
  const listing = store.create({ title: 'New', price: '2', accountId: 'shared', akun: 'Group', agentProfileId: a.id });
  profiles.deactivate(a.id);
  const reopened = createStore({ storage });
  assert.equal(reopened.getById(listing.id).agentProfileId, a.id);
  assert.equal(reopened.getById(legacy.id).agentProfileId, undefined);
  profiles.validateSelection(b.id, reopened.getById(listing.id));
  reopened.update(listing.id, { agentProfileId: b.id });
  const restored = createStore({ storage: fixture().storage });
  assert.equal(restored.importBackup(reopened.exportBackup()).ok, true);
  assert.equal(restored.getById(listing.id).agentProfileId, b.id);
  assert.equal(restored.getById(listing.id).accountId, 'shared');
  assert.equal(restored.getById(legacy.id).accountId, 'shared');
  assert.equal(restored.getById(legacy.id).agentProfileId, undefined);
});
