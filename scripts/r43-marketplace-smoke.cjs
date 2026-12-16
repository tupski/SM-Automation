const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const serializeForScript = value => JSON.stringify(value)
  .replace(/</g, '\\u003c')
  .replace(/\u2028/g, '\\u2028')
  .replace(/\u2029/g, '\\u2029');
const ids = ['acc_r43fail', 'acc_r43ok'];
const origin = 'https://m.facebook.com';
const home = '/marketplace/';
const create = '/marketplace/selling/create/';
const partition = id => `persist:fb_session_static_${id}`;

if (!process.versions.electron) {
  const executable = require('electron');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'kr-r43-'));
  try {
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const result = spawnSync(executable, [__filename, ...process.argv.slice(2), profile], { env, encoding: 'utf8', timeout: 105000 });
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    const reportPath = path.join(profile, 'result.txt');
    const report = fs.existsSync(reportPath) ? fs.readFileSync(reportPath, 'utf8') : '';
    process.stdout.write(report);
    if (result.error) throw result.error;
    assert.equal(result.status, 0);
    assert.match(report, /^PASS /);
  } finally {
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
} else {
  runElectron();
}

function createPage(id) {
  const script = `
    const accountId = ${serializeForScript(id)};
    sessionStorage.setItem('fixtureOwner', accountId);
    window.fixtureReady = false;
    setTimeout(() => {
      document.querySelector('main').innerHTML = '<form>' +
        '<fieldset aria-label="Foto"><button id="add-photo" aria-controls="photo-file" type="button">Tambahkan foto</button><input id="photo-file" type="file" accept="image/png" hidden></fieldset>' +
        '<label>Judul <input id="title"></label><br><label>Harga <input id="price"></label><br>' +
        '<label>Kategori <select id="category"><option value="">Pilih</option><option value="rent">Rental</option></select></label><br>' +
        '<div>Lokasi</div><button id="place" type="button">Jakarta</button>' +
        '<div>Keterangan</div><textarea id="description" aria-label="Keterangan"></textarea><br>' +
        '<button id="publish" type="button">Publikasikan</button></form><div role="status"></div>';
      const form = document.querySelector('form');
      const place = document.getElementById('place');
      place.addEventListener('click', () => {
        form.hidden = true;
        const picker = document.createElement('section');
        picker.innerHTML = '<h2>Ubah Lokasi</h2><input placeholder="Cari lokasi"><div role="listbox"></div>';
        form.after(picker);
        const search = picker.querySelector('input');
        search.addEventListener('keydown', event => {
          if (event.key !== 'Enter') return;
          sessionStorage.setItem('fixtureQuery', search.value);
          if (search.value !== 'Bandung' || picker.querySelector('button')) return;
          const option = document.createElement('button');
          option.type = 'button';
          option.setAttribute('role', 'option');
          option.textContent = 'Bandung';
          picker.querySelector('[role=listbox]').append(option);
          option.addEventListener('click', () => {
            place.textContent = option.textContent;
            sessionStorage.setItem('fixtureSelected', option.textContent);
            picker.remove();
            form.hidden = false;
          });
        });
      });
      const input = document.querySelector('input[type=file]');
      document.getElementById('add-photo').addEventListener('click', () => input.click());
      input.addEventListener('change', () => {
        if (!input.files.length || document.images.length) return;
        const image = document.createElement('img');
        image.src = URL.createObjectURL(input.files[0]);
        input.after(image);
      });
      document.getElementById('publish').addEventListener('click', () => {
        const previous = JSON.parse(sessionStorage.getItem('fixtureSubmission') || 'null');
        sessionStorage.setItem('fixtureSubmission', JSON.stringify({
          count: (previous?.count || 0) + 1, owner: sessionStorage.getItem('fixtureOwner'),
          title: document.getElementById('title').value, price: document.getElementById('price').value,
          desc: document.getElementById('description').value, category: document.getElementById('category').value,
          location: place.textContent,
          photos: [...input.files].map(file => [file.name, file.type, file.size]),
          preview: document.images[0]?.naturalWidth
        }));
        if (accountId.endsWith('ok')) setTimeout(() => {
          document.querySelector('[role=status]').textContent = 'Tawaran berhasil dipublikasikan';
          sessionStorage.setItem('fixtureConfirmed', 'true');
        }, 900);
      });
      window.fixtureReady = true;
    }, 2800);
  `;
  return `<!doctype html><meta charset=utf-8><title>R43 synthetic create</title>
    <h1>Tawaran Baru</h1><main></main><script>${script.replace(/<\/script/gi, '<\\/script')}</script>`;
}

