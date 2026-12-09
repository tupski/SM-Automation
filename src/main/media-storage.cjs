const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

function createMediaStorage(directory) {
  const root = path.resolve(directory);
  fs.mkdirSync(root, { recursive: true });
  function safeStoredPath(name) {
    if (typeof name !== 'string' || !/^[0-9a-f-]{36}\.media$/.test(name)) throw new TypeError('Invalid stored media name');
    const resolved = path.resolve(root, name);
    if (path.dirname(resolved) !== root) throw new TypeError('Invalid media path');
    return resolved;
  }
  return Object.freeze({
    store({ id, name, bytes, mimeType, mediaType }) {
      validateSignature(bytes, mimeType, mediaType);
      const storedName = `${id}.media`;
      const target = safeStoredPath(storedName);
      const temporary = `${target}.tmp`;
      try {
        fs.writeFileSync(temporary, bytes, { flag: 'wx', mode: 0o600 });
        fs.renameSync(temporary, target);
      } catch (error) { try { fs.rmSync(temporary, { force: true }); } catch {} throw error; }
      return { id, storedName, checksumSha256: createHash('sha256').update(bytes).digest('hex') };
    },
    read(storedName, expectedSize, expectedChecksum) {
      const target = safeStoredPath(storedName);
      const stat = fs.lstatSync(target, { throwIfNoEntry: false });
      if (!stat?.isFile() || stat.size !== expectedSize) throw new Error('Media file is missing or changed');
      const bytes = fs.readFileSync(target);
      if (bytes.length !== expectedSize || createHash('sha256').update(bytes).digest('hex') !== expectedChecksum) {
        throw new Error('Media file is missing or changed');
      }
      return bytes;
    },
    remove(storedName) { fs.rmSync(safeStoredPath(storedName), { force: true }); }
  });
}

function validateSignature(bytes, mimeType, mediaType) {
  const starts = (...values) => values.every((value, index) => bytes[index] === value);
  const valid = ({
    'image/png': () => starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
    'image/jpeg': () => starts(0xff, 0xd8, 0xff),
    'image/gif': () => bytes.length >= 6 && ['GIF87a', 'GIF89a'].includes(bytes.subarray(0, 6).toString('ascii')),
    'image/webp': () => bytes.length >= 12 && bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP',
    'video/mp4': () => bytes.length >= 12 && bytes.subarray(4, 8).toString('ascii') === 'ftyp',
    'video/quicktime': () => bytes.length >= 12 && bytes.subarray(4, 8).toString('ascii') === 'ftyp',
    'video/webm': () => starts(0x1a, 0x45, 0xdf, 0xa3)
  })[mimeType];
  if (!valid || !valid() || !mimeType.startsWith(`${mediaType}/`)) throw new TypeError('Media file signature does not match supported format');
}

module.exports = Object.freeze({ createMediaStorage, validateSignature });
