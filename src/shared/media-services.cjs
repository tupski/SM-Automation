const { randomUUID } = require('node:crypto');

const MEDIA_TYPES = Object.freeze({
  '.png': { mimeType: 'image/png', mediaType: 'image' },
  '.jpg': { mimeType: 'image/jpeg', mediaType: 'image' },
  '.jpeg': { mimeType: 'image/jpeg', mediaType: 'image' },
  '.gif': { mimeType: 'image/gif', mediaType: 'image' },
  '.webp': { mimeType: 'image/webp', mediaType: 'image' },
  '.mp4': { mimeType: 'video/mp4', mediaType: 'video' },
  '.webm': { mimeType: 'video/webm', mediaType: 'video' },
  '.mov': { mimeType: 'video/quicktime', mediaType: 'video' }
});
const MAX_MEDIA_BYTES = 50 * 1024 * 1024;

function createMediaServices({ repository, storage, available = true } = {}) {
  function requireMedia() {
    if (!available || !repository || typeof repository.createMediaAsset !== 'function' || !storage) throw new Error('Media storage unavailable in this runtime.');
  }
  function normalizeMetadata(input = {}) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Media metadata is required');
    const category = typeof input.category === 'string' ? input.category.trim().slice(0, 128) : '';
    const folder = typeof input.folder === 'string' ? input.folder.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').slice(0, 256) : '';
    if (folder.split('/').some((part) => part === '.' || part === '..')) throw new TypeError('Folder path is invalid');
    return { category, folder };
  }
  return Object.freeze({
    getCapabilities: async () => ({ ok: true, data: { available: Boolean(available && repository && storage), maxFileBytes: MAX_MEDIA_BYTES, reason: available ? null : 'Media library requires desktop SQLite and trusted local storage.' } }),
    list: async (filters = {}) => {
      try {
        requireMedia();
        if (!filters || typeof filters !== 'object' || Array.isArray(filters)) throw new TypeError('Invalid media filters');
        return { ok: true, data: repository.listMediaAssets({ query: filters.query || '', category: filters.category || '', folder: filters.folder || '', mediaType: filters.mediaType || '', sort: filters.sort || 'newest' }) };
      } catch (error) { return { ok: false, error: { code: 'MEDIA_ERROR', message: error.message } }; }
    },
    importFiles: async (input) => {
      try {
        requireMedia();
        if (!input || !Array.isArray(input.files) || input.files.length < 1 || input.files.length > 100) throw new TypeError('Select 1 to 100 media files');
        const metadata = normalizeMetadata(input);
        if (input.files.reduce((total, file) => total + (file?.bytes?.byteLength || 0), 0) > MAX_MEDIA_BYTES) throw new TypeError('Media batch exceeds 50 MiB');
        const imported = [];
        for (const file of input.files) {
          const name = typeof file?.name === 'string' ? file.name : '';
          const extension = name.slice(name.lastIndexOf('.')).toLocaleLowerCase('en-US');
          const type = MEDIA_TYPES[extension];
          if (!type) throw new TypeError(`Unsupported media type: ${name || 'file'}`);
          if (!(file.bytes instanceof Uint8Array) || file.bytes.length < 1 || file.bytes.length > MAX_MEDIA_BYTES) throw new TypeError('Media file must be between 1 byte and 50 MB');
          const stored = storage.store({ id: randomUUID(), name, bytes: Buffer.from(file.bytes), ...type });
          try {
            imported.push(repository.createMediaAsset({ id: stored.id, originalName: name, storedName: stored.storedName, mimeType: type.mimeType, mediaType: type.mediaType, byteSize: file.bytes.length, checksumSha256: stored.checksumSha256, category: metadata.category, folder: metadata.folder }));
          } catch (error) { storage.remove(stored.storedName); throw error; }
        }
        return { ok: true, data: imported };
      } catch (error) { return { ok: false, error: { code: 'MEDIA_ERROR', message: error.message } }; }
    },
    update: async (input) => {
      try { requireMedia(); const { category, folder, name } = input || {}; return { ok: true, data: repository.updateMediaAsset({ id: input?.id, originalName: name, ...normalizeMetadata({ category, folder }) }) }; }
      catch (error) { return { ok: false, error: { code: 'MEDIA_ERROR', message: error.message } }; }
    },
    delete: async (input) => {
      try {
        requireMedia();
        const ids = Array.isArray(input?.ids) ? [...new Set(input.ids)] : [input?.id];
        if (!ids.length || ids.length > 500 || ids.some((id) => typeof id !== 'string' || !id.trim())) throw new TypeError('Select 1 to 500 media assets');
        const result = repository.deleteMediaAssets(ids);
        for (const storedName of result.deletedStoredNames) storage.remove(storedName);
        return { ok: true, data: { deleted: result.deletedStoredNames.length, inUse: result.inUse } };
      } catch (error) { return { ok: false, error: { code: 'MEDIA_ERROR', message: error.message } }; }
    },
    read: async (input) => {
      try {
        requireMedia();
        const asset = repository.getMediaAsset(input?.id);
        if (!asset) throw new Error('Media asset not found');
        const bytes = storage.read(asset.stored_name, asset.byte_size, asset.checksum_sha256);
        return { ok: true, data: { id: asset.id, mimeType: asset.mime_type, bytes: new Uint8Array(bytes) } };
      } catch (error) { return { ok: false, error: { code: 'MEDIA_ERROR', message: error.message } }; }
    }
  });
}

module.exports = Object.freeze({ createMediaServices, MEDIA_TYPES, MAX_MEDIA_BYTES });
