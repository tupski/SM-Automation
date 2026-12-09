const MIGRATIONS = Object.freeze([
  Object.freeze({
    version: 1,
    name: 'phase2-core-local-data',
    sql: `
      CREATE TABLE accounts (
        id TEXT PRIMARY KEY,
        platform TEXT NOT NULL CHECK (platform IN ('facebook', 'instagram', 'threads', 'tiktok')),
        label TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'inactive',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE account_sessions (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'unknown',
        partition_key TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX account_sessions_account_id_idx ON account_sessions(account_id);
      CREATE TABLE profiles (
        id TEXT PRIMARY KEY,
        account_id TEXT UNIQUE REFERENCES accounts(id) ON DELETE CASCADE,
        display_name TEXT,
        fields_json TEXT NOT NULL DEFAULT '{}',
        updated_at TEXT NOT NULL
      );
      CREATE TABLE proxies (
        id TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        protocol TEXT NOT NULL CHECK (protocol IN ('http', 'https', 'socks5')),
        host TEXT NOT NULL,
        port INTEGER NOT NULL CHECK (port BETWEEN 1 AND 65535),
        status TEXT NOT NULL DEFAULT 'unknown',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE proxy_assignments (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL UNIQUE REFERENCES accounts(id) ON DELETE CASCADE,
        proxy_id TEXT REFERENCES proxies(id) ON DELETE SET NULL,
        policy TEXT NOT NULL CHECK (policy IN ('dedicated', 'sticky')),
        status TEXT NOT NULL DEFAULT 'active',
        assigned_at TEXT NOT NULL
      );
      CREATE INDEX proxy_assignments_proxy_id_idx ON proxy_assignments(proxy_id);
      CREATE TABLE proxy_connection_history (
        id TEXT PRIMARY KEY,
        proxy_id TEXT NOT NULL REFERENCES proxies(id) ON DELETE CASCADE,
        account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
        status TEXT NOT NULL,
        latency_ms INTEGER CHECK (latency_ms IS NULL OR latency_ms >= 0),
        error_code TEXT,
        checked_at TEXT NOT NULL
      );
      CREATE INDEX proxy_history_proxy_time_idx ON proxy_connection_history(proxy_id, checked_at);
      CREATE TABLE app_settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE secret_blobs (
        id TEXT PRIMARY KEY,
        owner_type TEXT NOT NULL CHECK (owner_type IN ('account', 'proxy', 'app')),
        owner_id TEXT NOT NULL,
        purpose TEXT NOT NULL,
        ciphertext BLOB NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(owner_type, owner_id, purpose)
      );
      CREATE INDEX secret_blobs_owner_idx ON secret_blobs(owner_type, owner_id);
    `
  }),
  Object.freeze({
    version: 2,
    name: 'phase4-proxy-auth-and-health',
    sql: `
      CREATE INDEX proxy_history_account_time_idx ON proxy_connection_history(account_id, checked_at);
      CREATE INDEX proxy_history_status_time_idx ON proxy_connection_history(status, checked_at);
    `
  }),
  Object.freeze({
    version: 3,
    name: 'phase5-listings-templates-and-drafts',
    sql: `
      CREATE TABLE listings (
        id TEXT PRIMARY KEY,
        category TEXT NOT NULL DEFAULT '',
        title TEXT NOT NULL,
        price TEXT NOT NULL DEFAULT '',
        location TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        media_refs_json TEXT NOT NULL DEFAULT '[]',
        fields_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX listings_title_idx ON listings(title COLLATE NOCASE);
      CREATE INDEX listings_category_idx ON listings(category COLLATE NOCASE);
      CREATE TABLE content_templates (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        platform TEXT NOT NULL CHECK (platform IN ('facebook', 'instagram', 'threads', 'tiktok')),
        category TEXT NOT NULL DEFAULT '',
        body TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX templates_platform_category_idx ON content_templates(platform, category COLLATE NOCASE);
      CREATE TABLE content_drafts (
        id TEXT PRIMARY KEY,
        listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
        template_id TEXT REFERENCES content_templates(id) ON DELETE SET NULL,
        platform TEXT NOT NULL CHECK (platform IN ('facebook', 'instagram', 'threads', 'tiktok')),
        body TEXT NOT NULL,
        missing_variables_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX content_drafts_listing_idx ON content_drafts(listing_id, updated_at);
    `
  }),
  Object.freeze({
    version: 4,
    name: 'phase6-media-library',
    sql: `
      CREATE TABLE media_assets (
        id TEXT PRIMARY KEY,
        original_name TEXT NOT NULL,
        stored_name TEXT NOT NULL UNIQUE,
        mime_type TEXT NOT NULL,
        media_type TEXT NOT NULL CHECK (media_type IN ('image', 'video')),
        byte_size INTEGER NOT NULL CHECK (byte_size >= 0),
        checksum_sha256 TEXT NOT NULL,
        width INTEGER,
        height INTEGER,
        duration_seconds REAL,
        category TEXT NOT NULL DEFAULT '',
        folder TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX media_assets_category_idx ON media_assets(category COLLATE NOCASE);
      CREATE INDEX media_assets_folder_idx ON media_assets(folder COLLATE NOCASE);
    `
  }),
  Object.freeze({
    version: 5,
    name: 'phase6-draft-media-snapshots',
    sql: `
      ALTER TABLE content_drafts ADD COLUMN media_refs_json TEXT NOT NULL DEFAULT '[]';
      UPDATE content_drafts SET media_refs_json = (
        SELECT media_refs_json FROM listings WHERE listings.id = content_drafts.listing_id
      );
    `
  }),
  Object.freeze({
    version: 6,
    name: 'phase7-approval-workflow-and-calendar',
    sql: `
      ALTER TABLE content_drafts ADD COLUMN status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'pending_approval', 'approved', 'rejected', 'scheduled', 'published', 'failed', 'cancelled'));
      ALTER TABLE content_drafts ADD COLUMN rejection_notes TEXT;
      ALTER TABLE content_drafts ADD COLUMN scheduled_at TEXT;
      ALTER TABLE content_drafts ADD COLUMN account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL;
      CREATE TABLE content_status_history (
        id TEXT PRIMARY KEY,
        draft_id TEXT NOT NULL REFERENCES content_drafts(id) ON DELETE CASCADE,
        from_status TEXT,
        to_status TEXT NOT NULL,
        notes TEXT,
        actor TEXT NOT NULL DEFAULT 'user',
        created_at TEXT NOT NULL
      );
      CREATE INDEX content_status_history_draft_idx ON content_status_history(draft_id, created_at);
      CREATE INDEX content_drafts_status_idx ON content_drafts(status, updated_at);
      CREATE INDEX content_drafts_schedule_idx ON content_drafts(scheduled_at);
    `
  }),
  Object.freeze({
    version: 7,
    name: 'phase8-persistent-queue',
    sql: `
      CREATE TABLE queue_items (
        id TEXT PRIMARY KEY,
        draft_id TEXT NOT NULL REFERENCES content_drafts(id) ON DELETE CASCADE,
        platform TEXT NOT NULL CHECK (platform IN ('facebook', 'instagram', 'threads', 'tiktok')),
        account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
        status TEXT NOT NULL DEFAULT 'pending'
          CHECK (status IN ('pending', 'processing', 'completed', 'failed', 'paused', 'cancelled')),
        priority INTEGER NOT NULL DEFAULT 0 CHECK (priority BETWEEN -100 AND 100),
        sort_order INTEGER NOT NULL DEFAULT 0,
        scheduled_at TEXT,
        ready_at TEXT,
        attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
        next_retry_at TEXT,
        retry_delay_ms INTEGER CHECK (retry_delay_ms IS NULL OR retry_delay_ms >= 0),
        retry_backoff_cap_ms INTEGER CHECK (retry_backoff_cap_ms IS NULL OR retry_backoff_cap_ms >= 0),
        error_category TEXT CHECK (error_category IS NULL OR error_category IN ('transient', 'permanent', 'user_action_required')),
        error_message TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX queue_items_status_idx ON queue_items(status, priority, sort_order, created_at);
      CREATE INDEX queue_items_draft_idx ON queue_items(draft_id, platform, account_id, status);
      CREATE INDEX queue_items_account_idx ON queue_items(account_id, status);
      CREATE INDEX queue_items_retry_idx ON queue_items(next_retry_at);
      CREATE TABLE queue_events (
        id TEXT PRIMARY KEY,
        item_id TEXT NOT NULL REFERENCES queue_items(id) ON DELETE CASCADE,
        event TEXT NOT NULL,
        attempt_count INTEGER,
        message TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX queue_events_item_idx ON queue_events(item_id, created_at);
    `
  })
]);

function applyMigrations(database) {
  database.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at TEXT NOT NULL
  )`);
  const readApplied = database.prepare('SELECT version FROM schema_migrations ORDER BY version');
  const insertApplied = database.prepare('INSERT INTO schema_migrations(version, name, applied_at) VALUES (?, ?, ?)');
  const appliedVersions = new Set(readApplied.all().map((row) => Number(row.version)));
  for (const migration of MIGRATIONS) {
    if (appliedVersions.has(migration.version)) continue;
    database.exec('BEGIN IMMEDIATE');
    try {
      database.exec(migration.sql);
      insertApplied.run(migration.version, migration.name, new Date().toISOString());
      database.exec('COMMIT');
    } catch (error) {
      try { database.exec('ROLLBACK'); } catch {}
      throw error;
    }
  }
  const known = new Set(MIGRATIONS.map(({ version }) => version));
  for (const version of appliedVersions) {
    if (!known.has(version)) throw new Error(`Database schema version ${version} is newer than this application`);
  }
  return Object.freeze({ version: MIGRATIONS.at(-1)?.version ?? 0 });
}

module.exports = Object.freeze({ MIGRATIONS, applyMigrations });
