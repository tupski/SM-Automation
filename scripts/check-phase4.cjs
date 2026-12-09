const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createDataRepository } = require('../src/shared/data-repository.cjs');
const { createProxyServices, createProtocolHealthProbe, DEFAULT_TIMEOUT_MS } = require('../src/shared/proxy-services.cjs');

function createSafeStorage() {
  return {
    isEncryptionAvailable: () => true,
    encryptString: (value) => Buffer.from(`fixture-cipher:${Buffer.from(value).toString('base64')}`),
    decryptString: (value) => Buffer.from(value.toString().slice('fixture-cipher:'.length), 'base64').toString()
  };
}

function startHttpConnectProxy({ username, password } = {}) {
  const server = net.createServer((socket) => {
    let buffer = Buffer.alloc(0);
    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      const boundary = buffer.indexOf('\r\n\r\n');
      if (boundary < 0) return;
      const request = buffer.subarray(0, boundary).toString('latin1');
      if (username && !request.includes(`Proxy-Authorization: Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`)) {
        socket.end('HTTP/1.1 407 Proxy Authentication Required\r\nContent-Length: 0\r\n\r\n');
        return;
      }
      socket.end('HTTP/1.1 200 Connection Established\r\n\r\n');
    });
  });
  return listen(server);
}

function startSocks5Proxy({ username, password } = {}) {
  const server = net.createServer((socket) => {
    let stage = 'greeting';
    let buffer = Buffer.alloc(0);
    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      if (stage === 'greeting' && buffer.length >= 2 + buffer[1]) {
        const methods = [...buffer.subarray(2, 2 + buffer[1])];
        buffer = buffer.subarray(2 + methods.length);
        const method = username ? (methods.includes(2) ? 2 : 255) : (methods.includes(0) ? 0 : 255);
        socket.write(Buffer.from([5, method]));
        stage = method === 2 ? 'auth' : 'connect';
      }
      if (stage === 'auth' && buffer.length >= 2 + buffer[1]) {
        const userLength = buffer[1];
        if (buffer.length < 3 + userLength) return;
        const actualUser = buffer.subarray(2, 2 + userLength).toString();
        const passLength = buffer[2 + userLength];
        if (buffer.length < 3 + userLength + passLength) return;
        const actualPassword = buffer.subarray(3 + userLength, 3 + userLength + passLength).toString();
        buffer = buffer.subarray(3 + userLength + passLength);
        const passed = actualUser === username && actualPassword === password;
        socket.write(Buffer.from([1, passed ? 0 : 1]));
        stage = passed ? 'connect' : 'done';
        if (!passed) socket.end();
      }
      if (stage === 'connect' && buffer.length >= 10 && buffer[0] === 5) {
        buffer = Buffer.alloc(0);
        socket.end(Buffer.from([5, 0, 0, 1, 127, 0, 0, 1, 0, 80]));
        stage = 'done';
      }
    });
  });
  return listen(server);
}

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen({ host: '127.0.0.1', port: 0 }, () => resolve({ server, port: server.address().port }));
  });
}

