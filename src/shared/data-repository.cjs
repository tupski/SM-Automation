const { randomUUID } = require('node:crypto');
const { applyMigrations } = require('./db-migrations.cjs');

const PLATFORMS = new Set(['facebook', 'instagram', 'threads', 'tiktok']);
const SECRET_OWNERS = new Set(['account', 'proxy', 'app']);
const PROXY_PROTOCOLS = new Set(['http', 'https', 'socks5']);

function requireText(value, name, max = 256) {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > max) throw new TypeError(`${name} must be a non-empty string of at most ${max} characters`);
  return value.trim();
}

function createSecretVault(safeStorage) {
  function assertEncryptionReady() {
    if (!safeStorage || typeof safeStorage.isEncryptionAvailable !== 'function' || !safeStorage.isEncryptionAvailable()) {
      throw new Error('Secure storage unavailable; secret operation refused');
    }
  }
  return Object.freeze({
    encrypt(value) {
      assertEncryptionReady();
      if (typeof value !== 'string' || value.length === 0) throw new TypeError('Secret must be a non-empty string');
      const ciphertext = safeStorage.encryptString(value);
      if (!Buffer.isBuffer(ciphertext) || ciphertext.length === 0) throw new Error('Secure storage returned invalid ciphertext');
      return Buffer.from(ciphertext);
    },
    decrypt(ciphertext) {
      assertEncryptionReady();
      if (!(Buffer.isBuffer(ciphertext) || ciphertext instanceof Uint8Array) || ciphertext.length === 0) throw new Error('Stored secret ciphertext is invalid');
      try {
        const value = safeStorage.decryptString(Buffer.from(ciphertext));
        if (typeof value !== 'string' || value.length === 0) throw new Error('Decrypted secret is invalid');
        return value;
      } catch {
        throw new Error('Secure storage decryption failed; reauthentication or recovery required');
      }
    }
  });
}

