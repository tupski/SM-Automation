const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { APP_INFO, normalizeFailure } = require('../shared/app-contract.cjs');
const { createAppServices } = require('../shared/app-services.cjs');
const { createProxyServices } = require('../shared/proxy-services.cjs');

const RENDERER_ROOT = path.resolve(__dirname, '..', 'renderer');
const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.cjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.ico': 'image/x-icon'
});

function parsePort(raw = process.env.PORT) {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) throw new Error('PORT must be an integer from 1 to 65535');
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be an integer from 1 to 65535');
  return port;
}

function securityHeaders(response) {
  response.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'");
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('X-Frame-Options', 'DENY');
}

function sendJson(response, status, payload) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(payload));
}

function decodeAssetPath(pathname) {
  if (/%(?:2f|5c)/i.test(pathname)) return null;
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch { return null; }
  if (decoded.includes('\\') || decoded.includes('\0')) return null;
  const relative = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const resolved = path.resolve(RENDERER_ROOT, relative);
  return resolved === RENDERER_ROOT || resolved.startsWith(`${RENDERER_ROOT}${path.sep}`) ? resolved : null;
}

function createServer({ port = parsePort(), name = APP_INFO.name, version = APP_INFO.version } = {}) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be an integer from 1 to 65535');
  const services = createAppServices({ name, version });
  const proxyServices = createProxyServices({ repository: null, secureStorageAvailable: false });
  const server = http.createServer((request, response) => {
    securityHeaders(response);
    const allowedHosts = new Set([`localhost:${port}`, `127.0.0.1:${port}`]);
    if (!allowedHosts.has(request.headers.host)) return sendJson(response, 400, normalizeFailure(new Error('Invalid Host header')));
    let url;
    try { url = new URL(request.url, `http://${request.headers.host}`); }
    catch { return sendJson(response, 400, normalizeFailure(new Error('Invalid request URL'))); }
    if (url.pathname.startsWith('/api/')) {
      const origin = request.headers.origin;
      if (origin === undefined) {
        if (request.headers['sec-fetch-site'] !== 'same-origin') return sendJson(response, 403, normalizeFailure(new Error('Origin not allowed')));
      } else {
        let parsedOrigin;
        try { parsedOrigin = new URL(origin); } catch { return sendJson(response, 403, normalizeFailure(new Error('Origin not allowed'))); }
        if (origin === 'null' || parsedOrigin.origin !== `http://${request.headers.host}` || parsedOrigin.pathname !== '/' || parsedOrigin.search || parsedOrigin.hash) {
          return sendJson(response, 403, normalizeFailure(new Error('Origin not allowed')));
        }
      }
      if (request.method !== 'GET') return sendJson(response, 405, normalizeFailure(new Error('Method not allowed')));
      const endpoints = {
        '/api/health': services.getHealth,
        '/api/app-info': services.getInfo,
        '/api/version': services.getVersion,
        '/api/proxies/capabilities': proxyServices.getCapabilities
      };
      if (!Object.hasOwn(endpoints, url.pathname) || url.search || url.hash) return sendJson(response, 404, normalizeFailure(new Error('Route not found')));
      return endpoints[url.pathname]().then((result) => sendJson(response, 200, result)).catch((error) => sendJson(response, 500, normalizeFailure(error)));
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return sendJson(response, 405, normalizeFailure(new Error('Method not allowed')));
    const assetPath = decodeAssetPath(url.pathname);
    if (!assetPath) return sendJson(response, 400, normalizeFailure(new Error('Invalid asset path')));
    const mime = MIME_TYPES[path.extname(assetPath).toLowerCase()];
    if (!mime) return sendJson(response, 404, normalizeFailure(new Error('Asset type not allowed')));
    fs.stat(assetPath, (statError, stat) => {
      if (statError || !stat.isFile()) return sendJson(response, 404, normalizeFailure(new Error('Asset not found')));
      response.writeHead(200, { 'Content-Type': mime, 'Content-Length': stat.size, 'Cache-Control': 'no-cache' });
      if (request.method === 'HEAD') response.end();
      else fs.createReadStream(assetPath).pipe(response);
    });
  });

  return {
    server,
    listen() {
      return new Promise((resolve, reject) => {
        const onError = (error) => {
          server.removeListener('listening', onListening);
          if (error.code === 'EADDRINUSE') reject(new Error(`Local server port ${port} is already in use (EADDRINUSE)`));
          else reject(error);
        };
        const onListening = () => {
          server.removeListener('error', onError);
          resolve(server.address());
        };
        server.once('error', onError);
        server.once('listening', onListening);
        server.listen(port, '127.0.0.1');
      });
    },
    close() { return new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); }
  };
}

module.exports = { createServer, parsePort, decodeAssetPath, RENDERER_ROOT };

if (require.main === module) {
  let port;
  try { port = parsePort(); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
  if (port) {
    const service = createServer({ port });
    service.listen().then((address) => console.log(`Local web app listening at http://127.0.0.1:${address.port}`)).catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
    const shutdown = () => service.close().then(() => process.exit(0), () => process.exit(1));
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  }
}
