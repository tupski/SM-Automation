'use strict';

const crypto = require('node:crypto');

const ALPHANUMERIC = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
const EXPONENT = new Uint8Array(512);
const LOGARITHM = new Uint8Array(256);
let value = 1;
for (let i = 0; i < 255; i += 1) {
  EXPONENT[i] = value;
  LOGARITHM[value] = i;
  value <<= 1;
  if (value & 0x100) value ^= 0x11d;
}
for (let i = 255; i < EXPONENT.length; i += 1) EXPONENT[i] = EXPONENT[i - 255];

function multiply(a, b) { return a && b ? EXPONENT[LOGARITHM[a] + LOGARITHM[b]] : 0; }
function polynomialMultiply(a, b) {
  const result = new Uint8Array(a.length + b.length - 1);
  for (let i = 0; i < a.length; i += 1) for (let j = 0; j < b.length; j += 1) result[i + j] ^= multiply(a[i], b[j]);
  return result;
}
function generatorPolynomial(degree) {
  let result = Uint8Array.of(1);
  for (let i = 0; i < degree; i += 1) result = polynomialMultiply(result, Uint8Array.of(1, EXPONENT[i]));
  return result;
}
function appendBits(bits, number, count) { for (let i = count - 1; i >= 0; i -= 1) bits.push((number >>> i) & 1); }
function encodeAlphanumeric(text) {
  const bits = [0, 0, 1, 0];
  appendBits(bits, text.length, 9);
  for (let i = 0; i + 1 < text.length; i += 2) appendBits(bits, ALPHANUMERIC.indexOf(text[i]) * 45 + ALPHANUMERIC.indexOf(text[i + 1]), 11);
  if (text.length & 1) appendBits(bits, ALPHANUMERIC.indexOf(text[text.length - 1]), 6);
  return bits;
}
function dataCodewords(text) {
  const versions = [
    { capacity: 19, blocks: [19], ecc: 7 }, { capacity: 34, blocks: [34], ecc: 10 },
    { capacity: 55, blocks: [55], ecc: 15 }, { capacity: 80, blocks: [80], ecc: 20 },
    { capacity: 108, blocks: [108], ecc: 26 }, { capacity: 136, blocks: [68, 68], ecc: 18 },
    { capacity: 156, blocks: [78, 78], ecc: 20 }, { capacity: 194, blocks: [97, 97], ecc: 24 },
    { capacity: 232, blocks: [116, 116], ecc: 30 }, { capacity: 274, blocks: [68, 68, 69, 69], ecc: 18 }
  ];
  const bits = encodeAlphanumeric(text);
  const version = versions.findIndex(item => bits.length <= item.capacity * 8);
  if (version < 0) throw new Error('Provisioning URI is too long for local QR generation.');
  const selected = versions[version];
  appendBits(bits, 0, Math.min(4, selected.capacity * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((byte, bit) => (byte << 1) | bit, 0));
  let pad = 0xec;
  while (data.length < selected.capacity) { data.push(pad); pad = pad === 0xec ? 0x11 : 0xec; }
  const blocks = [];
  let offset = 0;
  for (const length of selected.blocks) {
    const chunk = Uint8Array.from(data.slice(offset, offset + length));
    offset += length;
    const ecc = new Uint8Array(selected.ecc);
    const generator = generatorPolynomial(selected.ecc);
    const work = new Uint8Array(chunk.length + selected.ecc);
    work.set(chunk);
    for (let i = 0; i < chunk.length; i += 1) {
      const factor = work[i];
      if (!factor) continue;
      for (let j = 0; j < generator.length; j += 1) work[i + j] ^= multiply(generator[j], factor);
    }
    ecc.set(work.slice(chunk.length));
    blocks.push({ data: chunk, ecc });
  }
  const output = [];
  const maxData = Math.max(...blocks.map(block => block.data.length));
  for (let i = 0; i < maxData; i += 1) for (const block of blocks) if (i < block.data.length) output.push(block.data[i]);
  for (let i = 0; i < selected.ecc; i += 1) for (const block of blocks) output.push(block.ecc[i]);
  return { codewords: output, version: version + 1 };
}
function createQrMatrix(text) {
  const { codewords, version } = dataCodewords(text);
  const size = version * 4 + 17;
  const matrix = Array.from({ length: size }, () => Array(size).fill(null));
  const set = (x, y, dark) => { if (x >= 0 && y >= 0 && x < size && y < size) matrix[y][x] = !!dark; };
  const finder = (cx, cy) => {
    for (let dy = -4; dy <= 4; dy += 1) for (let dx = -4; dx <= 4; dx += 1) {
      const distance = Math.max(Math.abs(dx), Math.abs(dy));
      set(cx + dx, cy + dy, distance !== 2 && distance !== 4);
    }
  };
  finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
  for (let i = 8; i < size - 8; i += 1) { set(i, 6, i % 2 === 0); set(6, i, i % 2 === 0); }
  const align = version === 1 ? [] : [6, size - 7];
  for (const x of align) for (const y of align) {
    if ((x === 6 && y === 6) || (x === 6 && y === size - 7) || (x === size - 7 && y === 6)) continue;
    for (let dy = -2; dy <= 2; dy += 1) for (let dx = -2; dx <= 2; dx += 1) set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  set(8, size - 8, true);
  let bitIndex = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right -= 1;
    for (let step = 0; step < size; step += 1) {
      const y = ((right + 1) & 2) === 0 ? size - 1 - step : step;
      for (let col = 0; col < 2; col += 1) {
        const x = right - col;
        if (matrix[y][x] !== null) continue;
        const bit = bitIndex < codewords.length * 8 ? (codewords[bitIndex >>> 3] >>> (7 - (bitIndex & 7))) & 1 : 0;
        bitIndex += 1;
        set(x, y, (bit ^ ((x + y) % 2 === 0 ? 1 : 0)) !== 0);
      }
    }
  }
  const formatData = 8; // Error correction level L, mask 0.
  let remainder = formatData << 10;
  for (let bit = 14; bit >= 10; bit -= 1) if ((remainder >>> bit) & 1) remainder ^= 0x537 << (bit - 10);
  const format = ((formatData << 10) | remainder) ^ 0x5412;
  const bit = i => (format >>> i) & 1;
  for (let i = 0; i <= 5; i += 1) set(8, i, bit(i));
  set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
  for (let i = 9; i < 15; i += 1) set(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i += 1) set(size - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i += 1) set(8, size - 15 + i, bit(i));
  return matrix;
}
function renderQrDataUrl(text) {
  const matrix = createQrMatrix(text);
  const scale = 5;
  const quiet = 4;
  const side = (matrix.length + quiet * 2) * scale;
  const pixels = Buffer.alloc(side * side * 4, 255);
  matrix.forEach((row, y) => row.forEach((dark, x) => {
    if (!dark) return;
    for (let py = (y + quiet) * scale; py < (y + quiet + 1) * scale; py += 1) {
      for (let px = (x + quiet) * scale; px < (x + quiet + 1) * scale; px += 1) pixels[(py * side + px) * 4 + 3] = 255, pixels[(py * side + px) * 4] = 0, pixels[(py * side + px) * 4 + 1] = 0, pixels[(py * side + px) * 4 + 2] = 0;
    }
  }));
  const png = makePng(side, pixels);
  return `data:image/png;base64,${png.toString('base64')}`;
}
function makePng(size, rgba) {
  const crcTable = makePng.crcTable || (makePng.crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
    let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0;
  }));
  const chunk = (name, data) => {
    const type = Buffer.from(name);
    const length = Buffer.alloc(4); length.writeUInt32BE(data.length);
    const body = Buffer.concat([type, data]);
    let crc = 0xffffffff;
    for (const byte of body) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    const check = Buffer.alloc(4); check.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
    return Buffer.concat([length, body, check]);
  };
  const header = Buffer.alloc(13); header.writeUInt32BE(size, 0); header.writeUInt32BE(size, 4); header[8] = 8; header[9] = 6;
  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y += 1) rgba.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  const zlib = require('node:zlib');
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

