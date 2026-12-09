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
    function listDueScheduledDrafts(nowIso, limit = 10) {
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new TypeError('Due schedule limit must be from 1 to 100');
      return database.prepare(`SELECT ${draftColumns} FROM content_drafts WHERE status='scheduled' AND scheduled_at IS NOT NULL AND scheduled_at <= ? ORDER BY scheduled_at, id LIMIT ?`).all(requireText(nowIso, 'nowIso', 40), limit).map(decodeDraft);
    }
    function listUpcomingScheduled(nowIso, limit = 100) {
      if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw new TypeError('Upcoming schedule limit must be from 1 to 500');
      const rows = database.prepare(`SELECT d.id, d.platform, d.account_id, d.status, d.scheduled_at, d.updated_at, d.body, q.id AS queue_item_id, q.status AS queue_status, q.error_category, q.error_message FROM content_drafts d LEFT JOIN queue_items q ON q.draft_id=d.id AND q.status IN ('pending','processing','paused','failed') WHERE d.status='scheduled' AND d.scheduled_at IS NOT NULL AND d.scheduled_at >= ? ORDER BY d.scheduled_at, d.id LIMIT ?`).all(requireText(nowIso, 'nowIso', 40), limit);
      const zones = getSetting('scheduler.time_zones') || {};
      return rows.map((row) => ({ ...row, time_zone: zones[row.id]?.timeZone || 'UTC' }));
    }
    function updateScheduleTimeZone(draftId, scheduledAt, timeZone) {
      const schedules = getSetting('scheduler.time_zones') || {};
      schedules[requireText(draftId, 'draftId')] = { scheduledAt: requireText(scheduledAt, 'scheduledAt', 40), timeZone: requireText(timeZone, 'timeZone', 128) };
      setSetting('scheduler.time_zones', schedules);
    }
    function scheduleApprovedDraft({ id, scheduledAt, timeZone }) {
      const draftId = requireText(id, 'id');
      const instant = requireText(scheduledAt, 'scheduledAt', 40);
      database.exec('BEGIN IMMEDIATE');
      try {
        const draft = getDraft(draftId);
        if (!draft) throw new Error('Draft not found');
        if (draft.status !== 'approved') throw new Error('Only approved drafts can be scheduled');
        const updated = recordDraftStatusChange({ draftId, current: draft, toStatus: 'scheduled', scheduledAt: instant });
        updateScheduleTimeZone(draftId, instant, timeZone);
        database.exec('COMMIT');
        return updated;
      } catch (error) { database.exec('ROLLBACK'); throw error; }
    }
    function rescheduleDraftAndQueue({ id, scheduledAt, timeZone }) {
      const draftId = requireText(id, 'id');
      const instant = requireText(scheduledAt, 'scheduledAt', 40);
      database.exec('BEGIN IMMEDIATE');
      try {
        const draft = getDraft(draftId);
        if (!draft || draft.status !== 'scheduled') throw new Error('Only scheduled drafts can be rescheduled');
        const updated = recordDraftStatusChange({ draftId, current: draft, toStatus: 'scheduled', scheduledAt: instant });
        database.prepare("UPDATE queue_items SET scheduled_at=?, ready_at=?, updated_at=? WHERE draft_id=? AND status IN ('pending','paused')").run(instant, instant, clock(), draftId);
        updateScheduleTimeZone(draftId, instant, timeZone);
        database.exec('COMMIT');
        return updated;
      } catch (error) { database.exec('ROLLBACK'); throw error; }
    }
    function cancelScheduleAndQueue(id) {
      const draftId = requireText(id, 'id');
      database.exec('BEGIN IMMEDIATE');
      try {
        const draft = getDraft(draftId);
        if (!draft || draft.status !== 'scheduled') throw new Error('Only scheduled drafts can be cancelled');
        const active = database.prepare("SELECT id, status FROM queue_items WHERE draft_id=? AND status IN ('pending','paused','processing') ORDER BY created_at DESC LIMIT 1").get(draftId);
        if (active?.status === 'processing') throw new Error('Scheduled queue item is already executing and cannot be cancelled');
        if (active) {
          database.prepare("UPDATE queue_items SET status='cancelled', next_retry_at=NULL, updated_at=? WHERE id=?").run(clock(), active.id);
          appendQueueEvent(active.id, 'cancelled', { message: 'Schedule cancelled by user' });
        }
        const updated = recordDraftStatusChange({ draftId, current: draft, toStatus: 'cancelled', scheduledAt: null });
        database.exec('COMMIT');
        return updated;
      } catch (error) { database.exec('ROLLBACK'); throw error; }
    }
    function recordDraftStatusChange({ draftId, current, toStatus, scheduledAt }) {
      const now = clock();
      database.prepare('UPDATE content_drafts SET status=?, rejection_notes=NULL, scheduled_at=?, updated_at=? WHERE id=?').run(toStatus, scheduledAt, now, draftId);
      database.prepare('INSERT INTO content_status_history(id, draft_id, from_status, to_status, notes, actor, created_at) VALUES (?, ?, ?, ?, NULL, ?, ?)')
        .run(randomUUID(), draftId, current.status, toStatus, 'scheduler', now);
      return getDraft(draftId);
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

    // ---- Phase 8: persistent queue ----
    const QUEUE_STATUSES = new Set(['pending', 'processing', 'completed', 'failed', 'paused', 'cancelled']);
    const queueColumns = 'id, draft_id, platform, account_id, status, priority, sort_order, scheduled_at, ready_at, attempt_count, next_retry_at, retry_delay_ms, retry_backoff_cap_ms, error_category, error_message, created_at, updated_at';

    function sanitizeErrorText(value, max = 500) {
      // Redact secret-bearing substrings before persistence. Applied in the trusted
      // process only; nothing here may leak passwords, tokens, TOTP codes or proxy credentials.
      return String(value ?? '')
        .replace(/[\r\n\t]+/g, ' ')
        .replace(/(password|passwd|pwd|secret|token|authorization|bearer)[^\s,;]*/gi, '$1=[redacted]')
        .replace(/\b(otp|totp|code)\b[^0-9]{0,12}\d{4,8}/gi, '$1=[redacted]')
        .replace(/\b(otp|totp|code)\b[^\s,;]*/gi, '$1=[redacted]')
        .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[redacted-email]')
        .slice(0, max);
    }

    function getQueueItem(id) {
      return database.prepare(`SELECT ${queueColumns} FROM queue_items WHERE id=?`).get(requireText(id, 'id')) ?? null;
    }

    function listQueueItems({ statuses = [], platform = '', accountId = '' } = {}) {
      if (!Array.isArray(statuses) || statuses.some((status) => !QUEUE_STATUSES.has(status))) throw new TypeError('Invalid queue status filter');
      if (platform !== '' && !PLATFORMS.has(platform)) throw new TypeError('Unsupported platform filter');
      const clauses = [];
      const values = [];
      if (statuses.length) { clauses.push(`status IN (${statuses.map(() => '?').join(', ')})`); values.push(...statuses); }
      if (platform) { clauses.push('platform=?'); values.push(platform); }
      if (accountId) { clauses.push('account_id=?'); values.push(requireText(accountId, 'accountId')); }
      const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
      return database.prepare(`SELECT ${queueColumns} FROM queue_items ${where} ORDER BY priority DESC, sort_order, created_at, id LIMIT 1000`).all(...values);
    }

    function listQueueEvents(itemId, limit = 50) {
      if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw new TypeError('Queue event limit must be from 1 to 200');
      return database.prepare('SELECT id, item_id, event, attempt_count, message, created_at FROM queue_events WHERE item_id=? ORDER BY created_at, id LIMIT ?')
        .all(requireText(itemId, 'itemId'), limit);
    }

    function appendQueueEvent(itemId, event, { attemptCount = null, message = null } = {}) {
      database.prepare('INSERT INTO queue_events(id, item_id, event, attempt_count, message, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(randomUUID(), requireText(itemId, 'itemId'), requireText(event, 'event', 64), attemptCount, message === null ? null : sanitizeErrorText(message), clock());
    }

    function enqueueDraft({ id = randomUUID(), draftId, accountId = null, priority = 0, scheduledAt = null, readyAt = null }) {
      const draft = getDraft(requireText(draftId, 'draftId'));
      if (!draft) throw new Error('Draft not found');
      if (!['approved', 'scheduled'].includes(draft.status)) throw new Error(`Draft status ${draft.status} is not eligible for the queue`);
      if (!Number.isInteger(priority) || priority < -100 || priority > 100) throw new TypeError('Priority must be an integer from -100 to 100');
      const now = clock();
      database.exec('BEGIN IMMEDIATE');
      try {
        const duplicate = database.prepare(`SELECT id FROM queue_items WHERE draft_id=? AND platform=? AND account_id IS ? AND status IN ('pending','processing','paused') LIMIT 1`)
          .get(draft.id, draft.platform, accountId);
        if (duplicate) throw new Error('Draft already has an active queue entry for this platform and account');
        const maxSort = database.prepare('SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM queue_items').get().max_order;
        database.prepare(`INSERT INTO queue_items(id, draft_id, platform, account_id, status, priority, sort_order, scheduled_at, ready_at, attempt_count, next_retry_at, created_at, updated_at)
          VALUES (?, ?, ?, ?, 'pending', ?, ?, ?, ?, 0, NULL, ?, ?)`)
          .run(requireText(id, 'id'), draft.id, draft.platform, accountId, priority, maxSort + 1,
            scheduledAt === null ? null : requireText(scheduledAt, 'scheduledAt', 40),
            readyAt === null ? null : requireText(readyAt, 'readyAt', 40), now, now);
        appendQueueEvent(id, 'enqueued', { message: `Queued from draft ${draft.id}` });
        database.exec('COMMIT');
      } catch (error) { database.exec('ROLLBACK'); throw error; }
      return getQueueItem(id);
    }

    function cancelQueueItem(id) {
      const itemId = requireText(id, 'id');
      const now = clock();
      database.exec('BEGIN IMMEDIATE');
      try {
        const current = database.prepare('SELECT status FROM queue_items WHERE id=?').get(itemId);
        if (!current) throw new Error('Queue item not found');
        if (!['pending', 'paused', 'failed'].includes(current.status)) throw new Error(`Queue item in status ${current.status} cannot be cancelled`);
        database.prepare("UPDATE queue_items SET status='cancelled', next_retry_at=NULL, updated_at=? WHERE id=?").run(now, itemId);
        appendQueueEvent(itemId, 'cancelled');
        database.exec('COMMIT');
      } catch (error) { database.exec('ROLLBACK'); throw error; }
      return getQueueItem(itemId);
    }

    function setQueueItemStatus({ id, status, expectedStatus = null }) {
      const itemId = requireText(id, 'id');
      const target = requireText(status, 'status', 32);
      if (!QUEUE_STATUSES.has(target)) throw new TypeError('Invalid queue status');
      const now = clock();
      database.exec('BEGIN IMMEDIATE');
      try {
        const current = database.prepare('SELECT status FROM queue_items WHERE id=?').get(itemId);
        if (!current) throw new Error('Queue item not found');
        if (expectedStatus !== null && current.status !== expectedStatus) {
          throw new Error(`Queue item status changed concurrently; expected ${expectedStatus} but found ${current.status}`);
        }
        database.prepare('UPDATE queue_items SET status=?, next_retry_at=NULL, updated_at=? WHERE id=?').run(target, now, itemId);
        appendQueueEvent(itemId, `status_${target}`);
        database.exec('COMMIT');
      } catch (error) { database.exec('ROLLBACK'); throw error; }
      return getQueueItem(itemId);
    }

    function updateQueuePriority({ id, priority }) {
      const itemId = requireText(id, 'id');
      if (!Number.isInteger(priority) || priority < -100 || priority > 100) throw new TypeError('Priority must be an integer from -100 to 100');
      const now = clock();
      database.exec('BEGIN IMMEDIATE');
      try {
        const current = database.prepare('SELECT status FROM queue_items WHERE id=?').get(itemId);
        if (!current) throw new Error('Queue item not found');
        if (current.status !== 'pending') throw new Error('Only pending queue items can change priority');
        database.prepare('UPDATE queue_items SET priority=?, updated_at=? WHERE id=?').run(priority, now, itemId);
        appendQueueEvent(itemId, 'priority_changed', { message: `Priority set to ${priority}` });
        database.exec('COMMIT');
      } catch (error) { database.exec('ROLLBACK'); throw error; }
      return getQueueItem(itemId);
    }

    function reorderQueueItems(orderedIds) {
      if (!Array.isArray(orderedIds) || !orderedIds.length || orderedIds.length > 1000 || orderedIds.some((value) => typeof value !== 'string')) throw new TypeError('Ordered queue ids are required');
      if (new Set(orderedIds).size !== orderedIds.length) throw new TypeError('Ordered queue ids must be unique');
      const now = clock();
      database.exec('BEGIN IMMEDIATE');
      try {
        const currentPending = database.prepare("SELECT id FROM queue_items WHERE status='pending' ORDER BY sort_order, id").all().map((row) => row.id);
        if (orderedIds.length !== currentPending.length || orderedIds.some((id) => !currentPending.includes(id))) throw new Error('Reorder must include every pending queue item exactly once');
        for (const [index, id] of orderedIds.entries()) {
          const changed = database.prepare("UPDATE queue_items SET sort_order=?, updated_at=? WHERE id=? AND status='pending'").run(index + 1, now, id);
          if (!Number(changed.changes)) throw new Error('Only pending queue items can be reordered');
        }
        database.exec('COMMIT');
      } catch (error) { database.exec('ROLLBACK'); throw error; }
      return listQueueItems({ statuses: ['pending'] });
    }

    function setGlobalQueuePaused(paused) {
      database.prepare(`INSERT INTO app_settings(key, value_json, updated_at) VALUES ('queue.global_paused', ?, ?)
        ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=excluded.updated_at`)
        .run(JSON.stringify(Boolean(paused)), clock());
      return Boolean(paused);
    }

    function isGlobalQueuePaused() {
      const row = database.prepare('SELECT value_json FROM app_settings WHERE key=?').get('queue.global_paused');
      return row ? JSON.parse(row.value_json) === true : false;
    }

    // Atomic claim: guarded UPDATE inside one transaction; two workers can never claim the same item.
    function claimNextQueueItem({ workerId = 'worker' } = {}) {
      const now = clock();
      database.exec('BEGIN IMMEDIATE');
      try {
        if (isGlobalQueuePaused()) { database.exec('COMMIT'); return null; }
        const candidates = database.prepare(`
          SELECT id FROM queue_items
          WHERE status='pending'
            AND (scheduled_at IS NULL OR scheduled_at <= ?)
            AND (ready_at IS NULL OR ready_at <= ?)
            AND (next_retry_at IS NULL OR next_retry_at <= ?)
          ORDER BY priority DESC, sort_order, created_at, id LIMIT 1`).all(now, now, now);
        if (!candidates.length) { database.exec('COMMIT'); return null; }
        const claimed = database.prepare(`UPDATE queue_items SET status='processing', updated_at=?, attempt_count=attempt_count+1 WHERE id=? AND status='pending'`).run(now, candidates[0].id);
        if (!Number(claimed.changes)) { database.exec('ROLLBACK'); return null; }
        const item = database.prepare(`SELECT ${queueColumns} FROM queue_items WHERE id=?`).get(candidates[0].id);
        appendQueueEvent(item.id, 'claimed', { attemptCount: item.attempt_count, message: `Claimed by ${requireText(workerId, 'workerId', 128)}` });
        database.exec('COMMIT');
        return item;
      } catch (error) { database.exec('ROLLBACK'); throw error; }
    }

    function completeQueueItem({ id, message = null }) {
      const itemId = requireText(id, 'id');
      const now = clock();
      database.exec('BEGIN IMMEDIATE');
      try {
        const current = database.prepare('SELECT status FROM queue_items WHERE id=?').get(itemId);
        if (!current) throw new Error('Queue item not found');
        if (current.status !== 'processing') throw new Error(`Queue item in status ${current.status} cannot be completed`);
        database.prepare("UPDATE queue_items SET status='completed', next_retry_at=NULL, updated_at=? WHERE id=?").run(now, itemId);
        appendQueueEvent(itemId, 'completed', { message: message === null ? null : sanitizeErrorText(message) });
        database.exec('COMMIT');
      } catch (error) { database.exec('ROLLBACK'); throw error; }
      return getQueueItem(itemId);
    }

    function failQueueItem({ id, category, message, maxAttempts = 3, retryDelayMs = 60000, backoffCapMs = 3600000 }) {
      const itemId = requireText(id, 'id');
      if (!['transient', 'permanent', 'user_action_required'].includes(category)) throw new TypeError('Invalid error category');
      if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 10) throw new TypeError('Max attempts must be from 1 to 10');
      if (!Number.isInteger(retryDelayMs) || retryDelayMs < 0) throw new TypeError('Retry delay must be a non-negative integer');
      if (!Number.isInteger(backoffCapMs) || backoffCapMs < 0) throw new TypeError('Backoff cap must be a non-negative integer');
      const sanitized = sanitizeErrorText(message);
      const now = clock();
      database.exec('BEGIN IMMEDIATE');
      try {
        const current = database.prepare('SELECT status, attempt_count FROM queue_items WHERE id=?').get(itemId);
        if (!current) throw new Error('Queue item not found');
        if (current.status !== 'processing') throw new Error(`Queue item in status ${current.status} cannot be failed`);
        const retriesLeft = maxAttempts - current.attempt_count;
        const willRetry = category === 'transient' && retriesLeft > 0;
        let nextRetryAt = null;
        let delayMs = null;
        if (willRetry) {
          const base = Math.min(retryDelayMs * Math.pow(2, Math.max(0, current.attempt_count - 1)), backoffCapMs);
          delayMs = Math.round(base);
          nextRetryAt = new Date(Date.parse(now) + delayMs).toISOString();
        }
        database.prepare(`UPDATE queue_items SET status=?, next_retry_at=?, retry_delay_ms=?, retry_backoff_cap_ms=?, error_category=?, error_message=?, updated_at=? WHERE id=?`)
          .run(willRetry ? 'pending' : 'failed', nextRetryAt, delayMs, backoffCapMs, category, sanitized, now, itemId);
        appendQueueEvent(itemId, willRetry ? 'retry_scheduled' : 'failed', { attemptCount: current.attempt_count, message: `${category}: ${sanitized}` });
        database.exec('COMMIT');
      } catch (error) { database.exec('ROLLBACK'); throw error; }
      return getQueueItem(itemId);
    }

    function retryQueueItem({ id, retryDelayMs = 60000, backoffCapMs = 3600000 }) {
      const itemId = requireText(id, 'id');
      if (!Number.isInteger(retryDelayMs) || retryDelayMs < 0) throw new TypeError('Retry delay must be a non-negative integer');
      if (!Number.isInteger(backoffCapMs) || backoffCapMs < 0) throw new TypeError('Backoff cap must be a non-negative integer');
      const now = clock();
      database.exec('BEGIN IMMEDIATE');
      try {
        const current = database.prepare('SELECT status FROM queue_items WHERE id=?').get(itemId);
        if (!current) throw new Error('Queue item not found');
        if (current.status !== 'failed') throw new Error('Only failed queue items can be retried manually');
        const nextRetryAt = new Date(Date.parse(now) + retryDelayMs).toISOString();
        database.prepare("UPDATE queue_items SET status='pending', next_retry_at=?, retry_delay_ms=?, retry_backoff_cap_ms=?, error_category=NULL, error_message=NULL, updated_at=? WHERE id=?")
          .run(nextRetryAt, retryDelayMs, backoffCapMs, now, itemId);
        appendQueueEvent(itemId, 'manual_retry', { message: 'Manual retry requested' });
        database.exec('COMMIT');
      } catch (error) { database.exec('ROLLBACK'); throw error; }
      return getQueueItem(itemId);
    }

    function recoverStaleProcessingItems() {
      const now = clock();
      database.exec('BEGIN IMMEDIATE');
      try {
        const stale = database.prepare("SELECT id, attempt_count FROM queue_items WHERE status='processing'").all();
        for (const item of stale) {
          database.prepare("UPDATE queue_items SET status='pending', next_retry_at=NULL, updated_at=? WHERE id=?").run(now, item.id);
          appendQueueEvent(item.id, 'stale_recovered', { attemptCount: item.attempt_count, message: 'Recovered after restart; execution outcome unknown' });
        }
        database.exec('COMMIT');
        return stale.length;
      } catch (error) { database.exec('ROLLBACK'); throw error; }
    }

    // Single-instance execution lock so Electron and localhost never run workers together.
    function acquireQueueLock({ ownerId, ttlMs = 300000 }) {
      const owner = requireText(ownerId, 'ownerId', 128);
      if (!Number.isInteger(ttlMs) || ttlMs < 1000 || ttlMs > 86400000) throw new TypeError('Lock TTL must be from 1000 to 86400000 ms');
      const nowMs = Date.parse(clock());
      database.exec('BEGIN IMMEDIATE');
      try {
        const row = database.prepare('SELECT value_json FROM app_settings WHERE key=?').get('queue.execution_lock');
        if (row) {
          let existing = null;
          try { existing = JSON.parse(row.value_json); } catch { existing = null; }
          if (existing && typeof existing.expiresAt === 'number' && existing.expiresAt > nowMs && existing.ownerId !== owner) {
            database.exec('COMMIT');
            return null;
          }
        }
        const lock = { ownerId: owner, acquiredAt: new Date(nowMs).toISOString(), expiresAt: nowMs + ttlMs };
        database.prepare(`INSERT INTO app_settings(key, value_json, updated_at) VALUES ('queue.execution_lock', ?, ?)
          ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=excluded.updated_at`)
          .run(JSON.stringify(lock), new Date(nowMs).toISOString());
        database.exec('COMMIT');
        return lock;
      } catch (error) { database.exec('ROLLBACK'); throw error; }
    }

    function releaseQueueLock({ ownerId }) {
      const owner = requireText(ownerId, 'ownerId', 128);
      database.exec('BEGIN IMMEDIATE');
      try {
        const row = database.prepare('SELECT value_json FROM app_settings WHERE key=?').get('queue.execution_lock');
        let existing = null;
        try { existing = row ? JSON.parse(row.value_json) : null; } catch { existing = null; }
        if (!existing || existing.ownerId !== owner) { database.exec('COMMIT'); return false; }
        database.prepare('DELETE FROM app_settings WHERE key=?').run('queue.execution_lock');
        database.exec('COMMIT');
        return true;
      } catch (error) { database.exec('ROLLBACK'); throw error; }
    }

    function getQueueLock() {
      const row = database.prepare('SELECT value_json FROM app_settings WHERE key=?').get('queue.execution_lock');
      if (!row) return null;
      try { return JSON.parse(row.value_json); } catch { return null; }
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
      listDueScheduledDrafts, listUpcomingScheduled, updateScheduleTimeZone, scheduleApprovedDraft, rescheduleDraftAndQueue, cancelScheduleAndQueue,
      createProxy, getProxy, listProxies, updateProxy, deleteProxy, setProxyCredential, getProxyCredential,
      assignProxy, getAccountProxyAssignment, listProxyAssignments, updateProxyStatus, recordProxyCheck, listProxyHistory,
      createListing, getListing, updateListing, deleteListing, listListings, bulkUpdateListings, findDuplicateListing,
      createMediaAsset, getMediaAsset, listMediaAssets, updateMediaAsset, deleteMediaAssets,
      getTemplate, listTemplates, saveTemplate, deleteTemplate, saveDraft, listDrafts, getDraft,
      listDraftsByStatus, listDraftsBetween, listDueScheduledDrafts, listUpcomingScheduled, updateDraftStatus, updateScheduleTimeZone, scheduleApprovedDraft, rescheduleDraftAndQueue, cancelScheduleAndQueue, listDraftHistory,
      getQueueItem, listQueueItems, listQueueEvents, appendQueueEvent, enqueueDraft,
      cancelQueueItem, setQueueItemStatus, updateQueuePriority, reorderQueueItems,
      setGlobalQueuePaused, isGlobalQueuePaused, claimNextQueueItem, completeQueueItem,
      failQueueItem, retryQueueItem, recoverStaleProcessingItems,
      acquireQueueLock, releaseQueueLock, getQueueLock,
      saveSecret, getSecret, deleteSecret, setSetting, getSetting,
      close: () => database.close()
    });
  } catch (error) {
    database.close();
    throw error;
  }
}

module.exports = Object.freeze({ createDataRepository, createSecretVault });
