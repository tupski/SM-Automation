'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { decodeBase32, generateTotp, generateSecret, buildOtpAuthUri, renderQrDataUrl } = require('../modules/totp');

const root = path.join(__dirname, '..');

test('RFC 6238 SHA1 six-digit vectors and Base32 validation', () => {
  assert.equal(decodeBase32('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ').toString(), '12345678901234567890');
  assert.deepEqual([59000, 1111111109000, 1111111111000, 1234567890000, 2000000000000, 20000000000000].map(time => generateTotp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', time)), ['287082', '081804', '050471', '005924', '279037', '353130']);
  assert.throws(() => decodeBase32('not-valid!'));
});

test('TOTP UI sends secret only to privileged bridge and never stores it in renderer state', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const source = fs.readFileSync(path.join(root, 'modules/ui-workspace.js'), 'utf8');
  const preload = fs.readFileSync(path.join(root, 'preload.js'), 'utf8');
  const main = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  assert.ok(!html.includes('id='+String.fromCharCode(34)+'totp-secret'));
  assert.ok(!html.includes('id='+String.fromCharCode(34)+'totp-qr'));
  assert.ok(!preload.includes('sm-totp:save'));
  assert.ok(preload.includes('sm-totp:enroll'));
  const enrollment = fs.readFileSync(path.join(root, 'modules/totp-enrollment.cjs'), 'utf8');
  assert.ok(enrollment.includes('event.isTrusted'));
  assert.ok(enrollment.includes('aria-invalid'));
  assert.match(main, /(?:safeStorage|encryption)\.decryptString/);
  assert.match(fs.readFileSync(path.join(root, 'modules/totp-enrollment-main.cjs'), 'utf8'), /safeStorage\.isEncryptionAvailable\(\)/);
  const smoke = fs.readFileSync(path.join(root, 'scripts/r39-smoke-local.cjs'), 'utf8');
  assert.match(smoke, /enrollment\.then\(result => \{ settled = result; \}/);
  assert.match(smoke, /Enrollment ended before dialog: \$\{settled\.error \|\| 'unexpected success'\}/);
  assert.match(main, /openTotpWindow\(secret\)/);
  assert.match(main, /sandbox: true, contextIsolation: true/);
  assert.match(main, /event\.sender !== totpWindow\.webContents/);
  assert.match(main, /clipboard\.writeText\(code\)/);
  assert.doesNotMatch(main, /event\.returnValue[^\n]*\bcode\b/);
  assert.doesNotMatch(source, /result\.code/);
});

test('manual listing upload persists selected images as media references and rolls back orphan media on listing failure', () => {
  const source = fs.readFileSync(path.join(root, 'modules/ui-workspace.js'), 'utf8');
  assert.match(source, /async function saveMarketplaceFormToListing/);
  assert.match(source, /const mediaIds = \[\]/);
  assert.match(source, /window\.SMMediaStore\.addItem\(\{ name: file\.name/);
  assert.match(source, /title, price, category, location, desc, mediaIds/);
  assert.match(source, /restoreSnapshot\(mediaBefore\)/);
  assert.match(source, /if \(!diskPath && !dataUrl\)/);
});

test('manual media upload restricts formats to persisted backend types', () => {
  const source = fs.readFileSync(path.join(root, 'modules/ui-workspace.js'), 'utf8');
  assert.match(source, /jpe\?g\|png\|webp/);
  assert.doesNotMatch(source, /const imgFiles = files\.filter\(f => \/\\\.\(jpe\?g\|png\|webp\|gif\|bmp\)/);
});

test('offline provisioning creates a random Base32 secret, otpauth URI and PNG QR data URL', () => {
  const first = generateSecret();
  const second = generateSecret();
  assert.match(first, /^[A-Z2-7]{32}$/);
  assert.notEqual(first, second);
  assert.equal(decodeBase32(first).length, 20);
  const uri = buildOtpAuthUri(first, 'Test account');
  assert.match(uri, /^otpauth:\/\/totp\//);
  const image = renderQrDataUrl(uri);
  assert.match(image, /^data:image\/png;base64,/);
  assert.ok(Buffer.from(image.split(',')[1], 'base64').length > 100);
});

test('collapsed sidebar restores accessible toggle state and fits controls in 64px rail', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
  const source = fs.readFileSync(path.join(root, 'modules/ui-workspace.js'), 'utf8');
  assert.match(html, /id="sb-collapse-btn"[^>]*aria-label="Lipat sidebar"[^>]*aria-expanded="true"/);
  assert.match(source, /setAttribute\('aria-expanded', String\(!sbCollapsed\)\)/);
  assert.match(source, /trigger\.setAttribute\('aria-expanded', String\(open\)\)/);
  assert.match(css, /#main-sidebar\.sb-collapsed #ws-nav button\s*\{[^}]*width:\s*100%;[^}]*min-width:\s*0;[^}]*min-height:\s*44px;/s);
});

test('TOTP actions bind account selection, request native code display, and remove secret', () => {
  const source = fs.readFileSync(path.join(root, 'modules/ui-workspace.js'), 'utf8');
  const preload = fs.readFileSync(path.join(root, 'preload.js'), 'utf8');
  assert.match(source, /function renderTotpAccounts\(\)/);
  assert.match(source, /function openTotpEnrollment\(/);
  assert.match(source, /function showTotpCode\(\)/);
  assert.match(source, /function removeTotpSecret\(\)/);
  assert.match(source, /window\.smTotp\.remove\(/);
  assert.match(preload, /sm-totp:enroll/);
});
