(function (root, factory) {
  if (typeof module === 'object' && module.exports && typeof window === 'undefined') {
    module.exports = factory();
  } else {
    root.SMMediaStore = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const STORAGE_KEY = 'sm_media_library_v1';
  const BACKEND_KEY = 'media-library-v1';

  function getDefaultStorage() {
    try {
      if (typeof localStorage !== 'undefined' && localStorage) return localStorage;
    } catch (e) {}
    return null;
  }

  function getBackend(opts) {
    if (opts && opts.backend) return opts.backend;
    try {
      if (typeof window !== 'undefined' && window.smMediaStorage) return window.smMediaStorage;
    } catch (e) {}
    return null;
  }

  function genId() {
    return 'med_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function normalizeTags(val) {
    if (Array.isArray(val)) return Array.from(new Set(val.map(x => String(x || '').trim().toLowerCase()).filter(Boolean)));
    if (typeof val === 'string') {
      return Array.from(new Set(val.split(/[,;\n]+/).map(x => x.trim().toLowerCase()).filter(Boolean)));
    }
    return [];
  }

  function encodeMediaData(value, id, suffix) {
    if (typeof value !== 'string' || !value.startsWith('data:')) return value || '';
    const match = value.match(/^data:image\/(jpeg|png|webp);base64,([a-z0-9+/=]+)$/i);
    if (!match) throw new Error('Unsupported inline image data.');
    const extension = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
    return `media-cache:${id}-${suffix}.${extension}:${match[2]}`;
  }

  function decodeMediaData(value) {
    const match = typeof value === 'string' && value.match(/^media-cache:(med_[a-z0-9_-]+)-(thumb|full)\.(jpg|png|webp):([a-z0-9+/=]+)$/i);
    return match ? `data:image/${match[3] === 'jpg' ? 'jpeg' : match[3]};base64,${match[4]}` : (value || '');
  }

  function validateMediaRecord(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
    if (raw.id !== undefined && (typeof raw.id !== 'string' || !/^med_[a-z0-9_-]+$/i.test(raw.id))) return false;
    for (const key of ['name', 'path', 'mime', 'folder', 'thumb', 'dataUrl']) if (raw[key] !== undefined && typeof raw[key] !== 'string') return false;
    if (raw.size !== undefined && (!Number.isFinite(Number(raw.size)) || Number(raw.size) < 0)) return false;
    if (raw.tags !== undefined && !(typeof raw.tags === 'string' || Array.isArray(raw.tags))) return false;
    if (Array.isArray(raw.tags) && raw.tags.some(tag => typeof tag !== 'string')) return false;
    if (raw.thumb && raw.thumb.startsWith('data:') && !/^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(raw.thumb)) return false;
    if (raw.dataUrl && raw.dataUrl.startsWith('data:') && !/^data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=]+$/i.test(raw.dataUrl)) return false;
    return true;
  }

  function normalizeMedia(raw, existing) {
    const now = new Date().toISOString();
    const base = existing || {};
    return {
      id: base.id || raw.id || genId(),
      name: raw.name !== undefined ? String(raw.name).trim() : (base.name || 'media.jpg'),
      path: raw.path !== undefined ? String(raw.path).trim() : (base.path || ''),
      mime: raw.mime !== undefined ? String(raw.mime).trim() : (base.mime || 'image/jpeg'),
      size: raw.size !== undefined ? Number(raw.size) || 0 : (base.size || 0),
      folder: raw.folder !== undefined ? (String(raw.folder).trim() || 'Umum') : (base.folder || 'Umum'),
      tags: raw.tags !== undefined ? normalizeTags(raw.tags) : (base.tags ? base.tags.slice() : []),
      thumb: raw.thumb !== undefined ? String(raw.thumb || '') : (base.thumb || ''),
      dataUrl: raw.dataUrl !== undefined ? String(raw.dataUrl || '') : (base.dataUrl || ''),
      createdAt: base.createdAt || raw.createdAt || now,
      updatedAt: now
    };
  }

  function createStore(options) {
    const opts = options || {};
    const storageKey = opts.storageKey || STORAGE_KEY;
    const storage = opts.storage || getDefaultStorage();
    const backend = getBackend(opts);
    let items = [];
    let loaded = false;
    let migrationPending = false;
    let persistenceError = '';

    function load() {
      items = [];
      if (backend) {
        try {
          const result = backend.load();
          if (result && result.ok && Array.isArray(result.items)) {
            items = result.items.map(r => normalizeMedia(r, r));
            items = items.map(item => ({ ...item, thumb: decodeMediaData(item.thumb), dataUrl: decodeMediaData(item.dataUrl) }));
            if (storage) {
              try {
                const legacy = storage.getItem(storageKey);
                if (legacy) {
                  const parsed = JSON.parse(legacy);
                  if (!Array.isArray(parsed)) throw new Error('Legacy media data is invalid.');
                  const byId = new Map(items.map(item => [item.id, item]));
                  parsed.forEach(raw => { const normalized = normalizeMedia(raw, raw); if (!byId.has(normalized.id)) byId.set(normalized.id, normalized); });
                  items = Array.from(byId.values());
                  migrationPending = true;
                }
              } catch (e) { persistenceError = e.message || 'Legacy media migration data could not be read.'; }
            }
            loaded = true;
            if (migrationPending && save()) { try { if (storage) storage.removeItem(storageKey); } catch (_) {} }
            return items.slice();
          }
          persistenceError = result && result.error || 'Media storage load failed.';
        } catch (e) { persistenceError = e.message || 'Media storage load failed.'; }
      }
      if (storage) {
        try {
          const raw = storage.getItem(storageKey);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              items = parsed.map(r => normalizeMedia(r, r));
              migrationPending = !!backend;
              if (backend) items = items.map(item => ({ ...item, thumb: decodeMediaData(item.thumb), dataUrl: decodeMediaData(item.dataUrl) }));
            }
          }
        } catch (e) {
          persistenceError = e.message || 'Legacy media migration data could not be read.';
          items = [];
        }
      }
      loaded = true;
      if (migrationPending && backend && !save()) {
        persistenceError = persistenceError || 'Legacy media migration failed; old data remains available.';
      }
      return items.slice();
    }

    function save() {
      try {
        if (backend) {
          const stored = items.map(item => ({
            ...item,
            thumb: encodeMediaData(item.thumb, item.id, 'thumb'),
            dataUrl: encodeMediaData(item.dataUrl, item.id, 'full')
          }));
          const result = backend.save(stored);
          if (result && result.ok) {
            persistenceError = '';
            migrationPending = false;
            return true;
          }
          persistenceError = result && result.error || 'Media storage save failed.';
          return false;
        }
        if (storage) {
          storage.setItem(storageKey, JSON.stringify(items.map(item => ({ ...item, thumb: encodeMediaData(item.thumb, item.id, 'thumb'), dataUrl: encodeMediaData(item.dataUrl, item.id, 'full') }))));
          persistenceError = '';
          return true;
        }
        persistenceError = 'Media storage is unavailable.';
        return false;
      } catch (e) {
        persistenceError = e.message || 'Media storage save failed.';
        return false;
      }
    }

    function ensureLoaded() { if (!loaded) load(); }
    function getAll() { ensureLoaded(); return items.map(item => ({ ...item, thumb: decodeMediaData(item.thumb), dataUrl: decodeMediaData(item.dataUrl) })); }
    function getById(id) {
      ensureLoaded();
      const item = items.find(x => x.id === id);
      return item ? { ...item, thumb: decodeMediaData(item.thumb), dataUrl: decodeMediaData(item.dataUrl) } : null;
    }
    function getByIds(ids) {
      ensureLoaded();
      if (!Array.isArray(ids) || !ids.length) return [];
      const map = new Map(items.map(x => [x.id, x]));
      return ids.map(id => map.get(id)).filter(Boolean).map(item => ({ ...item, thumb: decodeMediaData(item.thumb), dataUrl: decodeMediaData(item.dataUrl) }));
    }

    function addItem(raw) {
      ensureLoaded();
      const normPath = raw && raw.path ? String(raw.path).trim() : '';
      if (normPath) {
        const existing = items.find(x => x.path && x.path.toLowerCase() === normPath.toLowerCase());
        if (existing) return updateItem(existing.id, {
          name: raw.name || existing.name, size: raw.size || existing.size,
          mime: raw.mime || existing.mime, folder: raw.folder || existing.folder,
          thumb: raw.thumb || existing.thumb, dataUrl: raw.dataUrl || existing.dataUrl,
          tags: raw.tags !== undefined ? raw.tags : existing.tags
        });
      }
      const item = normalizeMedia(raw || {});
      items.unshift(item);
      if (!save()) { items.shift(); return null; }
      return item;
    }

    function updateItem(id, patch) {
      ensureLoaded();
      const idx = items.findIndex(x => x.id === id);
      if (idx === -1) return null;
      const previous = items[idx];
      items[idx] = normalizeMedia(patch || {}, previous);
      if (!save()) { items[idx] = previous; return null; }
      return items[idx];
    }

    function removeItem(id) {
      ensureLoaded();
      const idx = items.findIndex(x => x.id === id);
      if (idx === -1) return false;
      const previous = items;
      items = items.filter(x => x.id !== id);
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

    function search(filter) {
      ensureLoaded();
      const f = filter || {};
      const q = String(f.query || '').trim().toLowerCase();
      const folder = String(f.folder || '').trim().toLowerCase();
      return items.filter(item => {
        if (folder && folder !== 'all' && (item.folder || '').toLowerCase() !== folder) return false;
        if (q) {
          const hay = [item.name, item.path, item.folder, (item.tags || []).join(' ')].join(' ').toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    }

    function getFolders() {
      ensureLoaded();
      const set = new Set(['Umum']);
      items.forEach(x => { if (x.folder) set.add(x.folder); });
      return Array.from(set).sort((a, b) => a.localeCompare(b));
    }

    function getPreviewSrc(item) {
      if (!item) return '';
      if (item.thumb) return decodeMediaData(item.thumb);
      if (item.dataUrl) return decodeMediaData(item.dataUrl);
      if (item.path) {
        const clean = item.path.replace(/\\/g, '/');
        return 'file:///' + clean.replace(/^\/+/, '');
      }
      return '';
    }

    function exportBackup() {
      ensureLoaded();
      return {
        version: 1,
        exportedAt: new Date().toISOString(),
        media: items.map(item => ({
          id: item.id,
          name: item.name,
          path: item.path,
          mime: item.mime,
          size: item.size,
          folder: item.folder,
          tags: item.tags.slice(),
          createdAt: item.createdAt,
          updatedAt: item.updatedAt
        })),
        mediaPayloadsExcluded: true,
        restoreNote: 'Cached image payloads are excluded. Re-enter or reselect media after restore.'
      };
    }

    function validateBackup(payload) {
      const list = payload && Array.isArray(payload.media) ? payload.media : (Array.isArray(payload) ? payload : null);
      if (!list) return { ok: false, error: 'Format backup media tidak valid.' };
      for (const entry of list) {
        if (!validateMediaRecord(entry)) return { ok: false, error: 'Entri media backup tidak valid.' };
      }
      return { ok: true, list };
    }

    function importBackup(payload, options) {
      ensureLoaded();
      const validation = validateBackup(payload);
      if (!validation.ok) return { ok: false, count: 0, error: validation.error };
      const normalized = validation.list.map(r => {
        const value = normalizeMedia(r, r);
        return { ...value, thumb: decodeMediaData(value.thumb), dataUrl: decodeMediaData(value.dataUrl) };
      });
      const previous = items;
      if (options && options.merge) {
        const byId = new Map(items.map(x => [x.id, x]));
        normalized.forEach(n => byId.set(n.id, n));
        items = Array.from(byId.values());
      } else items = normalized;
      if (!save()) { items = previous; return { ok: false, count: 0, error: persistenceError }; }
      return { ok: true, count: normalized.length };
    }

    return {
      STORAGE_KEY, BACKEND_KEY, load, save, getAll, getById, getByIds,
      addItem, updateItem, removeItem, bulkRemove, search, getFolders,
      getPreviewSrc, exportBackup, validateBackup, importBackup,
      getPersistenceError: () => persistenceError,
      snapshot: () => { ensureLoaded(); return JSON.parse(JSON.stringify(items)); },
      restoreSnapshot(snapshot) {
        ensureLoaded();
        if (!Array.isArray(snapshot)) return { ok: false, error: 'Invalid media snapshot.' };
        const previous = items;
        items = snapshot.map(item => normalizeMedia(item, item));
        if (!save()) { items = previous; return { ok: false, error: persistenceError }; }
        return { ok: true };
      },
      createStore
    };
  }

  const defaultInstance = createStore();
  defaultInstance.createStore = createStore;
  return defaultInstance;
}));
