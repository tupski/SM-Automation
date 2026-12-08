const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { applyMigrations } = require('../src/shared/db-migrations.cjs');
const { createDataRepository, createSecretVault } = require('../src/shared/data-repository.cjs');

function createSafeStorage() {
  return {
    isEncryptionAvailable: () => true,
    encryptString(value) { return Buffer.from(`fixture-cipher:${Buffer.from(value).toString('base64')}`); },
    decryptString(value) {
      const text = value.toString();
      if (!text.startsWith('fixture-cipher:')) throw new Error('bad fixture cipher');
      return Buffer.from(text.slice('fixture-cipher:'.length), 'base64').toString();
    }
  };
}

function run() {
  const directory = fs.mkdtempSync(path.join(__dirname, '.phase2-'));
  const databasePath = path.join(directory, 'app.sqlite');
  let rawDb;
  let repository;
  let reopened;
  try {
    rawDb = new DatabaseSync(databasePath);
    assert.equal(applyMigrations(rawDb).version, 1);
    assert.equal(applyMigrations(rawDb).version, 1);
    assert.equal(rawDb.prepare('SELECT COUNT(*) AS count FROM schema_migrations').get().count, 1);
    rawDb.close();

    const sentinel = 'phase2-secret-sentinel-never-store-plaintext';
    repository = createDataRepository({ DatabaseSync, databasePath, safeStorage: createSafeStorage() });
    const account = repository.createAccount({ id: 'acct-1', platform: 'instagram', label: 'Fixture account' });
    assert.equal(account.id, 'acct-1');
    assert.deepEqual(repository.listAccounts().map(({ id }) => id), ['acct-1']);
    repository.createProxy({ id: 'proxy-1', label: 'Fixture proxy', protocol: 'https', host: 'proxy.invalid', port: 443 });
    repository.assignProxy({ accountId: account.id, proxyId: 'proxy-1', policy: 'sticky' });
    repository.setSetting('fixture', { enabled: true });
    assert.deepEqual(repository.getSetting('fixture'), { enabled: true });
    repository.saveSecret({ ownerType: 'account', ownerId: account.id, purpose: 'password', value: sentinel });
    assert.equal(repository.getSecret({ ownerType: 'account', ownerId: account.id, purpose: 'password' }), sentinel);
    repository.close();

    const dbFile = fs.readFileSync(databasePath);
    assert.equal(dbFile.includes(Buffer.from(sentinel)), false, 'plaintext sentinel absent from SQLite file');
    reopened = createDataRepository({ DatabaseSync, databasePath, safeStorage: createSafeStorage() });
    assert.equal(reopened.getAccount('acct-1').label, 'Fixture account');
    assert.equal(reopened.getSecret({ ownerType: 'account', ownerId: 'acct-1', purpose: 'password' }), sentinel);
    reopened.close();

    assert.throws(() => createDataRepository({ databasePath, safeStorage: createSafeStorage() }), /SQLite driver unavailable/);
    const unavailableVault = createSecretVault({ isEncryptionAvailable: () => false });
    assert.throws(() => unavailableVault.encrypt(sentinel), /Secure storage unavailable/);
    assert.throws(() => unavailableVault.decrypt(Buffer.from('anything')), /Secure storage unavailable/);
    const brokenVault = createSecretVault({ isEncryptionAvailable: () => true, decryptString: () => { throw new Error('internal detail'); } });
    assert.throws(() => brokenVault.decrypt(Buffer.from('cipher')), /reauthentication or recovery required/);
    const failClosedRepository = createDataRepository({ DatabaseSync, databasePath: ':memory:', safeStorage: { isEncryptionAvailable: () => false } });
    assert.throws(() => failClosedRepository.saveSecret({ ownerType: 'app', ownerId: 'app', purpose: 'token', value: sentinel }), /Secure storage unavailable/);
    failClosedRepository.close();

    console.log('Phase 2 persistence checks passed (Node.js node:sqlite fixture driver; not Electron validation).');
  } finally {
    for (const handle of [reopened, repository, rawDb]) {
      try { handle?.close(); } catch {}
    }
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

run();
