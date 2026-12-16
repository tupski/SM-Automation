const { app, BrowserWindow, session, safeStorage, clipboard } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { generateTotp } = require('../modules/totp');
const [profile, phase] = process.argv.slice(-2);
app.setAppPath(path.resolve(__dirname, '..'));
app.setPath('userData', profile);
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND');
const logs = [];
const report = message => fs.appendFileSync(path.join(profile, phase + '.log'), message + '\n');
app.on('web-contents-created', (_, contents) => {
  contents.on('console-message', (_event, _level, message) => logs.push(message));
});
app.whenReady().then(() => {
  const blockNetwork = ses => ses.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (_, done) => done({ cancel: true }));
  app.on('session-created', blockNetwork);
  blockNetwork(session.defaultSession);
  require('../main');
  run().then(() => { report('PASS'); app.quit(); }, error => { report(error.stack); app.exit(1); });
});
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(fn) {
  for (let i = 0; i < 100; i++) {
    const result = await fn();
    if (result) return result;
    await sleep(100);
  }
  throw new Error('Timed out waiting for Electron UI');
}
async function run() {
  const main = await until(() => BrowserWindow.getAllWindows()[0]);
  const js = source => main.webContents.executeJavaScript(source);
  await until(() => {
    const contents = main.webContents;
    if (!contents.mainFrame?.url.startsWith('file:')) return false;
    return js('!!window.SMWorkspace && !!window.smTotp').catch(() => false);
  });
  if (phase === 'totp-local') {
    await until(() => js("document.querySelector('#totp-local-menu')?.hidden === false"));
    await js("document.querySelector('#totp-local-menu').click()");
    const popup = await until(() => BrowserWindow.getAllWindows().find(win => win.webContents.getURL().endsWith('/totp-window.html')));
    const runPopup = source => popup.webContents.executeJavaScript(source);
    await until(() => popup.isVisible());
    await until(() => runPopup("document.querySelector('#manual').hidden === false"));
    assert.equal(popup.isModal(), false);
    assert.equal(popup.isAlwaysOnTop(), true);
    await js(`window.mainInputReceived = false;
      window.addEventListener('keydown', event => {
        if (event.isTrusted && event.key === 'F8') window.mainInputReceived = true;
      }, { once: true });`);
    main.focus();
    main.webContents.focus();
    await until(() => main.isFocused());
    main.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'F8' });
    main.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'F8' });
    await until(() => js('window.mainInputReceived'));
    assert.ok(popup.isVisible() && popup.isAlwaysOnTop());
    report('Manual BrowserWindow is non-modal and always on top. Main received trusted input while popup stayed visible.');
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    const read = () => runPopup("document.querySelector('#code').textContent");
    const now = Date.now;
    const formats = clipboard.availableFormats();
    assert.ok(formats.every(format => format === 'text/plain'), 'Clipboard has formats that cannot be safely restored: ' + formats.join(', '));
    const previousText = clipboard.readText();
    const expectedCopy = generateTotp(secret, 60000);
    assert.ok(previousText !== expectedCopy, 'Clipboard already matches the synthetic test value');
    assert.equal(await runPopup("document.querySelector('#secret').type"), 'text');
    try {
      Date.now = () => 59999;
      await runPopup(`document.querySelector('#secret').value = ${JSON.stringify('2FA: ' + secret.toLowerCase())}; document.querySelector('#generate').click();`);
      await until(async () => (await read()) === generateTotp(secret, 59999));
      assert.match(await runPopup("document.querySelector('#countdown').textContent"), / 1 detik$/);
      await runPopup("document.querySelector('#copy').click()");
      assert.ok(clipboard.readText() === previousText, 'Untrusted click changed clipboard');
      Date.now = () => 60000;
      const point = await runPopup(`(() => {
        const rect = document.querySelector('#copy').getBoundingClientRect();
        return { x: Math.round(rect.x + rect.width / 2), y: Math.round(rect.y + rect.height / 2) };
      })()`);
      popup.focus();
      popup.webContents.focus();
      popup.webContents.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, ...point });
      popup.webContents.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, ...point });
      await until(() => clipboard.readText() === expectedCopy);
      await until(() => runPopup("document.querySelector('#status').textContent === 'Kode disalin.'"));
      report('Native click reached Windows clipboard and displayed confirmation.');
      await until(async () => (await read()) === generateTotp(secret, 60000));
      assert.match(await runPopup("document.querySelector('#countdown').textContent"), / 30 detik$/);
      Date.now = () => 90000;
      await until(async () => (await read()) === generateTotp(secret, 90000));
      assert.ok(clipboard.readText() === expectedCopy, 'Automatic refresh changed clipboard');
      assert.deepEqual(await runPopup(`(() => {
        const field = document.querySelector('#secret');
        return [field.value, field.type, field.readOnly, document.querySelector('#reset').hidden,
          getComputedStyle(document.documentElement).backgroundColor];
      })()`), [secret.match(/.{4}/g).join(' '), 'text', true, false, 'rgb(15, 23, 42)']);
      await runPopup("document.querySelector('#reset').click()");
      await until(() => runPopup(`(() => {
        const field = document.querySelector('#secret');
        return field.value === '' && !field.readOnly && document.activeElement === field &&
          document.querySelector('#code').textContent === '------' &&
          document.querySelector('#countdown').textContent === '' && document.querySelector('#copy').disabled;
      })()`));
      await sleep(1100);
      assert.equal(await read(), '------');
      assert.ok(!fs.existsSync(path.join(profile, 'totp')));
      assert.ok(logs.every(line => !line.replace(/\s/g, '').toUpperCase().includes(secret)));
    } finally {
      Date.now = now;
      if (clipboard.readText() === expectedCopy) {
        if (formats.length) clipboard.writeText(previousText);
        else clipboard.clear();
        assert.ok(clipboard.readText() === previousText, 'Clipboard restoration failed');
      }
    }
    return;
  }
  const state = () => js(`({ listings: SMListingStore.getAll(), media: SMMediaStore.getAll().map(({id}) => id) })`);
  if (phase === 'picker') {
    await js(`SMWorkspace.setWorkspaceView('listings'); SMWorkspace.openListingModal();
      window.pickerChanges = 0;
      document.querySelector('#listing-modal input[type=file]').addEventListener('change', () => window.pickerChanges++);`);
    await main.webContents.executeJavaScript(`document.querySelector('#listing-modal input[type=file]').showPicker()`, true);
    report('Native picker requested. Waiting for desktop automation to select a synthetic file.');
    await until(() => js('window.pickerChanges'));
    await until(() => js(`document.querySelector('#lm-media-preview img')?.naturalWidth > 0`));
    assert.deepEqual(await state(), { listings: [], media: [] });
    await js('SMWorkspace.closeListingModal()');
    report('Native selection rendered a listing preview. Cancel left no persisted listing or media.');
    return;
  }
  if (phase === 'read') {
    const { listings, media } = await state();
    assert.equal(listings.length, 1);
    assert.equal(listings[0].title, 'R39 isolated fixture');
    assert.equal(listings[0].mediaIds.length, 2);
    assert.deepEqual([...listings[0].mediaIds].sort(), media.sort());
    assert.equal(await js(`SMWorkspace.openListingModal(${JSON.stringify(listings[0].id)}); document.querySelectorAll('#lm-media-preview img').length`), 2);
    report('Fresh process, same profile: one listing, two rendered photos, no orphan media.');
    return;
  }
  const upload = `async () => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 8;
    const input = document.querySelector('#listing-modal input[type=file]');
    const files = new DataTransfer();
    for (const color of ['red', 'blue']) {
      const context = canvas.getContext('2d'); context.fillStyle = color; context.fillRect(0, 0, 8, 8);
      const blob = await new Promise(resolve => canvas.toBlob(resolve));
      files.items.add(new File([blob], color + '.png', {type: 'image/png'}));
    }
    input.files = files.files;
    await SMWorkspace.handleEditorDirectPhotoUpload({target: input});
  }`;
  await js(`window.alerts = []; window.alert = message => alerts.push(message); SMWorkspace.setWorkspaceView('listings'); SMWorkspace.openListingModal();`);
  await js(`(${upload})()`);
  await js('SMWorkspace.closeListingModal()');
  assert.deepEqual(await state(), { listings: [], media: [] });
  const profileId = await js(`SMAgentProfiles.create({ name: 'R39 synthetic agent', whatsapp: '0000000' }).id`);
  await js(`SMWorkspace.openListingModal();
    document.getElementById('lm-agent-profile').value = ${JSON.stringify(profileId)};
    SMWorkspace.saveListingFromModal({preventDefault(){}});`);
  assert.ok(await js(`alerts.length && !document.getElementById('listing-modal').classList.contains('hidden')`));
  assert.deepEqual(await state(), { listings: [], media: [] });
  await js(`document.getElementById('lm-title').value = 'R39 isolated fixture'; document.getElementById('lm-price').value = '1000';`);
  await js(`(${upload})()`);
  await js('SMWorkspace.saveListingFromModal({preventDefault(){}})');
  const saved = await state();
  assert.equal(saved.listings.length, 1);
  assert.equal(saved.listings[0].agentProfileId, profileId);
  assert.equal(saved.media.length, 2);
  assert.deepEqual([...saved.listings[0].mediaIds].sort(), saved.media.sort());
  report('Listing saved two distinct PNGs. Cancel and invalid submit wrote zero listings or media.');
  await js(`if (!document.querySelector('#main-sidebar').classList.contains('sb-collapsed')) SMWorkspace.toggleSidebarCollapse()`);
  const geometry = [];
  const debuggerClient = main.webContents.debugger;
  debuggerClient.attach();
  for (const [width, height] of [[1000, 700], [1400, 900]]) {
    await debuggerClient.sendCommand('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await until(() => js(`innerWidth === ${width} && innerHeight === ${height}`));
    for (const view of ['browser', 'listings', 'media', 'settings']) {
      await js(`document.getElementById('ws-nav-${view}').click()`);
      await sleep(220);
      geometry.push(await js(`(() => {
        const rail = document.getElementById('main-sidebar');
        const r = rail.getBoundingClientRect();
        return { view: '${view}', viewport: [innerWidth, innerHeight], width: r.width,
          overflow: rail.scrollWidth - rail.clientWidth,
          hits: [...document.querySelectorAll('#ws-nav button')].map(button => {
            const b = button.getBoundingClientRect();
            return [Math.round(b.width), Math.round(b.height), b.left >= r.left && b.right <= r.right && b.bottom <= innerHeight];
          }) };
      })()`));
    }
  }
  await debuggerClient.sendCommand('Emulation.clearDeviceMetricsOverride');
  debuggerClient.detach();
  report('Sidebar geometry ' + JSON.stringify(geometry));
  assert.deepEqual([...new Set(geometry.map(entry => entry.viewport.join('x')))], ['1000x700', '1400x900']);
  for (const entry of geometry) {
    assert.equal(entry.width, 64);
    assert.equal(entry.overflow, 0);
    assert.equal(entry.hits.length, 4);
    assert.ok(entry.hits.every(([width, height, contained]) => width >= 44 && height >= 44 && contained));
  }
  // Synthetic Base32 fixture; never use for enrollment.
  const a = String.fromCharCode(65).repeat(32);
  // Synthetic Base32 fixture; never use for enrollment.
  const b = String.fromCharCode(73).repeat(32);
  for (const [id, secret] of [['acc_fixturea', a], ['acc_fixtureb', b]]) {
    const partition = session.fromPartition(`persist:fb_session_static_${id}`);
    const origin = 'https://www.facebook.com/';
    const cookieFilter = { url: origin, name: 'c_user' };
    assert.equal((await partition.cookies.get(cookieFilter)).length, 0, 'Fixture must start without a session cookie');
    assert.equal(
      (await js(`smTotp.enroll(${JSON.stringify(id)}, 'manual')`)).error,
      'TOTP tidak tersimpan. Periksa sesi Facebook dan enkripsi OS, lalu coba lagi.',
      'Trusted enrollment must reach the session eligibility check'
    );
    await partition.cookies.set({ ...cookieFilter, value: String(1), secure: true, httpOnly: true });
    assert.ok((await partition.cookies.get(cookieFilter)).some(cookie => /^\d+$/.test(cookie.value)), 'Synthetic session cookie must be visible to the enrollment filter');
    const enrollment = js(`smTotp.enroll(${JSON.stringify(id)}, 'manual')`);
    let settled;
    enrollment.then(result => { settled = result; }, () => { settled = { error: 'Renderer IPC rejected' }; });
    const dialog = await until(() => {
      if (settled) throw new Error(`Enrollment ended before dialog: ${settled.error || 'unexpected success'}`);
      return BrowserWindow.getAllWindows().find(win => win !== main && win.webContents.getURL().endsWith('/totp-enrollment.html'));
    });
    const runDialog = source => dialog.webContents.executeJavaScript(source);
    await until(() => runDialog(`document.getElementById('confirm')?.disabled === false`).catch(() => false));
    assert.equal(fs.existsSync(path.join(profile, 'totp', id + '.enc')), false);
    await runDialog(`document.getElementById('secret').value = ${JSON.stringify(secret)}; document.getElementById('confirm').click();`).catch(error => {
      if (!dialog.isDestroyed()) throw error;
    });
    assert.deepEqual(await enrollment, { ok: true });
    const bytes = fs.readFileSync(path.join(profile, 'totp', id + '.enc'));
    assert.ok(!bytes.includes(Buffer.from(secret)));
    assert.equal(safeStorage.decryptString(bytes), secret);
  }
  assert.equal((await js(`smTotp.code('acc_missing')`)).ok, false);
  const codes = new Set();
  for (const [id, secret] of [['acc_fixturea', a], ['acc_fixtureb', b]]) {
    assert.deepEqual(await js(`smTotp.code('${id}')`), { ok: true });
    const popup = await until(() => BrowserWindow.getAllWindows().find(win => win !== main));
    const popupJs = script => popup.webContents.executeJavaScript(script);
    const read = () => popupJs(`document.getElementById('code')?.textContent`);
    const first = await until(async () => { const code = await read(); return /^\d{6}$/.test(code) && code; });
    codes.add(first);
    assert.ok([Date.now(), Date.now() - 500].some(now => generateTotp(secret, now) === first));
    assert.equal(await js(`require('electron').ipcRenderer.invoke('sm-totp:display', false)`), null);
    if (id === 'acc_fixturea') {
      if (clipboard.availableFormats().length) {
        const original = clipboard.writeText;
        let copied;
        try {
          clipboard.writeText = value => { copied = value; };
          await popupJs(`document.getElementById('copy').click()`);
          assert.ok(await until(() => copied));
          assert.ok([Date.now(), Date.now() - 500].some(now => generateTotp(secret, now) === copied));
          report('Copy button called clipboard.writeText with current code. OS write stubbed to preserve existing clipboard.');
        } finally { clipboard.writeText = original; }
      }
      else {
        try {
          await popupJs(`document.getElementById('copy').click()`);
          const copied = await until(() => clipboard.readText());
          assert.ok([Date.now(), Date.now() - 500].some(now => generateTotp(secret, now) === copied));
          report('Copy wrote current code to Windows clipboard.');
        } finally { clipboard.clear(); }
      }
      const initial = await popupJs(`document.getElementById('countdown').textContent`);
      await sleep(1200);
      assert.notEqual(await popupJs(`document.getElementById('countdown').textContent`), initial);
      const end = Date.now() + 32000;
      while (await read() === first && Date.now() < end) await sleep(250);
      assert.notEqual(await read(), first);
      report('Live countdown advanced and code changed on actual interval rollover.');
    }
    await popupJs(`document.getElementById('close').click()`);
    await until(() => popup.isDestroyed());
  }
  const backup = await js(`(async () => {
    const create = URL.createObjectURL;
    const click = HTMLAnchorElement.prototype.click;
    let blob;
    try {
      URL.createObjectURL = value => { blob = value; return 'blob:fixture'; };
      HTMLAnchorElement.prototype.click = () => {};
      SMWorkspace.exportAllBackup();
      return await blob.text();
    } finally { URL.createObjectURL = create; HTMLAnchorElement.prototype.click = click; }
  })()`);
  assert.deepEqual(Object.keys(JSON.parse(backup)), ['version', 'exportedAt', 'listings', 'media', 'settings']);
  for (const needle of [a, b, 'acc_fixturea', 'acc_fixtureb']) {
    assert.ok(!backup.includes(needle));
    assert.ok(logs.every(line => !line.includes(needle)));
  }
  report('Windows safeStorage ciphertext/decryption verified for two account files. Missing account rejected. Main renderer denied display IPC. Backup and captured renderer logs exclude fixture secrets and account IDs.');
  assert.equal(codes.size, 2);
}
