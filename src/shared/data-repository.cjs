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

    function getProfile(accountId) {
      const row = database.prepare('SELECT id, account_id, display_name, fields_json, updated_at FROM profiles WHERE account_id = ?').get(requireText(accountId, 'accountId'));
      return row ? { ...row, fields: JSON.parse(row.fields_json) } : null;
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

    const listingColumns = 'id, category, title, price, location, description, media_refs_json, fields_json, created_at, updated_at';
    const templateColumns = 'id, name, platform, category, body, created_at, updated_at';
    const draftColumns = 'id, listing_id, template_id, platform, body, missing_variables_json, media_refs_json, status, rejection_notes, scheduled_at, account_id, created_at, updated_at';

    function decodeListing(row) {
      return row ? { ...row, mediaRefs: JSON.parse(row.media_refs_json), fields: JSON.parse(row.fields_json) } : null;
    }
    function decodeDraft(row) {
      return row ? { ...row, missingVariables: JSON.parse(row.missing_variables_json), mediaRefs: JSON.parse(row.media_refs_json) } : null;
    }
    function normalizeListing(input) {
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Listing details are required');
      const title = requireText(input.title, 'title', 500);
      const mediaRefs = input.mediaRefs === undefined ? [] : input.mediaRefs;
      const fields = input.fields === undefined ? {} : input.fields;
      if (!Array.isArray(mediaRefs) || mediaRefs.length > 100 || mediaRefs.some((value) => typeof value !== 'string' || value.length > 2048)) throw new TypeError('Media references must be an array of at most 100 strings');
      if (!fields || typeof fields !== 'object' || Array.isArray(fields)) throw new TypeError('Listing fields must be an object');
      for (const reference of mediaRefs) {
        if (/^media:[0-9a-f-]{36}$/.test(reference) && !getMediaAsset(reference.slice(6))) throw new Error('Selected media asset no longer exists');
      }
      return {
        id: input.id === undefined ? randomUUID() : requireText(input.id, 'id'),
        category: typeof input.category === 'string' ? input.category.trim().slice(0, 128) : '', title,
        price: typeof input.price === 'string' || typeof input.price === 'number' ? String(input.price).slice(0, 64) : '',
        location: typeof input.location === 'string' ? input.location.trim().slice(0, 256) : '',
        description: typeof input.description === 'string' ? input.description.slice(0, 10000).replace(/<br\s*\/?\s*>/gi, '\n') : '',
        mediaRefs, fields
      };
    }
    function getListing(id) {
      return decodeListing(database.prepare(`SELECT ${listingColumns} FROM listings WHERE id = ?`).get(requireText(id, 'id')));
    }
    function createListing(input) {
      const value = normalizeListing(input);
      const now = clock();
      database.prepare('INSERT INTO listings(id, category, title, price, location, description, media_refs_json, fields_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(value.id, value.category, value.title, value.price, value.location, value.description, JSON.stringify(value.mediaRefs), JSON.stringify(value.fields), now, now);
      return getListing(value.id);
    }
    function updateListing(input) {
      const value = normalizeListing(input);
      const changed = database.prepare('UPDATE listings SET category=?, title=?, price=?, location=?, description=?, media_refs_json=?, fields_json=?, updated_at=? WHERE id=?')
        .run(value.category, value.title, value.price, value.location, value.description, JSON.stringify(value.mediaRefs), JSON.stringify(value.fields), clock(), value.id);
      if (!Number(changed.changes)) throw new Error('Listing not found');
      return getListing(value.id);
    }
    function listListings({ query = '', category = '', limit = 500 } = {}) {
      if (typeof query !== 'string' || query.length > 256 || typeof category !== 'string' || category.length > 128) throw new TypeError('Invalid listing filter');
      if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new TypeError('Listing limit must be from 1 to 1000');
      const needle = `%${query.trim().replace(/[\\%_]/g, '\\$&')}%`;
      const rows = database.prepare(`SELECT ${listingColumns} FROM listings WHERE (? = '' OR title LIKE ? ESCAPE '\\' COLLATE NOCASE OR description LIKE ? ESCAPE '\\' COLLATE NOCASE OR location LIKE ? ESCAPE '\\' COLLATE NOCASE) AND (? = '' OR category = ? COLLATE NOCASE) ORDER BY updated_at DESC, id LIMIT ?`)
        .all(query.trim(), needle, needle, needle, category.trim(), category.trim(), limit);
      return rows.map(decodeListing);
    }
    function deleteListing(id) { return Number(database.prepare('DELETE FROM listings WHERE id=?').run(requireText(id, 'id')).changes) > 0; }
    function bulkUpdateListings({ ids, changes }) {
      if (!Array.isArray(ids) || ids.length < 1 || ids.length > 500 || !changes || typeof changes !== 'object' || Array.isArray(changes)) throw new TypeError('Invalid bulk listing update');
      const allowed = new Set(['category', 'price', 'location']);
      const keys = Object.keys(changes);
      if (!keys.length || keys.some((key) => !allowed.has(key))) throw new TypeError('Bulk updates support category, price and location');
      const values = keys.map((key) => String(changes[key]).slice(0, key === 'location' ? 256 : 128));
      database.exec('BEGIN IMMEDIATE');
      try {
        const update = database.prepare(`UPDATE listings SET ${keys.map((key) => `${key}=?`).join(', ')}, updated_at=? WHERE id=?`);
        for (const id of [...new Set(ids)]) update.run(...values, clock(), requireText(id, 'id'));
        database.exec('COMMIT');
      } catch (error) { database.exec('ROLLBACK'); throw error; }
      return listListings({ limit: 1000 }).filter((row) => ids.includes(row.id));
    }
    function findDuplicateListing({ title, category = '' }) {
      const normalized = requireText(title, 'title', 500).trim().toLocaleLowerCase();
      return decodeListing(database.prepare(`SELECT ${listingColumns} FROM listings WHERE lower(trim(title)) = lower(trim(?)) AND (? = '' OR category = ? COLLATE NOCASE) ORDER BY created_at LIMIT 1`).get(normalized, category, category));
    }
    function getTemplate(id) { return database.prepare(`SELECT ${templateColumns} FROM content_templates WHERE id=?`).get(requireText(id, 'id')) ?? null; }
    function listTemplates({ platform = '', category = '' } = {}) {
      if (platform && !PLATFORMS.has(platform)) throw new TypeError('Unsupported platform');
      return database.prepare(`SELECT ${templateColumns} FROM content_templates WHERE (?='' OR platform=?) AND (?='' OR category=? COLLATE NOCASE) ORDER BY platform, category COLLATE NOCASE, name COLLATE NOCASE`).all(platform, platform, category, category);
    }
    function saveTemplate(input) {
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Template details are required');
      if (!PLATFORMS.has(input.platform)) throw new TypeError('Unsupported platform');
      const id = input.id === undefined ? randomUUID() : requireText(input.id, 'id');
      const existing = getTemplate(id);
      const now = clock();
      const value = { name: requireText(input.name, 'name', 128), platform: input.platform, category: typeof input.category === 'string' ? input.category.trim().slice(0, 128) : '', body: requireText(input.body, 'body', 10000) };
      if (existing) database.prepare('UPDATE content_templates SET name=?, platform=?, category=?, body=?, updated_at=? WHERE id=?').run(value.name, value.platform, value.category, value.body, now, id);
      else database.prepare('INSERT INTO content_templates(id, name, platform, category, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, value.name, value.platform, value.category, value.body, now, now);
      return getTemplate(id);
    }
    function deleteTemplate(id) { return Number(database.prepare('DELETE FROM content_templates WHERE id=?').run(requireText(id, 'id')).changes) > 0; }
    function getDraft(id) {
      return decodeDraft(database.prepare(`SELECT ${draftColumns} FROM content_drafts WHERE id=?`).get(requireText(id, 'id')));
    }
    function saveDraft(input) {
      if (!input || !PLATFORMS.has(input.platform)) throw new TypeError('Unsupported platform');
      const id = input.id === undefined ? randomUUID() : requireText(input.id, 'id');
      const listingId = requireText(input.listingId, 'listingId');
      const listing = getListing(listingId);
      if (!listing) throw new Error('Listing not found');
      const refs = input.mediaRefs === undefined ? listing.mediaRefs : input.mediaRefs;
      if (!Array.isArray(refs) || refs.length > 100 || refs.some((ref) => typeof ref !== 'string' || ref.length > 2048)) throw new TypeError('Media references must be an array of at most 100 strings');
      for (const ref of refs) {
        if (listing.mediaRefs.includes(ref)) continue;
        if (!/^media:[0-9a-f-]{36}$/.test(ref) || !getMediaAsset(ref.slice(6))) throw new Error('Selected media asset no longer exists');
      }
      const mediaRefs = JSON.stringify(refs);
      const body = requireText(input.body, 'body', 10000);
      const missing = Array.isArray(input.missingVariables) ? input.missingVariables.slice(0, 100) : [];
      const existing = database.prepare(`SELECT id, status, body AS existing_body, listing_id AS existing_listing FROM content_drafts WHERE id=?`).get(id);
      const now = clock();
      if (existing) {
        const mutable = ['draft', 'rejected'].includes(existing.status);
        if (!mutable) throw new Error(`Draft in status ${existing.status} cannot be edited; only draft or rejected drafts may change`);
        database.prepare('UPDATE content_drafts SET listing_id=?, template_id=?, platform=?, body=?, missing_variables_json=?, media_refs_json=?, status=?, rejection_notes=?, updated_at=? WHERE id=?')
          .run(existing.existing_listing === listingId ? listingId : listingId, input.templateId || null, input.platform, body, JSON.stringify(missing), mediaRefs, existing.status === 'rejected' ? 'draft' : existing.status, null, now, id);
      } else {
        database.prepare('INSERT INTO content_drafts(id, listing_id, template_id, platform, body, missing_variables_json, media_refs_json, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(id, listingId, input.templateId || null, input.platform, body, JSON.stringify(missing), mediaRefs, 'draft', now, now);
      }
      return getDraft(id);
    }
    function listDrafts(listingId) {
      const rows = listingId ? database.prepare(`SELECT ${draftColumns} FROM content_drafts WHERE listing_id=? ORDER BY updated_at DESC`).all(requireText(listingId, 'listingId')) : database.prepare(`SELECT ${draftColumns} FROM content_drafts ORDER BY updated_at DESC LIMIT 500`).all();
      return rows.map(decodeDraft);
    }
    function listDraftsByStatus(statuses) {
      if (!Array.isArray(statuses) || !statuses.length || statuses.some((status) => typeof status !== 'string')) throw new TypeError('Status filter must be an array of strings');
      const unique = [...new Set(statuses)];
      return database.prepare(`SELECT ${draftColumns} FROM content_drafts WHERE status IN (${unique.map(() => '?').join(', ')}) ORDER BY updated_at DESC LIMIT 500`).all(...unique);
    }
    function listDraftsBetween(fromIso, toIso) {
      return database.prepare(`SELECT ${draftColumns} FROM content_drafts WHERE scheduled_at IS NOT NULL AND scheduled_at >= ? AND scheduled_at < ? ORDER BY scheduled_at, id`).all(fromIso, toIso);
    }
    function updateDraftStatus({ id, fromStatus, toStatus, notes = null, actor = 'user', scheduledAt = undefined }) {
      const draftId = requireText(id, 'id');
      const now = clock();
      const assignments = ['status=?', 'rejection_notes=?', 'updated_at=?'];
      const values = [toStatus, notes, now];
      if (scheduledAt !== undefined) { assignments.push('scheduled_at=?'); values.push(scheduledAt === null ? null : requireText(scheduledAt, 'scheduledAt', 40)); }
      values.push(draftId);
      database.exec('BEGIN IMMEDIATE');
      try {
        const current = database.prepare('SELECT status FROM content_drafts WHERE id=?').get(draftId);
        if (!current) throw new Error('Draft not found');
        if (fromStatus !== null && current.status !== fromStatus) throw new Error(`Draft status changed concurrently; expected ${fromStatus} but found ${current.status}`);
        database.prepare(`UPDATE content_drafts SET ${assignments.join(', ')} WHERE id=?`).run(...values);
        database.prepare('INSERT INTO content_status_history(id, draft_id, from_status, to_status, notes, actor, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .run(randomUUID(), draftId, current.status, toStatus, notes, requireText(actor, 'actor', 128), now);
        database.exec('COMMIT');
      } catch (error) { database.exec('ROLLBACK'); throw error; }
      return getDraft(draftId);
    }
    function listDraftHistory(draftId) {
      return database.prepare('SELECT id, draft_id, from_status, to_status, notes, actor, created_at FROM content_status_history WHERE draft_id=? ORDER BY created_at, id').all(requireText(draftId, 'draftId'));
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

    const mediaColumns = 'id, original_name, stored_name, mime_type, media_type, byte_size, checksum_sha256, width, height, duration_seconds, category, folder, created_at, updated_at';
    function getMediaAsset(id) { return database.prepare(`SELECT ${mediaColumns} FROM media_assets WHERE id=?`).get(requireText(id, 'id')) ?? null; }
    function createMediaAsset(input) {
      const id = requireText(input.id, 'id');
      const values = [requireText(input.originalName, 'originalName', 512), requireText(input.storedName, 'storedName', 128), requireText(input.mimeType, 'mimeType', 128), input.mediaType, input.byteSize, requireText(input.checksumSha256, 'checksumSha256', 64), input.width ?? null, input.height ?? null, input.durationSeconds ?? null, String(input.category || '').slice(0, 128), String(input.folder || '').slice(0, 256)];
      if (!['image', 'video'].includes(input.mediaType) || !Number.isSafeInteger(input.byteSize) || input.byteSize < 1 || values[5].length !== 64) throw new TypeError('Invalid media metadata');
      const now = clock();
      database.prepare('INSERT INTO media_assets(id, original_name, stored_name, mime_type, media_type, byte_size, checksum_sha256, width, height, duration_seconds, category, folder, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(id, ...values, now, now);
      return getMediaAsset(id);
    }
    function listMediaAssets({ query = '', category = '', folder = '', mediaType = '', sort = 'newest' } = {}) {
      if (![query, category, folder, mediaType, sort].every((value) => typeof value === 'string' && value.length <= 256)) throw new TypeError('Invalid media filter');
      if (mediaType && !['image', 'video'].includes(mediaType)) throw new TypeError('Invalid media type filter');
      const ordering = ({ newest: 'created_at DESC, id', oldest: 'created_at, id', name: 'original_name COLLATE NOCASE, id', largest: 'byte_size DESC, id' })[sort];
      if (!ordering) throw new TypeError('Invalid media sort');
      const needle = `%${query.trim().replace(/[\\%_]/g, '\\$&')}%`;
      return database.prepare(`SELECT ${mediaColumns} FROM media_assets WHERE (?='' OR original_name LIKE ? ESCAPE '\\' COLLATE NOCASE OR category LIKE ? ESCAPE '\\' COLLATE NOCASE OR folder LIKE ? ESCAPE '\\' COLLATE NOCASE) AND (?='' OR category=? COLLATE NOCASE) AND (?='' OR folder=? COLLATE NOCASE) AND (?='' OR media_type=?) ORDER BY ${ordering} LIMIT 1000`).all(query.trim(), needle, needle, needle, category, category, folder, folder, mediaType, mediaType);
    }
    function updateMediaAsset({ id, originalName, category, folder }) {
      const assetId = requireText(id, 'id');
      const name = requireText(originalName, 'name', 512);
      const changed = database.prepare('UPDATE media_assets SET original_name=?, category=?, folder=?, updated_at=? WHERE id=?').run(name, String(category || '').slice(0, 128), String(folder || '').slice(0, 256), clock(), assetId);
      if (!Number(changed.changes)) throw new Error('Media asset not found');
      return getMediaAsset(assetId);
    }
    function deleteMediaAssets(ids) {
      const deletedStoredNames = [];
      const inUse = [];
      database.exec('BEGIN IMMEDIATE');
      try {
        for (const id of ids) {
          const asset = getMediaAsset(requireText(id, 'id'));
          if (!asset) continue;
          const marker = `media:${asset.id}`;
          const used = database.prepare(`SELECT 1 FROM (
            SELECT media_refs_json FROM listings UNION ALL SELECT media_refs_json FROM content_drafts
          ) AS refs, json_each(refs.media_refs_json) AS ref WHERE ref.value = ? LIMIT 1`).get(marker);
          if (used) { inUse.push(asset.id); continue; }
          if (Number(database.prepare('DELETE FROM media_assets WHERE id=?').run(asset.id).changes)) deletedStoredNames.push(asset.stored_name);
        }
        database.exec('COMMIT');
      } catch (error) { database.exec('ROLLBACK'); throw error; }
      return { deletedStoredNames, inUse };
    }

    return Object.freeze({
      schemaVersion: schema.version,
      createAccount, getAccount, updateAccount, deleteAccount, listAccounts, getProfile,
      createProxy, getProxy, listProxies, updateProxy, deleteProxy, setProxyCredential, getProxyCredential,
      assignProxy, getAccountProxyAssignment, listProxyAssignments, updateProxyStatus, recordProxyCheck, listProxyHistory,
      createListing, getListing, updateListing, deleteListing, listListings, bulkUpdateListings, findDuplicateListing,
      createMediaAsset, getMediaAsset, listMediaAssets, updateMediaAsset, deleteMediaAssets,
      getTemplate, listTemplates, saveTemplate, deleteTemplate, saveDraft, listDrafts, getDraft,
      listDraftsByStatus, listDraftsBetween, updateDraftStatus, listDraftHistory,
      saveSecret, getSecret, deleteSecret, setSetting, getSetting,
      close: () => database.close()
    });
  } catch (error) {
    database.close();
    throw error;
  }
}

module.exports = Object.freeze({ createDataRepository, createSecretVault });
