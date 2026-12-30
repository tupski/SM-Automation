const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const test = require('node:test');
const { startPreview, stopPreview } = require('../scripts/local-preview.cjs');

const executable = process.env.R42_CHROMIUM;

test('Chromium edits, validates, previews local photos, cancels and resets', { skip: !executable, timeout: 20000 }, async (t) => {
  const server = startPreview({ port: 0 });
  t.after(() => stopPreview(server));
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const profile = await mkdtemp(path.join(tmpdir(), 'r42-chromium-'));
  const browser = spawn(executable, ['--headless', '--no-first-run', '--disable-background-networking',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  const closed = new Promise((resolve) => browser.once('exit', resolve));
  let launchError;
  browser.on('error', (error) => { launchError = error; });
  let socket;
  t.after(async () => {
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ id: 1000000, method: 'Browser.close' }));
      await Promise.race([once(socket, 'close'), delay(2000)]);
    }
    socket?.close();
    if (browser.pid) {
      await Promise.race([closed, delay(1500)]);
      if (browser.exitCode === null && browser.signalCode === null) browser.kill();
    }
    await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });

  let endpoint;
  for (let attempt = 0; attempt < 80 && !endpoint; attempt++) {
    if (launchError) throw launchError;
    const marker = await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '');
    const port = Number(marker.split('\n')[0]);
    if (port) {
      const pages = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json());
      endpoint = pages.find((page) => page.type === 'page')?.webSocketDebuggerUrl;
    }
    if (!endpoint) await delay(100);
  }
  assert.ok(endpoint, 'Chromium DevTools endpoint');
  socket = new WebSocket(endpoint);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  let sequence = 0;
  const requests = [];
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.method === 'Network.requestWillBeSent') requests.push(message.params.request);
  });
  function cdp(method, params = {}) {
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      function receive({ data }) {
        const message = JSON.parse(data);
        if (message.id !== id) return;
        socket.removeEventListener('message', receive);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
      }
      socket.addEventListener('message', receive);
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const response = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    assert.equal(response.exceptionDetails, undefined, response.result.description);
    return response.result.value;
  }
  async function viewLoaded() {
    for (let attempt = 0; attempt < 60; attempt++) {
      if (await evaluate("!!document.querySelector('#listings button')")) return;
      await delay(50);
    }
    assert.fail('Listing controls did not load');
  }
  await cdp('Network.enable');
  await cdp('Page.navigate', { url: origin });
  await viewLoaded();
  await evaluate("document.querySelector('#listings button').click()");
  assert.equal(await evaluate('document.activeElement.id'), 'title');
  assert.equal(await evaluate(`(() => {
    const form = document.querySelector('form');
    form.elements.title.value = '   ';
    form.requestSubmit();
    return !form.hidden && !form.elements.title.validity.valid;
  })()`), true);
  assert.equal(await evaluate(`(async () => {
    const form = document.querySelector('form');
    form.elements.title.value = '<b>Updated desk</b>';
    form.elements.description.value = 'New line\\nSecond line';
    form.elements.price.value = '990000';
    form.elements.location.value = 'Surabaya';
    form.elements.profile.selectedIndex = 1;
    form.elements.account.selectedIndex = 1;
    const file = new File([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a4ZsAAAAASUVORK5CYII='), c => c.charCodeAt(0))], 'sample.png', { type: 'image/png' });
    const transfer = new DataTransfer();
    transfer.items.add(file);
    form.elements.photos.files = transfer.files;
    form.elements.photos.dispatchEvent(new Event('change'));
    const photo = document.querySelector('#draft-photos img');
    await photo.decode();
    form.requestSubmit();
    return photo.naturalWidth;
  })()`), 1);
  const saved = await evaluate(`(() => {
    const card = document.querySelector('article');
    return { text: card.textContent, title: card.querySelector('h3').textContent,
      markup: !!card.querySelector('h3 b'), image: card.querySelector('img').src, focus: document.activeElement.textContent };
  })()`);
  assert.equal(saved.title, '<b>Updated desk</b>');
  assert.equal(saved.markup, false);
  assert.match(saved.text, /990\.000.*Surabaya.*New line\nSecond line.*independent agent.*Demo account B/s);
  assert.match(saved.image, /^blob:/);
  assert.equal(saved.focus, 'Edit listing');
  await evaluate(`(() => {
    document.querySelector('#listings button').click();
    document.querySelector('#title').value = 'Discard this';
    document.querySelector('#clear-photos').click();
    document.querySelector('#cancel').click();
  })()`);
  assert.equal(await evaluate("document.querySelector('article img').src"), saved.image);
  assert.equal(await evaluate("document.querySelector('article h3').textContent"), saved.title);
  assert.equal(await evaluate(`(() => {
    const run = document.querySelector('.simulate');
    run.click();
    run.click();
    return document.querySelector('#activity-entries').childElementCount;
  })()`), 1);
  const simulation = await evaluate(`new Promise((resolve) => {
    const log = document.querySelector('#activity-entries');
    const observer = new MutationObserver(() => {
      if (log.childElementCount !== 5) return;
      observer.disconnect();
      resolve(Array.from(log.children, (item) => item.lastElementChild.textContent));
    });
    observer.observe(log, { childList: true });
    setTimeout(() => resolve(null), 4000);
  })`);
  assert.match(simulation?.[0] ?? '', /Demo account B/);
  assert.match(simulation[1], /synthetic Marketplace/);
  assert.match(simulation[2], /Updated desk.*990\.000.*Surabaya.*independent agent/);
  assert.match(simulation[3], /1 local photo/);
  assert.equal(simulation[4], 'Review ready. Simulation complete.');
  assert.ok(requests.every(({ method, url }) => method === 'GET' && (url.startsWith(`${origin}/`) || url.startsWith(`blob:${origin}/`))));
  await cdp('Page.enable');
  const loaded = new Promise((resolve) => {
    function receive({ data }) {
      if (JSON.parse(data).method !== 'Page.loadEventFired') return;
      socket.removeEventListener('message', receive);
      resolve();
    }
    socket.addEventListener('message', receive);
  });
  await cdp('Page.reload');
  await loaded;
  await viewLoaded();
  assert.equal(await evaluate("document.querySelector('article h3').textContent"), 'Oak writing desk');
  assert.equal(await evaluate("document.querySelector('#activity-entries').childElementCount"), 0);
  assert.equal(await evaluate("document.querySelector('article img')"), null);
});
