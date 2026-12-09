const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createDataRepository } = require('../src/shared/data-repository.cjs');
const { createAppServices } = require('../src/shared/app-services.cjs');

function createSafeStorage() {
  return {
    isEncryptionAvailable: () => true,
    encryptString: (value) => Buffer.from(value, 'utf8'),
    decryptString: (value) => Buffer.from(value).toString('utf8')
  };
}

async function run() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'phase5-'));
  const databasePath = path.join(directory, 'app.sqlite');
  const repository = createDataRepository({ DatabaseSync, databasePath, safeStorage: createSafeStorage() });
  try {
    assert.equal(repository.schemaVersion, 3);
    const services = createAppServices({ repository, secureStorageAvailable: true });
    const listingResult = await services.createListing({ title: 'Apartment 2 BR', category: 'Apartment', price: '1250000000', location: 'Jakarta', description: 'Near station<br>Ready now', mediaRefs: ['media:photo-1'] });
    assert.equal(listingResult.ok, true);
    const listing = listingResult.data;
    assert.equal(listing.description, 'Near station\nReady now');
    assert.deepEqual(listing.mediaRefs, ['media:photo-1']);
    assert.equal((await services.findDuplicateListing({ title: ' apartment 2 br ', category: 'apartment' })).data.id, listing.id);
    assert.equal((await services.listListings({ query: 'station' })).data.length, 1);
    assert.equal((await services.listListings({ category: 'Other' })).data.length, 0);

    const listing2 = (await services.createListing({ title: 'House 3 BR', category: 'House', price: '500000000', location: 'Bandung' })).data;
    const bulk = await services.bulkUpdateListings({ ids: [listing.id, listing2.id], changes: { location: 'Indonesia', category: 'Homes' } });
    assert.equal(bulk.data.length, 2);
    assert.ok(bulk.data.every((row) => row.location === 'Indonesia' && row.category === 'Homes'));

    const template = (await services.saveTemplate({ name: 'Apartment listing', platform: 'instagram', category: 'Homes', body: '{judul}\n{lokasi}\n{harga}\n{nama_agent}\n{nomor_wa}\n{unknown}' })).data;
    assert.equal(template.platform, 'instagram');
    assert.equal((await services.listTemplates({ platform: 'instagram', category: 'homes' })).data.length, 1);
    repository.createAccount({ id: 'phase5-account', platform: 'instagram', label: 'Agent' });
    repository.database;
    const raw = new DatabaseSync(databasePath);
    raw.prepare('INSERT INTO profiles(id, account_id, display_name, fields_json, updated_at) VALUES (?, ?, ?, ?, ?)').run('profile-1', 'phase5-account', 'Agent', JSON.stringify({ nama_agent: 'Profile Agent', nomor_wa: '0800000' }), new Date().toISOString());
    raw.close();
    repository.setSetting('contentDefaults', { nama_agent: 'Default Agent', nomor_wa: 'Default phone' });
    const preview = await services.previewContent({ listingId: listing.id, platform: 'instagram', templateId: template.id, accountId: 'phase5-account', currency: 'IDR' });
    assert.equal(preview.ok, true);
    assert.match(preview.data.body, /Apartment 2 BR/);
    assert.match(preview.data.body, /Profile Agent/);
    assert.match(preview.data.body, /0800000/);
    assert.match(preview.data.body, /Rp/);
    assert.deepEqual(preview.data.missingVariables, ['unknown']);
    assert.equal((await services.listContentDrafts({})).data.length, 0, 'Preview must not persist a draft');

    const draft = await services.saveContentDraft({ listingId: listing.id, platform: 'instagram', templateId: template.id, accountId: 'phase5-account', currency: 'IDR' });
    assert.equal(draft.ok, true);
    assert.equal(draft.data.platform, 'instagram');
    assert.deepEqual(draft.data.missingVariables, ['unknown']);
    for (const platform of ['facebook', 'instagram', 'threads', 'tiktok']) {
      const variantTemplate = (await services.saveTemplate({ name: `Variant ${platform}`, platform, category: 'Homes', body: '{judul} in {lokasi}' })).data;
      const variant = await services.saveContentDraft({ listingId: listing.id, platform, templateId: variantTemplate.id });
      assert.equal(variant.ok, true);
      assert.equal(variant.data.platform, platform);
    }
    assert.equal((await services.listContentDrafts({ listingId: listing.id })).data.length, 5);
    assert.equal((await services.deleteListing({ id: listing2.id })).data.deleted, true);
    console.log('Phase 5 checks passed: migration, listing CRUD/search/filter/duplicate/bulk edit, template CRUD, variable resolution, formatting, media references, preview-only, and four-platform drafts.');
  } finally {
    repository.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