function createDataRepository({ DatabaseSync, databasePath, safeStorage, clock = () => new Date().toISOString() } = {}) {
  if (typeof DatabaseSync !== 'function') throw new Error('SQLite driver unavailable; persistence disabled');
  if (typeof databasePath !== 'string' || databasePath.length === 0) throw new TypeError('databasePath is required');
  const database = new DatabaseSync(databasePath);
  try {
    database.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    const schema = applyMigrations(database);
    const vault = createSecretVault(safeStorage);

    function createAccount({ id = randomUUID(), platform, label, status = 'inactive' }) {
      if (!PLATFORMS.has(platform)) throw new TypeError('Unsupported platform');
      const now = clock();
      database.prepare('INSERT INTO accounts(id, platform, label, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(requireText(id, 'id'), platform, requireText(label, 'label'), requireText(status, 'status'), now, now);
      return getAccount(id);
    }

    function getAccount(id) {
      return database.prepare('SELECT id, platform, label, status, created_at, updated_at FROM accounts WHERE id = ?').get(requireText(id, 'id')) ?? null;
    }

    function updateAccount({ id, platform, label, status = 'inactive' }) {
      if (!PLATFORMS.has(platform)) throw new TypeError('Unsupported platform');
      const accountId = requireText(id, 'id');
      const result = database.prepare('UPDATE accounts SET platform = ?, label = ?, status = ?, updated_at = ? WHERE id = ?')
        .run(platform, requireText(label, 'label'), requireText(status, 'status'), clock(), accountId);
      if (Number(result.changes) === 0) throw new Error('Account not found');
      return getAccount(accountId);
    }

    function deleteAccount(id) {
      const accountId = requireText(id, 'id');
      database.prepare('DELETE FROM secret_blobs WHERE owner_type = ? AND owner_id = ?').run('account', accountId);
      return Number(database.prepare('DELETE FROM accounts WHERE id = ?').run(accountId).changes) > 0;
    }

    function listAccounts() {
      return database.prepare('SELECT id, platform, label, status, created_at, updated_at FROM accounts ORDER BY created_at, id').all();
    }

    function saveSecret({ id = randomUUID(), ownerType, ownerId, purpose, value }) {
      if (!SECRET_OWNERS.has(ownerType)) throw new TypeError('Invalid secret owner type');
      const owner = requireText(ownerId, 'ownerId');
      const secretPurpose = requireText(purpose, 'purpose', 128);
      const ciphertext = vault.encrypt(value);
      const now = clock();
      database.prepare(`INSERT INTO secret_blobs(id, owner_type, owner_id, purpose, ciphertext, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(owner_type, owner_id, purpose) DO UPDATE SET ciphertext = excluded.ciphertext, updated_at = excluded.updated_at`)
        .run(requireText(id, 'id'), ownerType, owner, secretPurpose, ciphertext, now, now);
      return true;
    }

    function getSecret({ ownerType, ownerId, purpose }) {
      if (!SECRET_OWNERS.has(ownerType)) throw new TypeError('Invalid secret owner type');
      const row = database.prepare('SELECT ciphertext FROM secret_blobs WHERE owner_type = ? AND owner_id = ? AND purpose = ?')
        .get(ownerType, requireText(ownerId, 'ownerId'), requireText(purpose, 'purpose', 128));
      return row ? vault.decrypt(row.ciphertext) : null;
    }

    function deleteSecret({ ownerType, ownerId, purpose }) {
      if (!SECRET_OWNERS.has(ownerType)) throw new TypeError('Invalid secret owner type');
      database.prepare('DELETE FROM secret_blobs WHERE owner_type = ? AND owner_id = ? AND purpose = ?')
        .run(ownerType, requireText(ownerId, 'ownerId'), requireText(purpose, 'purpose', 128));
    }

    const proxyColumns = 'id, label, protocol, host, port, status, created_at, updated_at';

    function getProxy(id) {
      return database.prepare(`SELECT ${proxyColumns} FROM proxies WHERE id = ?`).get(requireText(id, 'id')) ?? null;
    }

    function listProxies() {
      return database.prepare(`SELECT ${proxyColumns} FROM proxies ORDER BY created_at, id`).all();
    }

    function createProxy({ id = randomUUID(), label, protocol, host, port, status = 'unknown' }) {
      if (!PROXY_PROTOCOLS.has(protocol)) throw new TypeError('Unsupported proxy protocol');
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw new TypeError('Proxy port must be an integer from 1 to 65535');
      const proxyId = requireText(id, 'id');
      const now = clock();
      database.prepare('INSERT INTO proxies(id, label, protocol, host, port, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(proxyId, requireText(label, 'label'), protocol, requireText(host, 'host', 253), port, requireText(status, 'status'), now, now);
      return getProxy(proxyId);
    }

    function updateProxy({ id, label, protocol, host, port }) {
      if (!PROXY_PROTOCOLS.has(protocol)) throw new TypeError('Unsupported proxy protocol');
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw new TypeError('Proxy port must be an integer from 1 to 65535');
      const proxyId = requireText(id, 'id');
      const changed = database.prepare('UPDATE proxies SET label = ?, protocol = ?, host = ?, port = ?, updated_at = ? WHERE id = ?')
        .run(requireText(label, 'label'), protocol, requireText(host, 'host', 253), port, clock(), proxyId);
      if (!Number(changed.changes)) throw new Error('Proxy not found');
      return getProxy(proxyId);
    }

    function deleteProxy(id) {
      const proxyId = requireText(id, 'id');
      database.prepare('DELETE FROM secret_blobs WHERE owner_type = ? AND owner_id = ?').run('proxy', proxyId);
      return Number(database.prepare('DELETE FROM proxies WHERE id = ?').run(proxyId).changes) > 0;
    }

    function setProxyCredential(proxyId, username, password) {
      const id = requireText(proxyId, 'proxyId');
      if (!getProxy(id)) throw new Error('Proxy not found');
      if ((username === null || username === undefined) && (password === null || password === undefined)) {
        deleteSecret({ ownerType: 'proxy', ownerId: id, purpose: 'auth' });
        return false;
      }
      const user = requireText(username, 'username', 256);
      const pass = requireText(password, 'password', 1024);
      saveSecret({ ownerType: 'proxy', ownerId: id, purpose: 'auth', value: JSON.stringify({ username: user, password: pass }) });
      return true;
    }

    function getProxyCredential(proxyId) {
      const value = getSecret({ ownerType: 'proxy', ownerId: requireText(proxyId, 'proxyId'), purpose: 'auth' });
      if (value === null) return null;
      let credential;
      try { credential = JSON.parse(value); } catch { throw new Error('Stored proxy credential is invalid; re-enter credentials'); }
      if (!credential || typeof credential.username !== 'string' || typeof credential.password !== 'string') throw new Error('Stored proxy credential is invalid; re-enter credentials');
      return credential;
    }

    function updateProxyStatus({ proxyId, status }) {
      const id = requireText(proxyId, 'proxyId');
      const changed = database.prepare('UPDATE proxies SET status = ?, updated_at = ? WHERE id = ?').run(requireText(status, 'status', 32), clock(), id);
      if (!Number(changed.changes)) throw new Error('Proxy not found');
    }

    function recordProxyCheck({ id = randomUUID(), proxyId, accountId = null, status, latencyMs = null, errorCode = null }) {
      const checkId = requireText(id, 'id');
      database.prepare('INSERT INTO proxy_connection_history(id, proxy_id, account_id, status, latency_ms, error_code, checked_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(checkId, requireText(proxyId, 'proxyId'), accountId === null ? null : requireText(accountId, 'accountId'), requireText(status, 'status', 32), latencyMs, errorCode === null ? null : requireText(errorCode, 'errorCode', 64), clock());
      return database.prepare('SELECT id, proxy_id, account_id, status, latency_ms, error_code, checked_at FROM proxy_connection_history WHERE id = ?').get(checkId);
    }

    function listProxyHistory(proxyId, limit = 50) {
      if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw new TypeError('History limit must be from 1 to 200');
      return database.prepare('SELECT id, proxy_id, account_id, status, latency_ms, error_code, checked_at FROM proxy_connection_history WHERE proxy_id = ? ORDER BY checked_at DESC, id DESC LIMIT ?')
        .all(requireText(proxyId, 'proxyId'), limit);
    }

    function getAccountProxyAssignment(accountId) {
      return database.prepare(`SELECT a.account_id, a.proxy_id, a.policy, a.status, a.assigned_at,
        p.label AS proxy_label, p.protocol, p.host, p.port, p.status AS proxy_status
        FROM proxy_assignments a LEFT JOIN proxies p ON p.id = a.proxy_id WHERE a.account_id = ?`)
        .get(requireText(accountId, 'accountId')) ?? null;
    }

    function listProxyAssignments() {
      return database.prepare(`SELECT a.account_id, a.proxy_id, a.policy, a.status, a.assigned_at,
        p.label AS proxy_label, p.protocol, p.host, p.port, p.status AS proxy_status
        FROM proxy_assignments a LEFT JOIN proxies p ON p.id = a.proxy_id ORDER BY a.assigned_at, a.account_id`).all();
    }

    function assignProxy({ id = randomUUID(), accountId, proxyId = null, policy = 'dedicated', status = 'active' }) {
      if (!['dedicated', 'sticky'].includes(policy)) throw new TypeError('Invalid proxy assignment policy');
      const account = requireText(accountId, 'accountId');
      const proxy = proxyId === null ? null : requireText(proxyId, 'proxyId');
      if (!getAccount(account)) throw new Error('Account not found');
      if (proxy !== null && !getProxy(proxy)) throw new Error('Proxy not found');
      const now = clock();
      database.prepare(`INSERT INTO proxy_assignments(id, account_id, proxy_id, policy, status, assigned_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(account_id) DO UPDATE SET proxy_id = excluded.proxy_id, policy = excluded.policy, status = excluded.status, assigned_at = excluded.assigned_at`)
        .run(requireText(id, 'id'), account, proxy, policy, requireText(status, 'status', 32), now);
      return getAccountProxyAssignment(account);
    }

    function setSetting(key, value) {
      const settingKey = requireText(key, 'key', 128);
      const now = clock();
      database.prepare(`INSERT INTO app_settings(key, value_json, updated_at) VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`)
        .run(settingKey, JSON.stringify(value), now);
    }

    function getSetting(key) {
      const row = database.prepare('SELECT value_json FROM app_settings WHERE key = ?').get(requireText(key, 'key', 128));
      return row ? JSON.parse(row.value_json) : null;
    }

    return Object.freeze({
      schemaVersion: schema.version,
      createAccount, getAccount, updateAccount, deleteAccount, listAccounts,
      createProxy, getProxy, listProxies, updateProxy, deleteProxy, setProxyCredential, getProxyCredential,
      assignProxy, getAccountProxyAssignment, listProxyAssignments, updateProxyStatus, recordProxyCheck, listProxyHistory,
      saveSecret, getSecret, deleteSecret, setSetting, getSetting,
      close: () => database.close()
    });
  } catch (error) {
    database.close();
    throw error;
  }
}

module.exports = Object.freeze({ createDataRepository, createSecretVault });
