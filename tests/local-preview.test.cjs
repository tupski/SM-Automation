const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');
const test = require('node:test');
const { startPreview, stopPreview } = require('../scripts/local-preview.cjs');
const { launch } = require('../scripts/start-electron.cjs');

function request(path, method = 'GET', host = '127.0.0.1:3303') {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port: 3303, path, method, headers: { host }, agent: false }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('exact loopback binding, allowlisted assets and closed routes', async (t) => {
  const server = startPreview();
  t.after(() => stopPreview(server));
  await once(server, 'listening');
  assert.deepEqual(server.address(), { address: '127.0.0.1', family: 'IPv4', port: 3303 });
  const html = await request('/');
  assert.equal(html.status, 200);
  assert.match(html.body, /Synthetic preview/);
  assert.match(html.headers['content-security-policy'], /default-src 'none'/);
  assert.match((await request('/preview.css')).headers['content-type'], /^text\/css/);
  assert.equal((await request('/', 'HEAD')).body, '');
  assert.equal((await request('/', 'POST')).status, 405);
  assert.equal((await request('/', 'GET', 'not-local.test:3303')).status, 400);
  for (const route of ['/index.html', '/package.json', '/preload.js', '/.git/config', '/%2e%2e/main.js', '/../main.js', '/?x=1', '/api/accounts', 'http://127.0.0.1:3303/']) {
    assert.equal((await request(route)).status, 404, route);
  }
});

test('launcher runs child despite port collision and leaves other listener intact', async (t) => {
  const blocker = http.createServer((req, res) => res.end('other listener'));
  blocker.listen(3303, '127.0.0.1');
  t.after(() => stopPreview(blocker));
  await once(blocker, 'listening');
  const warnings = [];
  const mock = t.mock.method(console, 'warn', (message) => warnings.push(message));
  try {
    assert.equal(await launch(process.execPath, ['-e', 'process.exitCode = 7'], { stdio: 'ignore' }), 7);
    assert.match(warnings.join('\n'), /EADDRINUSE.*Electron continues/);
    assert.equal((await request('/')).body, 'other listener');
  } finally {
    mock.mock.restore();
  }
});

test('launcher closes preview after child exits', async () => {
  const child = launch(process.execPath, ['-e', 'setTimeout(() => {}, 750)'], { stdio: 'ignore' });
  assert.equal((await request('/')).status, 200);
  assert.equal(await child, 0);
  await assert.rejects(request('/'), { code: 'ECONNREFUSED' });
});

test('launcher signal handler closes preview and stops owned child', async () => {
  const child = launch(process.execPath, ['-e', 'setTimeout(() => {}, 10000)'], { stdio: 'ignore' });
  assert.equal((await request('/')).status, 200);
  process.emit('SIGTERM');
  assert.equal(await child, 143);
  await assert.rejects(request('/'), { code: 'ECONNREFUSED' });
});