async function main() {
  const directory = fs.mkdtempSync(path.join(__dirname, '.phase4-'));
  const databasePath = path.join(directory, 'app.sqlite');
  const localServers = [];
  let repository;
  try {
    let now = '2026-01-01T00:00:00.000Z';
    repository = createDataRepository({ DatabaseSync, databasePath, safeStorage: createSafeStorage(), clock: () => now });
    const services = createProxyServices({ repository, secureStorageAvailable: true, timeoutMs: DEFAULT_TIMEOUT_MS, probe: async () => {} });
    assert.equal(repository.schemaVersion, 5);
    const account = repository.createAccount({ platform: 'instagram', label: 'Fixture account' });
    const sentinel = 'proxy-password-sentinel-never-store-plaintext';
    const created = await services.create({ label: 'Loopback', protocol: 'http', host: '127.0.0.1', port: 8080, username: 'fixture-user', password: sentinel });
    assert.equal(created.ok, true);
    assert.equal(created.data.host, '127.0.0.1');
    assert.equal('username' in created.data, false);
    assert.equal('password' in created.data, false);
    assert.deepEqual(repository.getProxyCredential(created.data.id), { username: 'fixture-user', password: sentinel });
    repository.close();
    repository = null;
    assert.equal(fs.readFileSync(databasePath).includes(Buffer.from(sentinel)), false, 'plaintext proxy credential absent from SQLite file');
    repository = createDataRepository({ DatabaseSync, databasePath, safeStorage: createSafeStorage(), clock: () => now });
    const servicesAfterReopen = createProxyServices({ repository, secureStorageAvailable: true, timeoutMs: DEFAULT_TIMEOUT_MS, probe: async () => {} });
    assert.deepEqual(repository.getProxyCredential(created.data.id), { username: 'fixture-user', password: sentinel });
    assert.equal((await servicesAfterReopen.list()).data.length, 1);
    assert.equal((await servicesAfterReopen.create({ label: 'bad', protocol: 'socks4', host: '127.0.0.1', port: 80 })).ok, false);
    assert.equal((await servicesAfterReopen.create({ label: 'bad', protocol: 'http', host: '127.0.0.1', port: 0, username: 'x', password: 'plaintext' })).ok, false);

    const assignment = await servicesAfterReopen.assign({ accountId: account.id, proxyId: created.data.id, policy: 'sticky' });
    assert.equal(assignment.ok, true);
    assert.equal(assignment.data.policy, 'sticky');
    assert.equal(assignment.data.proxy_id, created.data.id);
    assert.equal((await servicesAfterReopen.listAssignments()).data.length, 1);
    assert.equal((await servicesAfterReopen.unassign({ accountId: account.id })).data.proxy_id, null);

    const protocolServices = createProxyServices({ repository, secureStorageAvailable: true });
    const httpProxy = await startHttpConnectProxy({ username: 'fixture-user', password: sentinel });
    localServers.push(httpProxy.server);
    const protocolProxy = await protocolServices.create({ label: 'HTTP fixture', protocol: 'http', host: '127.0.0.1', port: httpProxy.port, username: 'fixture-user', password: sentinel });
    assert.equal(protocolProxy.ok, true, JSON.stringify(protocolProxy));
    const checked = await protocolServices.test({ proxyId: protocolProxy.data.id, timeoutMs: 2000 });
    assert.equal(checked.data.status, 'healthy');
    assert.equal(checked.data.testType, 'proxy-protocol-relay');
    assert.equal(JSON.stringify(checked).includes(sentinel), false);

    const socksProxy = await startSocks5Proxy({ username: 'fixture-user', password: sentinel });
    localServers.push(socksProxy.server);
    const socksRecord = await protocolServices.create({ label: 'SOCKS fixture', protocol: 'socks5', host: '127.0.0.1', port: socksProxy.port, username: 'fixture-user', password: sentinel });
    assert.equal(socksRecord.ok, true, JSON.stringify(socksRecord));
    const socksCheck = await protocolServices.test({ proxyId: socksRecord.data.id, timeoutMs: 2000 });
    assert.equal(socksCheck.data.status, 'healthy');

    const passed = await servicesAfterReopen.test({ proxyId: created.data.id, timeoutMs: 400 });
    assert.equal(passed.data.status, 'healthy');
    assert.equal(passed.data.latencyMs >= 0, true);
    assert.equal(repository.listProxyHistory(created.data.id)[0].status, 'healthy');
    assert.equal((await servicesAfterReopen.test({ proxyId: created.data.id, timeoutMs: 99 })).ok, false);
    now = '2026-01-01T00:00:01.000Z';
    const failedServices = createProxyServices({ repository, secureStorageAvailable: true, probe: () => Promise.reject(Object.assign(new Error('connection refused'), { code: 'ECONNREFUSED' })) });
    const failed = await failedServices.test({ proxyId: created.data.id });
    assert.equal(failed.ok, true, JSON.stringify(failed));
    assert.equal(failed.data.status, 'unhealthy');
    assert.equal(failed.data.errorCode, 'ECONNREFUSED');
    assert.equal(JSON.stringify(failed).includes(sentinel), false);
    assert.equal(repository.listProxyHistory(created.data.id)[0].status, 'unhealthy');
    assert.equal(repository.listProxyHistory(created.data.id)[0].error_code, 'ECONNREFUSED');

    const updated = await servicesAfterReopen.update({ id: created.data.id, label: 'Renamed', protocol: 'https', host: 'proxy.example', port: 443, clearCredentials: true });
    assert.equal(updated.ok, true);
    assert.equal(repository.getProxyCredential(created.data.id), null);
    assert.equal((await servicesAfterReopen.update({ ...updated.data, clearCredentials: 'yes' })).ok, false);
    assert.equal((await servicesAfterReopen.remove({ id: created.data.id })).data.deleted, true);
    assert.equal(repository.listProxyHistory(created.data.id).length, 0);

    const unavailableVaultRepository = createDataRepository({ DatabaseSync, databasePath: ':memory:', safeStorage: { isEncryptionAvailable: () => false } });
    const unavailableServices = createProxyServices({ repository: unavailableVaultRepository, secureStorageAvailable: false });
    assert.equal((await unavailableServices.create({ label: 'No plaintext', protocol: 'http', host: '127.0.0.1', port: 81, username: 'user', password: sentinel })).ok, false);
    assert.equal(unavailableVaultRepository.listProxies().length, 0);
    unavailableVaultRepository.close();
  } finally {
    repository?.close();
    for (const server of localServers) await new Promise((resolve) => server.close(resolve));
    fs.rmSync(directory, { recursive: true, force: true });
  }

  const disabled = createProxyServices({ repository: null, secureStorageAvailable: false });
  assert.equal((await disabled.getCapabilities()).data.available, false);
  assert.equal((await disabled.create({ label: 'Web', protocol: 'http', host: '127.0.0.1', port: 80, username: 'u', password: 'p' })).ok, false);
  assert.match((await disabled.create({ label: 'Web', protocol: 'http', host: '127.0.0.1', port: 80, username: 'u', password: 'p' })).error.message, /unavailable/i);
  assert.throws(() => createProtocolHealthProbe({ timeoutMs: 0 }), /Timeout/);

  const preload = fs.readFileSync(path.join(__dirname, '..', 'src', 'preload', 'index.cjs'), 'utf8');
  const mainSource = fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'index.cjs'), 'utf8');
  const localServer = fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'local-server.cjs'), 'utf8');
  assert.match(preload, /proxies: Object\.freeze/);
  assert.match(preload, /test: \(input\) => ipcRenderer\.invoke\('proxies:test', input\)/);
  assert.match(mainSource, /Unauthorized IPC sender/);
  assert.match(mainSource, /proxies:test/);
  assert.match(localServer, /api\/proxies\/capabilities/);
  assert.doesNotMatch(localServer, /api\/proxies\/(?:create|update|delete|assign|test)/);
  assert.doesNotMatch(localServer, /proxy credential|password/i);
  console.log('Phase 4 proxy checks passed (Node.js node:sqlite, fixture encryption, loopback HTTP CONNECT and authenticated SOCKS5 protocol checks; Electron runtime remains unverified).');
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
