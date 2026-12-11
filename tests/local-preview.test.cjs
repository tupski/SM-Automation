const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');
const test = require('node:test');
const { startPreview, stopPreview } = require('../scripts/local-preview.cjs');
const { launch } = require('../scripts/start-electron.cjs');

let port;

function request(path, method = 'GET', host = `127.0.0.1:${port}`) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path, method, headers: { host }, agent: false }, (res) => {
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
  const server = startPreview({ port: 0 });
  t.after(() => stopPreview(server));
  await once(server, 'listening');
  port = server.address().port;
  assert.deepEqual(server.address(), { address: '127.0.0.1', family: 'IPv4', port });
  const html = await request('/');
  assert.equal(html.status, 200);
  assert.match(html.body, /Synthetic preview/);
  assert.equal(html.headers['content-security-policy'], "default-src 'none'; script-src 'self'; style-src 'self'; img-src blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
  assert.match(html.body, /<script src="\/preview\.js" defer>/);
  const js = await request('/preview.js');
  assert.equal(js.status, 200);
  assert.match(js.headers['content-type'], /^text\/javascript/);
  assert.equal(js.headers['x-content-type-options'], 'nosniff');
  assert.equal(js.headers['cache-control'], 'no-store');
  assert.equal((await request('/preview.js', 'HEAD')).body, '');
  assert.equal((await request('/preview.js', 'POST')).status, 405);
  assert.equal((await request('/preview.js?x=1')).status, 404);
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
  blocker.listen(0, '127.0.0.1');
  t.after(() => stopPreview(blocker));
  await once(blocker, 'listening');
  port = blocker.address().port;
  const warnings = [];
  const mock = t.mock.method(console, 'warn', (message) => warnings.push(message));
  try {
    assert.equal(await launch(process.execPath, ['-e', 'process.exitCode = 7'], { stdio: 'ignore', previewPort: port }), 7);
    assert.match(warnings.join('\n'), /EADDRINUSE.*Electron continues/);
    assert.equal((await request('/')).body, 'other listener');
  } finally {
    mock.mock.restore();
  }
});

function launchOnFreePort(t, code) {
  const listening = new Promise((resolve) => {
    t.mock.method(console, 'log', (message) => resolve(Number(new URL(message.split(' ').at(-1)).port)));
  });
  const child = launch(process.execPath, ['-e', code], { stdio: 'ignore', previewPort: 0 });
  return { child, listening };
}

test('launcher closes preview after child exits', { timeout: 5000 }, async (t) => {
  const { child, listening } = launchOnFreePort(t, 'setTimeout(() => {}, 750)');
  port = await listening;
  assert.equal((await request('/')).status, 200);
  assert.equal(await child, 0);
  await assert.rejects(request('/'), { code: 'ECONNREFUSED' });
});

test('launcher signal handler closes preview and stops owned child', { timeout: 5000 }, async (t) => {
  const { child, listening } = launchOnFreePort(t, 'setTimeout(() => {}, 10000)');
  port = await listening;
  assert.equal((await request('/')).status, 200);
  process.emit('SIGTERM');
  assert.equal(await child, 143);
  await assert.rejects(request('/'), { code: 'ECONNREFUSED' });
});
