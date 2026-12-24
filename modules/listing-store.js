(function (root, factory) {
  if (typeof module === 'object' && module.exports && typeof window === 'undefined') {
    module.exports = factory();
  } else {
    root.SMListingStore = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const STORAGE_KEY = 'sm_listings_v1';
  const VALID_STATUSES = ['draft', 'ready', 'archived'];
  const VALID_PLATFORMS = ['all', 'facebook', 'carousell'];

  function getDefaultStorage() {
    try {
      if (typeof localStorage !== 'undefined' && localStorage) return localStorage;
    } catch (e) {}
    return null;
  }

  function genId() {
    return 'lst_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function normalizePrice(val) {
    if (val === null || val === undefined) return '';
    let s = String(val).trim();
    if (/^[0-9]+([.,][0-9]+)?[eE][+-]?[0-9]+$/.test(s)) {
      s = String(Math.round(Number(s.replace(',', '.'))));
    }
    return s.replace(/[^0-9]/g, '');
  }

  function normalizeArray(val) {
    if (Array.isArray(val)) return val.map(x => String(x || '').trim()).filter(Boolean);
    if (typeof val === 'string') {
      return val.split(/[;\n]+/).map(x => x.trim()).filter(Boolean);
    }
    return [];
  }

  const EXCEL_COLUMNS = {
    akun: ['akun', 'account', 'accountid'],
    category: ['kategori', 'kategoritarget', 'category', 'cat'],
    title: ['judul', 'title', 'namaproduk', 'apayangandajual', 'produk', 'nama', 'namabarang', 'listingtitle'],
    price: ['harga', 'price', 'hargarp'],
    location: ['lokasi', 'location', 'kota', 'lokasitarget', 'lokasimeetup', 'meetup'],
    desc: ['keterangan', 'deskripsi', 'description', 'desc', 'detail'],
    photos: ['foto', 'photo', 'photos', 'gambar', 'image', 'images', 'fotoproduk'],
    cond: ['kondisi', 'condition', 'cond']
  };
  const EXCEL_HEADER = Object.values(EXCEL_COLUMNS).slice(0, 7).map(names => names[0]);

  function parseExcelRows(rows) {
    const text = value => String(value ?? '').trim();
    const nonempty = rows.filter(row => Array.isArray(row) && row.some(value => text(value) !== ''));
    if (!nonempty.length) return [];
    const headers = nonempty[0].map(value => text(value).toLowerCase().replace(/[^a-z0-9]/g, ''));
    const columns = Object.fromEntries(Object.entries(EXCEL_COLUMNS).map(([key, aliases]) => [key, headers.findIndex(header => aliases.includes(header))]));
    const hasHeader = columns.title >= 0 || columns.price >= 0;
    if (!hasHeader) Object.keys(EXCEL_COLUMNS).slice(1).forEach((key, index) => { columns[key] = index; });
    if (!hasHeader) columns.akun = -1;
    return (hasHeader ? nonempty.slice(1) : nonempty).map(row => Object.fromEntries(
      Object.entries(columns).map(([key, index]) => [key, text(row[index])])
    )).filter(row => row.title || normalizePrice(row.price));
  }

  function normalizeListing(raw, existing) {
    const now = new Date().toISOString();
    const base = existing || {};
    const status = VALID_STATUSES.includes(raw.status) ? raw.status : (base.status || 'ready');
    const platformTarget = VALID_PLATFORMS.includes(raw.platformTarget)
      ? raw.platformTarget
      : (base.platformTarget || 'all');

    const title = raw.title !== undefined ? String(raw.title).trim() : (base.title || '');
    const price = raw.price === undefined ? (base.price ?? '')
      : raw === existing && Number.isSafeInteger(raw.price) && raw.price >= 0 ? raw.price
      : normalizePrice(raw.price);
    const category = raw.category !== undefined ? String(raw.category).trim() : (base.category || 'Persewaan');
    const location = raw.location !== undefined ? String(raw.location).trim() : (base.location || '');
    const desc = raw.desc !== undefined ? String(raw.desc) : (base.desc || '');
    const condition = raw.condition !== undefined ? String(raw.condition).trim() : (base.condition || 'Baru');
    const notes = raw.notes !== undefined ? String(raw.notes).trim() : (base.notes || '');

    const mediaIds = raw.mediaIds !== undefined
      ? Array.from(new Set(normalizeArray(raw.mediaIds)))
      : (base.mediaIds ? base.mediaIds.slice() : []);

    const photoPaths = raw.photoPaths !== undefined
      ? normalizeArray(raw.photoPaths)
      : (base.photoPaths ? base.photoPaths.slice() : []);

    const tags = raw.tags !== undefined
      ? Array.from(new Set((Array.isArray(raw.tags) ? normalizeArray(raw.tags) : String(raw.tags).split(/[,;\n]+/).map(t => t.trim()).filter(Boolean)).map(t => t.toLowerCase())))
      : (base.tags ? base.tags.slice() : []);

    const targets = Array.isArray(raw.facebookTargetAccountIds)
      ? raw.facebookTargetAccountIds : base.facebookTargetAccountIds;

    return {
      id: base.id || raw.id || genId(),
      ...(Array.isArray(targets) ? {
        facebookTargetAccountIds: [...new Set(targets.filter(id => typeof id === 'string' && id.trim()))]
      } : {}),
      title,
      akun: raw.akun !== undefined ? String(raw.akun).trim() : (base.akun || ''),
      accountId: raw.accountId !== undefined ? String(raw.accountId) : (base.accountId || ''),
      ...((typeof (raw.agentProfileId ?? base.agentProfileId) === 'string' && (raw.agentProfileId ?? base.agentProfileId))
        ? { agentProfileId: raw.agentProfileId ?? base.agentProfileId } : {}),
      price,
      category: category || 'Persewaan',
      location,
      desc,
      condition,
      mediaIds,
      photoPaths,
      tags,
      platformTarget,
      status,
      notes,
      createdAt: base.createdAt || raw.createdAt || now,
      updatedAt: now
    };
  }

  function createStore(options) {
    const opts = options || {};
    const storageKey = opts.storageKey || STORAGE_KEY;
    const storage = opts.storage || getDefaultStorage();
    let items = [];
    let loaded = false;

    function load() {
      items = [];
      if (storage) {
        try {
          const raw = storage.getItem(storageKey);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              items = parsed.map(r => normalizeListing(r, r));
            }
          }
        } catch (e) {
          items = [];
        }
      }
      loaded = true;
      return items.slice();
    }

    let persistenceError = '';

    function save() {
      if (!storage) {
        persistenceError = 'Listing storage is unavailable.';
        return false;
      }
      try {
        storage.setItem(storageKey, JSON.stringify(items));
        persistenceError = '';
        return true;
      } catch (e) {
        persistenceError = e && e.message ? e.message : 'Listing storage write failed.';
        return false;
      }
    }

    function ensureLoaded() {
      if (!loaded) load();
    }

    function snapshot() {
      ensureLoaded();
      return JSON.parse(JSON.stringify(items));
    }

    function restoreSnapshot(value) {
      ensureLoaded();
      if (!Array.isArray(value)) return { ok: false, error: 'Invalid listing snapshot.' };
      const previous = items;
      items = value.map(row => normalizeListing(row, row));
      if (!save()) { items = previous; return { ok: false, error: 'Listing snapshot could not be saved.' }; }
      return { ok: true };
    }

    function getAll() {
      ensureLoaded();
      return items.slice();
    }

    function getById(id) {
      ensureLoaded();
      return items.find(x => x.id === id) || null;
    }

    function validate(data) {
      const errors = [];
      if (!data || !String(data.title || '').trim()) {
        errors.push('Judul listing wajib diisi.');
      }
      if (!normalizePrice(data && data.price)) {
        errors.push('Harga wajib diisi dengan angka.');
      }
      return { ok: errors.length === 0, errors };
    }

    function create(data) {
      ensureLoaded();
      const item = normalizeListing(data || {});
      items.unshift(item);
      if (!save()) { items.shift(); return null; }
      return item;
    }

    function update(id, patch) {
      ensureLoaded();
      const idx = items.findIndex(x => x.id === id);
      if (idx === -1) return null;
      const previous = items[idx];
      const updated = normalizeListing(patch || {}, previous);
      if (typeof patch?.price === 'number' && Number.isSafeInteger(patch.price) && patch.price >= 0) updated.price = patch.price;
      items[idx] = updated;
      if (!save()) { items[idx] = previous; return null; }
      return updated;
    }

    function remove(id) {
      ensureLoaded();
      const previous = items;
      items = items.filter(x => x.id !== id);
      if (items.length === previous.length) return false;
      if (!save()) { items = previous; return false; }
      return true;
    }

    function bulkRemove(ids) {
      ensureLoaded();
      const set = new Set(Array.isArray(ids) ? ids : []);
      const previous = items;
      items = items.filter(x => !set.has(x.id));
      const removed = previous.length - items.length;
      if (removed > 0 && !save()) { items = previous; return 0; }
      return removed;
    }

    function duplicate(id) {
      ensureLoaded();
      const src = getById(id);
      if (!src) return null;
      const copy = normalizeListing(Object.assign({}, src, {
        id: undefined,
        title: src.title + ' (Salinan)',
        createdAt: undefined,
        updatedAt: undefined
      }));
      items.unshift(copy);
      if (!save()) { items.shift(); return null; }
      return copy;
    }

    function search(filter) {
      ensureLoaded();
      const f = filter || {};
      const q = String(f.query || '').trim().toLowerCase();
      const cat = String(f.category || '').trim().toLowerCase();
      const plat = String(f.platformTarget || '').trim().toLowerCase();
      const st = String(f.status || '').trim().toLowerCase();

      return items.filter(item => {
        if (st && st !== 'all' && item.status !== st) return false;
        if (plat && plat !== 'all' && item.platformTarget !== plat && item.platformTarget !== 'all') return false;
        if (cat && cat !== 'all' && item.category.toLowerCase() !== cat) return false;
        if (q) {
          const hay = [
            item.title,
            item.category,
            item.location,
            item.desc,
            item.notes,
            (item.tags || []).join(' ')
          ].join(' ').toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    }

    function getCategories() {
      ensureLoaded();
      const set = new Set();
      items.forEach(x => { if (x.category) set.add(x.category); });
      return Array.from(set).sort((a, b) => a.localeCompare(b));
    }

    function importFromRows(rows, importOpts) {
      ensureLoaded();
      const io = importOpts || {};
      const baseDir = io.baseDir || '';
      const platformTarget = VALID_PLATFORMS.includes(io.platformTarget) ? io.platformTarget : 'all';
      const created = [];
      (Array.isArray(rows) ? rows : []).forEach(r => {
        if (!r || (!String(r.title || '').trim() && !normalizePrice(r.price))) return;
        let photoSpecs = [];
        if (r.photos) {
          photoSpecs = String(r.photos).split(/[;\r\n]+/).map(s => s.trim()).filter(Boolean).map(ref => {
            if (!baseDir) return ref;
            const isAbs = /^[a-zA-Z]:[\\/]/.test(ref) || ref.startsWith('\\\\') || ref.startsWith('/');
            if (isAbs) return ref;
            const separator = baseDir.includes('\\') || /^[a-z]:/i.test(baseDir) ? '\\' : '/';
            return baseDir.replace(/[\\/]+$/, '') + separator + ref;
          });
        }
        const akun = String(r.akun ?? '').trim();
        const matches = akun && Array.isArray(io.accounts)
          ? io.accounts.filter(account => account.id != null && (String(account.id) === akun || account.name === akun))
          : [];
        const item = normalizeListing({
          akun,
          accountId: matches.length === 1 ? matches[0].id : '',
          title: r.title || '',
          price: r.price || '',
          category: r.category || 'Persewaan',
          location: r.location || '',
          desc: r.desc || '',
          condition: r.cond || r.condition || 'Baru',
          photoPaths: photoSpecs,
          platformTarget,
          status: 'ready'
        });
        items.push(item);
        created.push(item);
      });
      if (created.length > 0 && !save()) {
        items.splice(items.length - created.length, created.length);
        return [];
      }
      return created;
    }

    function listingTemplate() {
      return [EXCEL_HEADER.slice()];
    }

    function exportToAoa(ids, mediaStore) {
      ensureLoaded();
      const set = Array.isArray(ids) && ids.length ? new Set(ids) : null;
      const list = set ? items.filter(x => set.has(x.id)) : items;
      const header = [...EXCEL_HEADER, 'kondisi'];
      const rows = list.map(item => {
        const paths = resolvePhotoPaths(item, mediaStore);
        return [
          item.akun || '',
          item.category || '',
          item.title || '',
          item.price === '' || item.price == null ? '' : Number(item.price),
          item.location || '',
          item.desc || '',
          paths.join('; '),
          item.condition || 'Baru'
        ];
      });
      return [header].concat(rows);
    }

    function resolvePhotoPaths(listing, mediaStore) {
      const out = [];
      if (!listing) return out;
      if (mediaStore && Array.isArray(listing.mediaIds) && listing.mediaIds.length) {
        const mediaItems = mediaStore.getByIds(listing.mediaIds);
        mediaItems.forEach(m => {
          if (m && m.path) out.push(m.path);
        });
      }
      if (Array.isArray(listing.photoPaths)) {
        listing.photoPaths.forEach(p => {
          if (p && !out.includes(p)) out.push(p);
        });
      }
      return out;
    }

    function toAutomationRow(listing, mediaStore) {
      const paths = resolvePhotoPaths(listing, mediaStore);
      const inlineItems = [];
      if (mediaStore && Array.isArray(listing.mediaIds) && listing.mediaIds.length) {
        const mediaItems = mediaStore.getByIds(listing.mediaIds);
        mediaItems.forEach(m => {
          if (m && !m.path && (m.dataUrl || m.thumb)) {
            inlineItems.push({
              name: m.name || 'foto.jpg',
              sourceName: m.name || 'foto.jpg',
              type: m.type || (String(m.dataUrl || m.thumb).match(/^data:([^;,]+)/) || [])[1] || 'image/jpeg',
              data: m.dataUrl || m.thumb
            });
          }
        });
      }
      return {
        listingId: listing.id,
        category: listing.category || 'Persewaan',
        title: listing.title || '',
        price: String(listing.price ?? ''),
        location: listing.location || '',
        desc: listing.desc || '',
        cond: listing.condition || 'Baru',
        photos: paths.join('; '),
        _inlinePhotos: inlineItems
      };
    }

    function getPersistenceError() { return persistenceError; }

    function updateMediaReferences(mediaIds, removeIds) {
      ensureLoaded();
      const removed = new Set(Array.isArray(removeIds) ? removeIds : []);
      const targets = Array.isArray(mediaIds) ? mediaIds : [];
      const affected = items.filter(item => targets.includes(item.id));
      if (!affected.length) return { ok: true, count: 0 };
      const previous = items;
      items = items.map(item => targets.includes(item.id)
        ? normalizeListing({ mediaIds: item.mediaIds.filter(id => !removed.has(id)) }, item)
        : item);
      if (!save()) {
        items = previous;
        return { ok: false, count: 0, error: persistenceError };
      }
      return { ok: true, count: affected.length };
    }

    function exportBackup() {
      ensureLoaded();
      return {
        version: 1,
        exportedAt: new Date().toISOString(),
        listings: items.map(item => ({ ...item, mediaIds: item.mediaIds.slice(), photoPaths: item.photoPaths.slice(), tags: item.tags.slice() }))
      };
    }

    function importBackup(payload, options) {
      ensureLoaded();
      const opts = options || {};
      const list = payload && Array.isArray(payload.listings) ? payload.listings : (Array.isArray(payload) ? payload : null);
      if (!list) return { ok: false, count: 0, error: 'Format backup listing tidak valid.' };
      if (list.length > 100000 || list.some(r => !r || typeof r !== 'object' || Array.isArray(r))) return { ok: false, count: 0, error: 'Entri backup listing tidak valid.' };
      const normalized = list.map(r => normalizeListing(r, r));
      const previous = items;
      if (opts.merge) {
        const byId = new Map(items.map(x => [x.id, x]));
        normalized.forEach(n => byId.set(n.id, n));
        items = Array.from(byId.values());
      } else {
        items = normalized;
      }
      if (!save()) { items = previous; return { ok: false, count: 0, error: persistenceError }; }
      return { ok: true, count: normalized.length };
    }

    return {
      STORAGE_KEY,
      load,
      save,
      getAll,
      getById,
      validate,
      create,
      update,
      remove,
      bulkRemove,
      duplicate,
      search,
      getCategories,
      getPersistenceError,
      updateMediaReferences,
      listingTemplate,
      parseExcelRows,
      importFromRows,
      exportToAoa,
      resolvePhotoPaths,
      toAutomationRow,
      exportBackup,
      importBackup,
      snapshot,
      restoreSnapshot,
      createStore
    };
  }

  const defaultInstance = createStore();
  defaultInstance.createStore = createStore;
  return defaultInstance;
}));
