const { randomUUID } = require('node:crypto');
const net = require('node:net');
const tls = require('node:tls');
const { normalizeResult, normalizeFailure } = require('./app-contract.cjs');

const PROTOCOLS = new Set(['http', 'https', 'socks5']);
const POLICIES = new Set(['dedicated', 'sticky']);
const DEFAULT_TIMEOUT_MS = 5000;
const MAX_TIMEOUT_MS = 30000;

function requireRecord(value, name) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError(`${name} is required`);
  return value;
}

function requireId(value, name) {
  if (typeof value !== 'string' || !value.trim() || value.length > 256) throw new TypeError(`${name} is required`);
  return value.trim();
}

function validateTimeout(timeoutMs) {
  if (!Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > MAX_TIMEOUT_MS) throw new TypeError('Timeout must be an integer from 100 to 30000 milliseconds');
  return timeoutMs;
}

function normalizeProxyInput(input, creating = false) {
  requireRecord(input, 'Proxy details');
  const protocol = input.protocol;
  if (!PROTOCOLS.has(protocol)) throw new TypeError('Unsupported proxy protocol');
  if (!Number.isInteger(input.port) || input.port < 1 || input.port > 65535) throw new TypeError('Proxy port must be an integer from 1 to 65535');
  const label = typeof input.label === 'string' && input.label.trim() && input.label.length <= 128 ? input.label.trim() : null;
  if (!label) throw new TypeError('Proxy label must be 1 to 128 characters');
  const host = typeof input.host === 'string' && input.host.trim() && input.host.length <= 253 ? input.host.trim() : null;
  if (!host || /[\s/@?#]/.test(host)) throw new TypeError('Proxy host is invalid');
  const normalized = { label, protocol, host, port: input.port };
  if (!creating) normalized.id = requireId(input.id, 'Proxy ID');
  else normalized.id = typeof input.id === 'string' && input.id.trim() ? input.id.trim() : randomUUID();
  return normalized;
}

function normalizeCredential(input) {
  if (input.username === undefined && input.password === undefined) return null;
  if (typeof input.username !== 'string' || !input.username.length || input.username.length > 256 || typeof input.password !== 'string' || !input.password.length || input.password.length > 1024) {
    throw new TypeError('Proxy credentials require username and password');
  }
  return { username: input.username, password: input.password };
}

function createProtocolHealthProbe({ timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  validateTimeout(timeoutMs);
  return async (proxy, credential = null, perCheckTimeout = timeoutMs) => {
    validateTimeout(perCheckTimeout);
    const relay = net.createServer((socket) => socket.end('proxy-health-ok'));
    await new Promise((resolve, reject) => {
      relay.once('error', reject);
      relay.listen({ host: '127.0.0.1', port: 0, exclusive: true }, resolve);
    });
    const targetPort = relay.address().port;
    let socket;
    let settled = false;
    let buffer = Buffer.alloc(0);
    return new Promise((resolve, reject) => {
      const finish = (error) => {
        if (settled) return;
        settled = true;
        socket?.destroy();
        relay.close();
        error ? reject(error) : resolve();
      };
      const fail = (code, message) => finish(Object.assign(new Error(message), { code }));
      const startHandshake = () => {
        if (proxy.protocol === 'socks5') {
          const methods = credential ? [0, 2] : [0];
          socket.write(Buffer.from([5, methods.length, ...methods]));
        } else {
          const authority = `127.0.0.1:${targetPort}`;
          const headers = [`CONNECT ${authority} HTTP/1.1`, `Host: ${authority}`];
          if (credential) headers.push(`Proxy-Authorization: Basic ${Buffer.from(`${credential.username}:${credential.password}`).toString('base64')}`);
          socket.write(`${headers.join('\r\n')}\r\n\r\n`);
        }
      };
      const onData = (chunk) => {
        buffer = Buffer.concat([buffer, chunk]);
        if (proxy.protocol !== 'socks5') {
          const boundary = buffer.indexOf('\r\n\r\n');
          if (boundary < 0) {
            if (buffer.length > 8192) fail('EPROTO', 'Proxy response too large');
            return;
          }
          const response = buffer.subarray(0, boundary).toString('latin1');
          const match = /^HTTP\/1\.[01] (\d{3})(?:\s|$)/i.exec(response);
          if (!match) return fail('EPROTO', 'Invalid HTTP proxy response');
          if (Number(match[1]) !== 200) return fail(Number(match[1]) === 407 ? 'EAUTH' : 'EPROXY', `HTTP CONNECT rejected with ${match[1]}`);
          return finish();
        }
        if (buffer.length < 2) return;
        if (buffer[0] === 5 && buffer.length === 2 && buffer[1] !== 0xff) {
          const method = buffer[1]; buffer = Buffer.alloc(0);
          if (method === 0) return socket.write(Buffer.from([5, 1, 0, 1, 127, 0, 0, 1, targetPort >> 8, targetPort & 255]));
          if (method === 2 && credential) {
            const username = Buffer.from(credential.username);
            const password = Buffer.from(credential.password);
            if (username.length > 255 || password.length > 255) return fail('EAUTH', 'SOCKS5 credential length is unsupported');
            return socket.write(Buffer.concat([Buffer.from([1, username.length]), username, Buffer.from([password.length]), password]));
          }
          return fail('EAUTH', 'SOCKS5 authentication method unavailable');
        }
        if (buffer[0] === 1 && buffer.length >= 2) {
          if (buffer[1] !== 0) return fail('EAUTH', 'SOCKS5 authentication rejected');
          buffer = Buffer.alloc(0);
          return socket.write(Buffer.from([5, 1, 0, 1, 127, 0, 0, 1, targetPort >> 8, targetPort & 255]));
        }
        if (buffer[0] === 5 && buffer.length >= 5) {
          const addressLength = buffer[3] === 1 ? 4 : buffer[3] === 4 ? 16 : buffer[3] === 3 && buffer.length >= 5 ? 1 + buffer[4] : 0;
          if (!addressLength) return;
          const fullLength = 4 + addressLength + 2;
          if (buffer.length < fullLength) return;
          if (buffer[1] !== 0) return fail(buffer[1] === 2 ? 'EAUTH' : 'EPROXY', `SOCKS5 connect failed with ${buffer[1]}`);
          return finish();
        }
        if (buffer.length >= 2 && buffer[0] !== 5 && buffer[0] !== 1) fail('EPROTO', 'Invalid SOCKS5 response');
      };
      socket = proxy.protocol === 'https'
        ? tls.connect({ host: proxy.host, port: proxy.port, servername: net.isIP(proxy.host) ? undefined : proxy.host, rejectUnauthorized: true }, startHandshake)
        : net.connect({ host: proxy.host, port: proxy.port }, startHandshake);
      socket.setTimeout(perCheckTimeout, () => fail('ETIMEDOUT', 'Proxy connection timed out'));
      socket.on('data', onData);
      socket.once('error', (error) => finish(error));
      socket.once('end', () => { if (!settled) fail('ECONNRESET', 'Proxy closed connection during test'); });
    }).finally(() => relay.close());
  };
}

function createProxyServices(runtime = {}) {
  const repository = runtime.repository || null;
  const available = Boolean(repository && runtime.secureStorageAvailable === true);
  const defaultTimeoutMs = validateTimeout(runtime.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const probe = runtime.probe || createProtocolHealthProbe({ timeoutMs: defaultTimeoutMs });

  function requireProxyStorage() {
    if (!available) throw new Error('Proxy storage unavailable; desktop SQLite and OS-backed encryption required');
  }

  return Object.freeze({
    getCapabilities: async () => normalizeResult({ available, reason: available ? null : 'Proxy operations require desktop SQLite and OS-backed encryption.' }),
    list: async () => {
      try { requireProxyStorage(); return normalizeResult(repository.listProxies()); } catch (error) { return normalizeFailure(error); }
    },
    create: async (input) => {
      try {
        requireProxyStorage();
        const proxy = normalizeProxyInput(input, true);
        const credential = normalizeCredential(input);
        const created = repository.createProxy(proxy);
        if (credential) repository.setProxyCredential(created.id, credential.username, credential.password);
        return normalizeResult(created);
      } catch (error) { return normalizeFailure(error); }
    },
    update: async (input) => {
      try {
        requireProxyStorage();
        const proxy = normalizeProxyInput(input);
        const credential = normalizeCredential(input);
        if (input.clearCredentials !== undefined && typeof input.clearCredentials !== 'boolean') throw new TypeError('clearCredentials must be boolean');
        const updated = repository.updateProxy(proxy);
        if (credential) repository.setProxyCredential(updated.id, credential.username, credential.password);
        else if (input.clearCredentials === true) repository.setProxyCredential(updated.id, null, null);
        return normalizeResult(updated);
      } catch (error) { return normalizeFailure(error); }
    },
    remove: async (input) => {
      try { requireProxyStorage(); requireRecord(input, 'Proxy details'); return normalizeResult({ deleted: repository.deleteProxy(requireId(input.id, 'Proxy ID')) }); }
      catch (error) { return normalizeFailure(error); }
    },
    assign: async (input) => {
      try {
        requireProxyStorage(); requireRecord(input, 'Assignment details');
        if (!POLICIES.has(input.policy)) throw new TypeError('Invalid proxy assignment policy');
        const proxyId = input.proxyId === null ? null : requireId(input.proxyId, 'Proxy ID');
        return normalizeResult(repository.assignProxy({ accountId: requireId(input.accountId, 'Account ID'), proxyId, policy: input.policy, status: 'active' }));
      } catch (error) { return normalizeFailure(error); }
    },
    unassign: async (input) => {
      try {
        requireProxyStorage(); requireRecord(input, 'Assignment details');
        const accountId = requireId(input.accountId, 'Account ID');
        return normalizeResult(repository.assignProxy({ accountId, proxyId: null, policy: POLICIES.has(input.policy) ? input.policy : 'dedicated', status: 'inactive' }));
      } catch (error) { return normalizeFailure(error); }
    },
    listAssignments: async () => {
      try { requireProxyStorage(); return normalizeResult(repository.listProxyAssignments()); } catch (error) { return normalizeFailure(error); }
    },
    history: async (input) => {
      try {
        requireProxyStorage(); requireRecord(input, 'History query');
        const limit = input.limit === undefined ? 50 : input.limit;
        if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw new TypeError('History limit must be from 1 to 200');
        return normalizeResult(repository.listProxyHistory(requireId(input.proxyId, 'Proxy ID'), limit));
      } catch (error) { return normalizeFailure(error); }
    },
    test: async (input) => {
      const started = Date.now();
      let proxyId = null;
      try {
        requireProxyStorage(); requireRecord(input, 'Proxy test details');
        proxyId = requireId(input.proxyId, 'Proxy ID');
        const timeoutMs = validateTimeout(input.timeoutMs ?? defaultTimeoutMs);
        const proxy = repository.getProxy(proxyId);
        if (!proxy) throw new Error('Proxy not found');
        const credential = repository.getProxyCredential(proxyId);
        let timer;
        let result;
        try {
          result = await Promise.race([
            Promise.resolve().then(() => probe(proxy, credential, timeoutMs)).then(() => ({ passed: true }), (error) => ({ passed: false, code: typeof error?.code === 'string' && /^[A-Z0-9_]{1,64}$/.test(error.code) ? error.code : 'CONNECTION_FAILED' })),
            new Promise((resolve) => { timer = setTimeout(() => resolve({ passed: false, code: 'ETIMEDOUT' }), timeoutMs); })
          ]);
        } finally { clearTimeout(timer); }
        if (!result.passed) {
          const errorCode = result.code || 'CONNECTION_FAILED';
          const latencyMs = Math.max(0, Date.now() - started);
          repository.updateProxyStatus({ proxyId, status: 'unhealthy' });
          repository.recordProxyCheck({ proxyId, status: 'unhealthy', latencyMs, errorCode });
          return normalizeResult({ proxyId, status: 'unhealthy', latencyMs, errorCode, checkedAt: new Date().toISOString(), testType: 'proxy-protocol-relay' });
        }
        const latencyMs = Math.max(0, Date.now() - started);
        repository.updateProxyStatus({ proxyId, status: 'healthy' });
        repository.recordProxyCheck({ proxyId, status: 'healthy', latencyMs });
        return normalizeResult({ proxyId, status: 'healthy', latencyMs, checkedAt: new Date().toISOString(), testType: 'proxy-protocol-relay' });
      } catch (error) { return normalizeFailure(error); }
    }
  });
}

module.exports = Object.freeze({ createProxyServices, createProtocolHealthProbe, DEFAULT_TIMEOUT_MS, MAX_TIMEOUT_MS });
