const { createHmac, randomBytes, randomUUID, timingSafeEqual } = require('node:crypto');
const { APP_INFO, normalizeResult, normalizeFailure } = require('./app-contract.cjs');

const SUPPORTED_PLATFORMS = new Set(['facebook', 'instagram', 'threads', 'tiktok']);
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function normalizeLabel(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 128) throw new TypeError('Account label must be 1 to 128 characters');
  return value.trim();
}

function normalizeAccountInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Account details are required');
  if (!SUPPORTED_PLATFORMS.has(input.platform)) throw new TypeError('Unsupported platform');
  return { id: typeof input.id === 'string' ? input.id : randomUUID(), platform: input.platform, label: normalizeLabel(input.label), status: 'inactive' };
}

function decodeBase32(secret) {
  if (typeof secret !== 'string') throw new TypeError('TOTP secret must be Base32 text');
  const normalized = secret.replace(/[\s=-]/g, '').toUpperCase();
  if (!normalized || !/^[A-Z2-7]+$/.test(normalized)) throw new TypeError('TOTP secret must use Base32 characters');
  let bits = '';
  for (const character of normalized) bits += BASE32_ALPHABET.indexOf(character).toString(2).padStart(5, '0');
  const bytes = [];
  for (let offset = 0; offset + 8 <= bits.length; offset += 8) bytes.push(Number.parseInt(bits.slice(offset, offset + 8), 2));
  if (bytes.length < 10) throw new TypeError('TOTP secret must decode to at least 10 bytes');
  return Buffer.from(bytes);
}

function generateTotp(secret, timeMs = Date.now()) {
  if (!Number.isFinite(timeMs) || timeMs < 0) throw new TypeError('TOTP time is invalid');
  const counter = Math.floor(timeMs / 30000);
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac('sha1', decodeBase32(secret)).update(message).digest();
  const offset = digest[digest.length - 1] & 15;
  const binary = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 1000000).padStart(6, '0');
}

function createTotpSecret() {
  const bytes = randomBytes(20);
  let bits = '';
  for (const byte of bytes) bits += byte.toString(2).padStart(8, '0');
  let encoded = '';
  for (let offset = 0; offset < bits.length; offset += 5) encoded += BASE32_ALPHABET[Number.parseInt(bits.slice(offset, offset + 5).padEnd(5, '0'), 2)];
  return encoded;
}

function codesMatch(expected, supplied) {
  if (typeof supplied !== 'string' || !/^\d{6}$/.test(supplied)) return false;
  return timingSafeEqual(Buffer.from(expected), Buffer.from(supplied));
}

function createAppServices(runtime = {}) {
  const { name = APP_INFO.name, version = APP_INFO.version, health = 'healthy' } = runtime;
  const repository = runtime.repository || null;
  const available = Boolean(repository && runtime.secureStorageAvailable === true);
  function requireAccounts() {
    if (!available) throw new Error(runtime.unavailableMessage || 'Account storage unavailable. Use desktop app with secure storage enabled.');
  }
  return Object.freeze({
    getInfo: async () => normalizeResult({ name, version }),
    getVersion: async () => normalizeResult({ version }),
    getHealth: async () => normalizeResult({ status: health }),
    getAccountCapabilities: async () => normalizeResult({ available, reason: available ? null : 'Account storage requires desktop SQLite and OS-backed encryption.' }),
    listAccounts: async () => {
      try { requireAccounts(); return normalizeResult(repository.listAccounts()); } catch (error) { return normalizeFailure(error); }
    },
    createAccount: async (input) => {
      try { requireAccounts(); return normalizeResult(repository.createAccount(normalizeAccountInput(input))); } catch (error) { return normalizeFailure(error); }
    },
    updateAccount: async (input) => {
      try {
        requireAccounts();
        const normalized = normalizeAccountInput(input);
        if (typeof input.id !== 'string' || !input.id.trim()) throw new TypeError('Account ID is required');
        return normalizeResult(repository.updateAccount({ ...normalized, id: input.id.trim() }));
      } catch (error) { return normalizeFailure(error); }
    },
    deleteAccount: async (input) => {
      try {
        requireAccounts();
        if (!input || typeof input.id !== 'string' || !input.id.trim()) throw new TypeError('Account ID is required');
        return normalizeResult({ deleted: repository.deleteAccount(input.id.trim()) });
      } catch (error) { return normalizeFailure(error); }
    },
    beginTotpSetup: async (input) => {
      try {
        requireAccounts();
        if (!input || typeof input.id !== 'string' || !repository.getAccount(input.id)) throw new TypeError('Account not found');
        const secret = createTotpSecret();
        repository.saveSecret({ ownerType: 'account', ownerId: input.id, purpose: 'totp-pending', value: secret });
        return normalizeResult({ secret, accountLabel: repository.getAccount(input.id).label });
      } catch (error) { return normalizeFailure(error); }
    },
    confirmTotpSetup: async (input) => {
      try {
        requireAccounts();
        if (!input || typeof input.id !== 'string') throw new TypeError('Account ID is required');
        const secret = repository.getSecret({ ownerType: 'account', ownerId: input.id, purpose: 'totp-pending' });
        if (!secret || !codesMatch(generateTotp(secret), input.code)) throw new Error('Verification code is invalid or expired');
        repository.saveSecret({ ownerType: 'account', ownerId: input.id, purpose: 'totp', value: secret });
        repository.deleteSecret({ ownerType: 'account', ownerId: input.id, purpose: 'totp-pending' });
        return normalizeResult({ configured: true });
      } catch (error) { return normalizeFailure(error); }
    },
    verifyTotp: async (input) => {
      try {
        requireAccounts();
        if (!input || typeof input.id !== 'string') throw new TypeError('Account ID is required');
        const secret = repository.getSecret({ ownerType: 'account', ownerId: input.id, purpose: 'totp' });
        if (!secret) throw new Error('TOTP is not configured for this account');
        return normalizeResult({ valid: codesMatch(generateTotp(secret), input.code) });
      } catch (error) { return normalizeFailure(error); }
    }
  });
}

function normalizeServiceFailure(error) { return normalizeFailure(error); }

module.exports = Object.freeze({ createAppServices, normalizeServiceFailure, generateTotp, createTotpSecret, decodeBase32 });