async function runElectron() {
  const { app, BrowserWindow, session, webContents } = require('electron');
  const profile = process.argv.at(-1);
  assert.equal(path.dirname(profile), os.tmpdir());
  assert.match(path.basename(profile), /^kr-r43-/);
  app.setPath('userData', profile);
  app.setPath('sessionData', profile);
  const fixtureServer = require('node:http').createServer((request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    if (request.method !== 'GET' || ![home, create + '?via=jual'].includes(url.pathname + url.search)) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(url.pathname === home ? `<a href="${create}?via=jual">Jual</a>` : createPage(request.headers['x-r43-account']));
  });
  await new Promise((resolve, reject) => fixtureServer.listen(0, '127.0.0.1', error => error ? reject(error) : resolve()));
  const fixtureBase = `http://127.0.0.1:${fixtureServer.address().port}`;
  const smokeUrl = require('node:url').pathToFileURL(path.join(root, 'index.html')).href;
  const originalLoadURL = BrowserWindow.prototype.loadURL;
  const originalLoadFile = BrowserWindow.prototype.loadFile;
  BrowserWindow.prototype.loadFile = function(file, options) {
    if (path.resolve(file) === path.join(root, 'index.html')) return originalLoadURL.call(this, smokeUrl, options);
    return originalLoadFile.call(this, file, options);
  };
  BrowserWindow.prototype.loadURL = function(url, options) {
    if (typeof url !== 'string' || !url.startsWith(origin)) return originalLoadURL.call(this, url, options);
    const accountId = url.includes('popout=facebook') ? ids[1] : ids[0];
    const parsed = new URL(url);
    return originalLoadURL.call(this, fixtureBase + parsed.pathname + parsed.search,
      { ...options, extraHeaders: `X-R43-Account: ${accountId}\r\n` });
  };
  app.commandLine.appendSwitch('disable-background-networking');
  app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND');
  const report = message => fs.writeFileSync(path.join(profile, 'result.txt'), message + '\n');
  const logs = [];
  const trace = message => {
    logs.push(message);
    try { fs.appendFileSync(path.join(profile, 'trace.txt'), message + '\n'); } catch (error) {}
  };
  const watchdog = setTimeout(() => finish(new Error('Electron smoke timed out')), 35000);
  function finish(error, evidence) {
    clearTimeout(watchdog);
    report(error ? `${error.stack}\n${logs.slice(-40).join('\n')}` : `PASS ${JSON.stringify(evidence)}`);
    app.exit(error ? 1 : 0);
  }

  app.whenReady().then(async () => {
    const sessions = new Map();
    trace('PHASE app-ready');
    const visits = new Map(ids.map(id => [id, []]));
    const allowed = new Map();
    const blockNetwork = ses => ses.webRequest.onBeforeRequest(
      { urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] },
      ({ url }, done) => done({ cancel: !allowed.get(ses)?.has(url) })
    );
    app.on('session-created', blockNetwork);
    blockNetwork(session.defaultSession);
    for (const id of ids) {
      const ses = session.fromPartition(partition(id));
      sessions.set(id, ses);
      allowed.set(ses, new Set([origin + home, origin + create + '?via=jual']));
      ses.protocol.handle('https', request => {
        const url = new URL(request.url);
        assert.ok(allowed.get(ses).has(url.href));
        visits.get(id).push(url.pathname + url.search);
        const html = url.pathname === home ? `<a href="${create}?via=jual">Jual</a>` : createPage(id);
        return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
      });
    }
    app.on('web-contents-created', (_event, contents) => {
      contents.on('console-message', (_event, _level, message) => { logs.push(message); trace(`CONSOLE ${message}`); });
      contents.on('did-fail-load', (_event, code, description, url) => trace(`LOAD-ERROR ${code} ${description} ${url}`));
      contents.on('did-finish-load', () => trace(`LOADED ${contents.getURL()}`));
    });
    app.setAppPath(root);
    require('../main');
    const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
    let main;
    for (let i = 0; i < 80; i++) {
      main = BrowserWindow.getAllWindows()[0];
      const ready = main && await main.webContents.executeJavaScript('typeof marketplaceQueueDispatch === "function"').catch(() => false);
      if (ready) break;
      await pause(100);
    }
    assert.ok(main, 'Production window never opened');
    trace('PHASE main-ready');
    main.webContents.setWindowOpenHandler(() => ({ action: 'allow' }));
    let windows = [];
    let fixtureResult = [];
    if (!process.argv.includes('--r44-only')) {
    const childCreated = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Child window creation timed out')), 8000);
      main.webContents.once('did-create-window', child => { clearTimeout(timeout); resolve(child); });
    });
    await main.webContents.executeJavaScript(`localStorage.setItem(fbAccKey('g2'), JSON.stringify([{ id: ${serializeForScript(ids[1])}, name: 'R43 popout' }])); openPopout('facebook:g2'); true`);
    const child = await childCreated;
    child.webContents.setWindowOpenHandler(() => ({ action: 'allow' }));
    for (let i = 0; i < 100; i++) {
      if (await child.webContents.executeJavaScript('typeof marketplaceQueueDispatch === "function"').catch(() => false)) break;
      await pause(100);
    }
    assert.equal(await child.webContents.executeJavaScript("marketplaceQueueOwner('g2') === window"), true);
    assert.equal(await child.webContents.executeJavaScript("marketplaceQueueOwner('g1') === window.opener"), true);
    windows = BrowserWindow.getAllWindows().map(window => window.id);
    assert.equal(windows.length, 2);
    fixtureResult = await main.webContents.executeJavaScript(`(() => {
      const groups = ['g1', 'g2'];
      const owners = groups.map(group => marketplaceQueueOwner(group));
      accountList = [{ id: ${serializeForScript(ids[0])}, name: 'A' }];
      fbPersistList();
      owners[1].accountList = [{ id: ${serializeForScript(ids[1])}, name: 'B' }];
      fbPersistList.call(owners[1]);
      return owners.map(owner => ({ owner: owner === window ? 'main' : 'child', hasView: !!owner.marketplaceQueueView }));
    })()`);
    trace(`FIXTURE ${JSON.stringify(fixtureResult)}`);
    }
    const uploaded = await Promise.all([main, main].map(async (owner, index) => {
      const name = `r44-${index}.png`;
      const file = path.join(profile, name);
      const bytes = Buffer.alloc(44, index + 1);
      fs.writeFileSync(file, bytes);
      const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=';
      const html = `<fieldset aria-label="Foto"><button aria-controls="photo">Tambahkan foto</button><input id="photo" type="file" accept="image/*"><div></div></fieldset><script>
        const input = document.querySelector('input');
        const image = () => Object.assign(document.createElement('img'), {src: ${JSON.stringify(png)}});
        input.addEventListener('change', () => {
          document.body.append(image());
          setTimeout(() => document.querySelector('fieldset div').append(image()), 900);
        });</script>`;
      return owner.webContents.executeJavaScript(`(async () => {
        const guest = document.createElement('webview');
        guest.style.cssText = 'position:fixed;inset:0;width:400px;height:240px;z-index:999999';
        const ready = new Promise((resolve, reject) => {
          const timeout = setTimeout(() => reject(new Error('R44 guest load timed out')), 5000);
          guest.addEventListener('did-finish-load', () => { clearTimeout(timeout); resolve(); }, { once: true });
        });
        guest.src = ${serializeForScript('data:text/html;charset=utf-8,' + encodeURIComponent(html))};
        document.body.append(guest);
        try {
          await ready;
          if (!await startMarketplacePhotoUpload(guest, ${serializeForScript([{ name, path: file }])})) throw new Error('R44 upload did not start');
          const probe = '(() => { const photoPreviewSnapshot = ' + photoPreviewSnapshot.toString() + '; return (' + marketplacePhotoStatus.toString() + ')(window.__marketplacePhoto, Date.now()); })()';
          for (let i = 0; i < 60; i++) {
            const status = await safeExec(guest, probe, 500);
            if (status === 'PHOTO_VERIFIED') {
              const got = await safeExec(guest, '(() => { const f = document.querySelector("input").files[0]; return JSON.stringify([f && f.name, f && f.size]); })()', 8000);
              if (!got) throw new Error('R44 files read failed');
              return JSON.parse(got);
            }
            await new Promise(resolve => setTimeout(resolve, 100));
          }
          throw new Error('R44 photo preview did not verify');
        } finally {
          guest.remove();
        }
      })()`);
    }));
    assert.deepEqual(uploaded, [['r44-0.png', 44], ['r44-1.png', 44]]);
    const portalFile = path.join(profile, 'portal.png');
    fs.writeFileSync(portalFile, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=', 'base64'));
    const portalHtml = `<main><div><div><div><div><div><div><section><button type="button">Tambahkan foto</button><div id="previews"></div></section></div></div></div></div></div></div></main><aside><input type="file" accept="image/*" multiple></aside><script>
      const input = document.querySelector('input');
      window.events = [];
      for (const type of ['input', 'change']) input.addEventListener(type, event => {
        window.events.push({ type, trusted: event.isTrusted, files: input.files.length });
        if (type === 'change' && input.files.length) {
          const image = document.createElement('img');
          image.src = URL.createObjectURL(input.files[0]);
          document.querySelector('#previews').append(image);
        }
      });
    </script>`;
    const portal = await main.webContents.executeJavaScript(`(async () => {
      const guest = document.createElement('webview');
      guest.style.cssText = 'position:fixed;inset:0;width:400px;height:240px;z-index:999999';
      const ready = new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Portal guest load timed out')), 5000);
        guest.addEventListener('did-finish-load', () => { clearTimeout(timeout); resolve(); }, { once: true });
      });
      guest.src = ${serializeForScript('data:text/html;charset=utf-8,' + encodeURIComponent(portalHtml))};
      document.body.append(guest);
      try {
        await ready;
        const lines = [];
        const started = await startMarketplacePhotoUpload(guest, ${serializeForScript([{ name: 'portal.png', path: portalFile }])}, line => lines.push(line));
        await new Promise(resolve => setTimeout(resolve, 500));
        const observed = await safeExec(guest, '({ events: window.events, previews: document.querySelectorAll("#previews img").length, phase: window.__marketplacePhoto?.phase, areaPreviews: window.__marketplacePhoto?.area.querySelectorAll("img").length })');
        const probe = '(() => { const photoPreviewSnapshot = ' + photoPreviewSnapshot.toString() + '; return (' + marketplacePhotoStatus.toString() + ')(window.__marketplacePhoto, Date.now()); })()';
        const firstStatus = await safeExec(guest, probe);
        await new Promise(resolve => setTimeout(resolve, 3100));
        const finalStatus = await safeExec(guest, probe);
        return { started, lines: lines.filter(line => line.startsWith('[photo-diag v1]')), observed, firstStatus, finalStatus };
      } finally { guest.remove(); }
    })()`);
    assert.equal(portal.started, true);
    assert.match(portal.lines[0], /route=cdp kind=addphoto direct=no-live-form-dialog portal=1 scope=0 input=1/);
    assert.match(portal.lines[1], /cdp delivery=sent/);
    assert.equal(portal.observed.phase, 'sent');
    assert.deepEqual(portal.observed.events.map(event => [event.type, event.trusted, event.files]), [['input', true, 1], ['change', true, 1]]);
    assert.equal(portal.observed.previews, 1);
    assert.equal(portal.observed.areaPreviews, 1);
    assert.equal(portal.firstStatus, 'WAITING_UPLOAD');
    assert.equal(portal.finalStatus, 'PHOTO_VERIFIED');
    finish(null, { windows, fixtureResult, uploaded, portal, visits: Object.fromEntries(visits) });
  }).catch(finish);
}
