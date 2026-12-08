const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const main = fs.readFileSync(path.join(root, 'src/main/index.cjs'), 'utf8');
const preload = fs.readFileSync(path.join(root, 'src/preload/index.cjs'), 'utf8');
const html = fs.readFileSync(path.join(root, 'src/renderer/index.html'), 'utf8');
const renderer = fs.readFileSync(path.join(root, 'src/renderer/app.js'), 'utf8');

assert.equal(packageJson.main, 'src/main/index.cjs');
assert.match(main, /nodeIntegration:\s*false/);
assert.match(main, /contextIsolation:\s*true/);
assert.match(main, /sandbox:\s*true/);
assert.match(main, /webviewTag:\s*false/);
assert.match(main, /setWindowOpenHandler\(\(\) => \(\{ action: 'deny' \}\)\)/);
assert.match(main, /setPermissionRequestHandler\([\s\S]*callback\(false\)/);
assert.match(main, /setPermissionCheckHandler\(\(\) => false\)/);
assert.match(main, /Unauthorized IPC sender/);
assert.doesNotMatch(preload, /send\s*\(|on\s*\(|removeAllListeners|invoke\([^'"`]/);
assert.equal((preload.match(/ipcRenderer\.invoke\(/g) || []).length, 11);
assert.match(html, /default-src 'self'/);
assert.match(html, /frame-src 'none'/);
assert.match(html, /Coming soon/);
assert.doesNotMatch(renderer, /require\s*\(|process\.|__dirname/);

console.log('Foundation static checks passed.');
