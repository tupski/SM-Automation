const http = require('node:http');
const { readFileSync } = require('node:fs');
const path = require('node:path');

const host = '127.0.0.1';
function startPreview({ port = 3303, warn = console.warn, ready = console.log } = {}) {
  const routes = new Map([
    ['/', ['index.html', 'text/html; charset=utf-8']],
    ['/preview.css', ['preview.css', 'text/css; charset=utf-8']],
    ['/preview.js', ['preview.js', 'text/javascript; charset=utf-8']],
  ].map(([url, [file, type]]) => [url, [readFileSync(path.join(__dirname, '../preview', file)), type]]));
  let authority;
  const server = http.createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; img-src blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    if (req.headers.host !== authority) return res.writeHead(400).end();
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    const asset = routes.get(req.url);
    if (!asset) return res.writeHead(404).end();
    const [body, type] = asset;
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': body.length });
    res.end(req.method === 'HEAD' ? undefined : body);
  });
  server.on('error', (error) => warn(`Browser preview unavailable at http://${host}:${port}: ${error.code || error.message}. Electron continues.`));
  server.listen(port, host, () => {
    authority = `${host}:${server.address().port}`;
    ready(`Synthetic browser preview: http://${authority}`);
  });
  return server;
}

function stopPreview(server) {
  if (!server) return;
  server.close();
  server.closeAllConnections();
}

if (require.main === module) {
  startPreview({ warn: (message) => {
    console.error(message.replace(' Electron continues.', ''));
    process.exitCode = 1;
  } });
}

module.exports = { startPreview, stopPreview };
