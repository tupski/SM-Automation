const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { createServer, parsePort } = require('../src/main/local-server.cjs');

async function request(port, pathname, options = {}) {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Origin')) headers.set('Origin', `http://127.0.0.1:${port}`);
  return fetch(`http://127.0.0.1:${port}${pathname}`, { redirect: 'manual', ...options, headers });
}

async function main() {
  assert.equal(parsePort('43127'), 43127);
  for (const invalid of ['', '0', '65536', '1.5', '-1', 'abc']) assert.throws(() => parsePort(invalid), /PORT must be an integer/);

  const port = await new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const selected = probe.address().port;
      probe.close((error) => error ? reject(error) : resolve(selected));
    });
  });
  const service = createServer({ port });
  await service.listen();
  try {
    const health = await request(port, '/api/health');
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { ok: true, data: { status: 'healthy' } });
    assert.equal(health.headers.get('access-control-allow-origin'), null);
    assert.match(health.headers.get('content-security-policy'), /default-src 'self'/);
    assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(health.headers.get('referrer-policy'), 'no-referrer');

    for (const route of ['/api/app-info', '/api/version']) assert.equal((await request(port, route)).status, 200);
    assert.equal((await request(port, '/api/health', { method: 'POST' })).status, 405);
    assert.equal((await request(port, '/api/nope')).status, 404);
    assert.equal((await request(port, '/api/health', { headers: { Origin: 'http://evil.test' } })).status, 403);
    assert.equal((await request(port, '/api/health', { headers: { Origin: 'null' } })).status, 403);
    assert.equal((await request(port, '/api/health', { headers: { Origin: `http://127.0.0.1:${port}/untrusted` } })).status, 403);
    const localhostResponse = await fetch(`http://localhost:${port}/api/health`, { headers: { Origin: `http://localhost:${port}` } });
    assert.equal(localhostResponse.status, 200);
    const originless = await new Promise((resolve, reject) => {
      const request = require('node:http').request({ hostname: '127.0.0.1', port, path: '/api/health' }, (response) => {
        response.resume();
        response.on('end', () => resolve(response.statusCode));
      });
      request.once('error', reject);
      request.end();
    });
    assert.equal(originless, 403);
    const sameOriginMetadata = await new Promise((resolve, reject) => {
      const request = require('node:http').request({ hostname: '127.0.0.1', port, path: '/api/health', headers: { 'Sec-Fetch-Site': 'same-origin' } }, (response) => {
        response.resume();
        response.on('end', () => resolve(response.statusCode));
      });
      request.once('error', reject);
      request.end();
    });
    assert.equal(sameOriginMetadata, 200);
    const hostileHost = await new Promise((resolve, reject) => {
      const request = require('node:http').request({ hostname: '127.0.0.1', port, path: '/api/health', headers: { Host: `evil.test:${port}` } }, (response) => {
        response.resume();
        response.on('end', () => resolve(response.statusCode));
      });
      request.once('error', reject);
      request.end();
    });
    assert.equal(hostileHost, 400);

    const asset = await request(port, '/');
    assert.equal(asset.status, 200);
    assert.match(asset.headers.get('content-type'), /text\/html/);
    assert.match(await asset.text(), /SM Automation/);
    for (const traversal of ['/%2e%2e/package.json', '/%2fetc/passwd', '/..%5cpackage.json', '/src/main/index.cjs']) {
      assert.ok([400, 404].includes((await request(port, traversal)).status), `traversal rejected: ${traversal}`);
    }
    assert.equal((await request(port, '/styles.css')).headers.get('content-type'), 'text/css; charset=utf-8');
  } finally {
    await service.close();
  }

  const packageJson = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  const mainSource = fs.readFileSync(path.join(__dirname, '..', 'src/main/index.cjs'), 'utf8');
  const preload = fs.readFileSync(path.join(__dirname, '..', 'src/preload/index.cjs'), 'utf8');
  const app = fs.readFileSync(path.join(__dirname, '..', 'src/renderer/app.js'), 'utf8');
  const html = fs.readFileSync(path.join(__dirname, '..', 'src/renderer/index.html'), 'utf8');
  const adapter = fs.readFileSync(path.join(__dirname, '..', 'src/renderer/runtime-adapters.js'), 'utf8');
  const sharedServices = fs.readFileSync(path.join(__dirname, '..', 'src/shared/app-services.cjs'), 'utf8');
  const serverSource = fs.readFileSync(path.join(__dirname, '..', 'src/main/local-server.cjs'), 'utf8');
  assert.equal(packageJson.scripts.web, 'node src/main/local-server.cjs');
  assert.equal(packageJson.scripts['check:foundation'], 'node scripts/check-foundation.cjs');
  assert.match(mainSource, /nodeIntegration:\s*false/);
  assert.match(mainSource, /contextIsolation:\s*true/);
  assert.match(mainSource, /sandbox:\s*true/);
  assert.match(mainSource, /Unauthorized IPC sender/);
  assert.equal((preload.match(/ipcRenderer\.invoke\(/g) || []).length, 76);
  assert.doesNotMatch(preload, /send\s*\(|removeAllListeners|invoke\([^'"`]/);
  assert.equal((html.match(/<script\b/gi) || []).length, 1);
  const frontendFiles = fs.readdirSync(path.join(__dirname, '..', 'src', 'renderer'));
  assert.equal(frontendFiles.filter((file) => /\.(?:js|mjs|cjs)$/.test(file)).sort().join(','), 'app.js,calendar.js,media-library.js,queue-manager.js,runtime-adapters.js,scheduler.js');
  assert.match(app, /import\s+\{\s*createRuntimeAdapter,\s*createAppClient\s*\}\s+from\s+['"]\.\/runtime-adapters\.js['"]/);
  assert.match(html, /type="module"/);
  assert.doesNotMatch(app + adapter, /require\s*\(|from\s*['"]node:|from\s*['"]electron['"]|__dirname|process\./);
  assert.match(adapter, /Electron preload app API unavailable/);
  assert.match(adapter, /runtime:\s*'desktop'/);
  assert.match(adapter, /runtime:\s*'web'/);
  assert.match(adapter, /app:\s*Object\.freeze/);
  assert.match(sharedServices, /getInfo:\s*async/);
  assert.match(mainSource, /createAppServices\(/);
  assert.match(serverSource, /createAppServices\(/);
  assert.match(serverSource, /server\.listen\(port, '127\.0\.0\.1'\)/);
  assert.match(serverSource, /sec-fetch-site/);
  assert.doesNotMatch(serverSource, /Access-Control-Allow-Origin|0\.0\.0\.0|hostname\.endsWith/);
  assert.match(html, /data-page="analytics"/);
  assert.match(html, /Coming soon/);
  console.log('Hybrid architecture and HTTP checks passed.');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