function decodeBase32(value) {
  const normalized = String(value || '').toUpperCase().replace(/[=\s-]/g, '');
  if (!/^[A-Z2-7]+$/.test(normalized) || normalized.length < 16 || normalized.length > 128) throw new Error('Invalid TOTP secret.');
  let accumulator = 0;
  let bitCount = 0;
  const bytes = [];
  for (const char of normalized) {
    accumulator = (accumulator << 5) | 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(char);
    bitCount += 5;
    if (bitCount >= 8) { bitCount -= 8; bytes.push((accumulator >> bitCount) & 0xff); }
  }
  return Buffer.from(bytes);
}
function generateSecret(bytes = 20) { return encodeBase32(crypto.randomBytes(bytes)); }
function encodeBase32(bytes) {
  let output = ''; let buffer = 0; let bits = 0;
  for (const byte of bytes) { buffer = (buffer << 8) | byte; bits += 8; while (bits >= 5) { bits -= 5; output += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[(buffer >>> bits) & 31]; } }
  if (bits) output += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[(buffer << (5 - bits)) & 31];
  return output;
}
function generateTotp(secret, timestamp = Date.now()) {
  const key = decodeBase32(secret);
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(Math.floor(timestamp / 30000)));
  const digest = crypto.createHmac('sha1', key).update(message).digest();
  const offset = digest[digest.length - 1] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1000000).padStart(6, '0');
}
function buildOtpAuthUri(secret, account, issuer = 'SM Automation') {
  decodeBase32(secret);
  const label = `${issuer}:${account}`;
  return `otpauth://totp/${encodeURIComponent(label)}?secret=${encodeURIComponent(String(secret).replace(/[=\s-]/g, '').toUpperCase())}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

module.exports = { decodeBase32, generateTotp, generateSecret, buildOtpAuthUri, renderQrDataUrl };
