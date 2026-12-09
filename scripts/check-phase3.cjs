const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createDataRepository } = require('../src/shared/data-repository.cjs');
const { createAppServices, generateTotp, decodeBase32 } = require('../src/shared/app-services.cjs');
const { createRuntimeAdapter, createAppClient } = require('../src/renderer/runtime-adapters.js');

function safeStorage() {
  return {
    isEncryptionAvailable: () => true,
    encryptString: (value) => Buffer.from(`cipher:${Buffer.from(value).toString('base64')}`),
    decryptString: (value) => Buffer.from(value.toString().slice(7), 'base64').toString()
  };
}

async function main() {
  const servicesPath = path.join(__dirname, '..', 'src', 'shared', 'app-services.cjs');
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  assert.equal(generateTotp(secret, 59000), '287082');
  assert.notEqual(generateTotp(secret, 59000), generateTotp(secret, 89000));
  assert.equal(generateTotp(secret, 90000).length, 6);
  assert.throws(() => decodeBase32('not secret!'), /Base32/);

  const repository = createDataRepository({ DatabaseSync, databasePath: ':memory:', safeStorage: safeStorage() });
  const service = createAppServices({ repository, secureStorageAvailable: true });
  try {
    assert.equal((await service.getAccountCapabilities()).data.available, true);
    const created = await service.createAccount({ platform: 'instagram', label: 'Studio account' });
    assert.equal(created.ok, true);
    assert.equal(created.data.platform, 'instagram');
    assert.equal('password' in created.data, false);
    assert.equal((await service.createAccount({ platform: 'whatsapp', label: 'Unsupported' })).ok, false);
    assert.equal((await service.createAccount({ platform: 'facebook', label: '   ' })).ok, false);
    assert.equal((await service.listAccounts()).data.length, 1);
    const updated = await service.updateAccount({ id: created.data.id, platform: 'threads', label: 'Renamed' });
    assert.equal(updated.data.label, 'Renamed');
    assert.equal(updated.data.platform, 'threads');

    const setup = await service.beginTotpSetup({ id: created.data.id });
    assert.equal(setup.ok, true);
    assert.match(setup.data.secret, /^[A-Z2-7]+$/);
    const currentCode = generateTotp(setup.data.secret);
    assert.equal((await service.confirmTotpSetup({ id: created.data.id, code: '000000' })).ok, false);
    assert.deepEqual((await service.confirmTotpSetup({ id: created.data.id, code: currentCode })).data, { configured: true });
    assert.deepEqual((await service.verifyTotp({ id: created.data.id, code: currentCode })).data, { valid: true });
    assert.deepEqual((await service.verifyTotp({ id: created.data.id, code: '999999' })).data, { valid: false });
    assert.equal(repository.getSecret({ ownerType: 'account', ownerId: created.data.id, purpose: 'totp' }), setup.data.secret);
    const rawSchema = repository.schemaVersion;
    assert.equal(rawSchema, 2);
    assert.equal(await service.deleteAccount({ id: created.data.id }).then((result) => result.data.deleted), true);
    assert.equal(repository.getSecret({ ownerType: 'account', ownerId: created.data.id, purpose: 'totp' }), null);
  } finally { repository.close(); }

  const disabled = createAppServices({ repository: null, secureStorageAvailable: false });
  assert.equal((await disabled.getAccountCapabilities()).data.available, false);
  assert.equal((await disabled.listAccounts()).ok, false);
  assert.match((await disabled.createAccount({ platform: 'facebook', label: 'x' })).error.message, /storage unavailable/i);

  const webAdapter = createRuntimeAdapter({ location: { origin: 'http://localhost' }, navigator: { userAgent: 'browser' } });
  const webClient = createAppClient(webAdapter);
  assert.equal((await webClient.accounts.getCapabilities()).data.available, false);
  assert.equal((await webClient.accounts.list()).ok, false);
  assert.equal((await webClient.accounts.create({ platform: 'facebook', label: 'Browser' })).ok, false);

  const preload = fs.readFileSync(path.join(__dirname, '..', 'src', 'preload', 'index.cjs'), 'utf8');
  const mainSource = fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'index.cjs'), 'utf8');
  const renderer = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'app.js'), 'utf8');
  assert.match(preload, /beginTotpSetup/);
  assert.match(mainSource, /Unauthorized IPC sender/);
  assert.match(mainSource, /Invalid IPC payload/);
  assert.doesNotMatch(renderer, /totp.*console\.|console\..*totp/i);
  assert.doesNotMatch(renderer, /require\s*\(|from\s*['"]node:|from\s*['"]electron['"]/);
  assert.match(renderer, /<dialog/);
  console.log('Phase 3 account and TOTP checks passed (Node.js node:sqlite and in-memory safeStorage fixture; not Electron runtime validation).');
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
