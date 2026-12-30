'use strict';

// Synthetic ciphertext for preservation checks; never decrypted or used for enrollment.
const syntheticCiphertext = 'encrypted:synthetic-active-marker';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { matchesTrustedFileUrl } = require('../modules/trusted-file-url.cjs');

const flipDriveCase = url => url.replace(/^(file:\/\/\/)([A-Za-z])(?=:\/)/, (_, prefix, drive) =>
  prefix + (drive === drive.toUpperCase() ? drive.toLowerCase() : drive.toUpperCase()));

for (const document of ['index.html', 'modules/totp-enrollment.html']) {
  test(`trusted ${document} URL folds only Windows drive casing`, () => {
    const expected = `file:///D:/Workspace/${document}`;
    const actual = flipDriveCase(expected);
    assert.notEqual(actual, expected);
    assert.equal(matchesTrustedFileUrl(actual, expected, 'win32'), true);
    assert.equal(matchesTrustedFileUrl(expected, actual, 'win32'), true);
    assert.equal(matchesTrustedFileUrl(actual, expected, 'linux'), false);
    for (const url of [undefined, actual + '?x', actual + '#x', actual.replace('Workspace', 'workspace'),
      actual.replace('d:', 'e:'), actual.replace('d:', '%64:'), actual.replace('file:///', 'file://host/'),
      actual.replace('/Workspace/', '/Workspace/./'), actual.replace('file:', 'https:')]) {
      assert.equal(matchesTrustedFileUrl(url, expected, 'win32'), false, String(url));
    }
  });
}

function loadMain({ encryptionAvailable = true, clipboardReadFails = false } = {}) {
  const handlers = new Map();
  const listeners = new Map();
  const clipboardWrites = [];
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-totp-test-'));
  let child;
  const webContents = Object.assign(new EventEmitter(), { mainFrame: { url: require('node:url').pathToFileURL(path.resolve(__dirname, '..', 'index.html')).href } });
  const mainWindow = { webContents, isDestroyed: () => false };
  const electron = {
    app: { getPath: () => userData, whenReady: () => ({ then() {} }), on() {} },
    session: { fromPartition: partition => ({ cookies: { get: async () => partition.endsWith('_acc_test') ? [{ value: '123' }] : [] } }) },
    BrowserWindow: class extends EventEmitter {
      constructor(options) { super(); child = this; this.options = options; this.webContents = new EventEmitter(); this.webContents.setWindowOpenHandler = () => {}; }
      async loadFile(file) { this.webContents.mainFrame = { url: require('node:url').pathToFileURL(file).href }; }
      isDestroyed() { return !!this.closed; }
      destroy() { this.closed = true; this.emit('closed'); }
    }, clipboard: {
      writeText: text => clipboardWrites.push(text),
      readText: () => clipboardReadFails ? '' : clipboardWrites.at(-1) ?? '',
    },
    ipcMain: {
      handle: (channel, fn) => handlers.set(channel, fn),
      on: (channel, fn) => listeners.set(channel, fn)
    },
    safeStorage: {
      isEncryptionAvailable: () => encryptionAvailable,
      encryptString: value => Buffer.from(`encrypted:${value}`),
      decryptString: value => {
        const text = value.toString();
        if (!text.startsWith('encrypted:')) throw new Error('Invalid encrypted fixture');
        return text.slice('encrypted:'.length);
      }
    }
  };
  const target = require.resolve('../main');
  const cached = require.cache[target];
  delete require.cache[target];
  const originalLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    return request === 'electron' ? electron : originalLoad.call(this, request, parent, isMain);
  };
  try {
    const main = require('../main');
    main.setMainWindowForTests(mainWindow);
    main.registerTotpIpc();
    return {
      handlers, listeners, userData, clipboardWrites, get child() { return child; },
      event: () => ({ sender: webContents, senderFrame: webContents.mainFrame }),
      invalidEvent: () => ({ sender: {}, senderFrame: {} }),
      dispose() {
        if (child && !child.isDestroyed()) child.destroy();
        delete require.cache[target];
        if (cached) require.cache[target] = cached;
        fs.rmSync(userData, { recursive: true, force: true });
      }
    };
  } finally { Module._load = originalLoad; }
}

test('popup normalizes optional prefixes, preserves longer keys and rejects invalid characters', () => {
  const source = fs.readFileSync(require.resolve('../modules/totp-window.cjs'), 'utf8');
  const context = { require: () => ({}), window: { addEventListener() {} } };
  vm.runInNewContext(source, context);
  const expected = 'JBSW Y3DP EHPK 3PXP';
  for (const value of ['2FA: jbswy3dpehpk3pxp', '2FA jbsw y3dp ehpk 3pxp', 'jbswy3dpehpk3pxp']) {
    assert.equal(context.formatSecret(value), expected);
  }
  assert.equal(context.formatSecret('a'.repeat(128)), Array(32).fill('AAAA').join(' '));
  assert.equal(context.formatSecret('2fa' + expected), '2FAJ BSWY 3DPE HPK3 PXP');
  for (const invalid of [expected + '!', expected + '=', expected + '0', expected + 'ß', 'a'.repeat(129)]) {
    assert.equal(context.formatSecret(invalid), null);
  }
});

test('local popup only accepts its trusted main frame and rolls over on system time', async () => {
  const app = loadMain({ encryptionAvailable: false });
  const openLocal = app.handlers.get('sm-totp:open-local');
  const submit = app.handlers.get('sm-totp:submit-local');
  const display = app.handlers.get('sm-totp:display');
  const reset = app.handlers.get('sm-totp:reset-local');
  const originalNow = Date.now;
  try {
    assert.equal(await openLocal(app.invalidEvent()), false);
    assert.equal(await openLocal(app.event()), true);
    assert.equal(app.child.options.webPreferences.sandbox, true);
    const sender = app.child.webContents;
    const event = { sender, senderFrame: sender.mainFrame };
    const secret = 'GEZD GNBV GY3T QOJQ GEZD GNBV GY3T QOJQ';
    assert.deepEqual(await display(event), { manual: true });
    assert.equal(await submit(app.event(), secret), false);
    assert.equal(await submit({ ...event, senderFrame: { ...event.senderFrame } }, secret), false);
    const url = event.senderFrame.url;
    event.senderFrame.url += '#unexpected';
    assert.equal(await submit(event, secret), false);
    assert.equal(await display(event), null);
    event.senderFrame.url = flipDriveCase(url);
    assert.equal(await submit(event, secret + '!'), false);
    assert.equal(await submit(event, secret), true);
    Date.now = () => 59999;
    assert.deepEqual(await display(event), { code: '287082', seconds: 1 });
    Date.now = () => 60000;
    assert.deepEqual(await display(event, 'arbitrary text'), { code: '359152', seconds: 30 });
    assert.equal(await display(app.event(), true), null);
    assert.deepEqual(app.clipboardWrites, []);
    assert.deepEqual(await display(event, true), { code: '359152', seconds: 30 });
    assert.deepEqual(app.clipboardWrites, ['359152']);
    assert.equal(await submit(event, secret), false);
    assert.equal(await reset(app.event()), false);
    assert.equal(await reset(event), true);
    assert.deepEqual(await display(event, true), { manual: true });
    assert.deepEqual(app.clipboardWrites, ['359152']);
    assert.equal(await submit(event, 'JBSW Y3DP EHPK 3PXP'), true);
    assert.deepEqual(fs.readdirSync(app.userData), []);
    app.child.destroy();
    assert.equal(await display(event), null);
    await openLocal(app.event());
    const reopened = app.child.webContents;
    assert.deepEqual(await display({ sender: reopened, senderFrame: reopened.mainFrame }), { manual: true });
  } finally { Date.now = originalNow; app.dispose(); }
});

test('manual clipboard failure preserves the current display and reports failure', async () => {
  const app = loadMain({ clipboardReadFails: true });
  try {
    await app.handlers.get('sm-totp:open-local')(app.event());
    const sender = app.child.webContents;
    const event = { sender, senderFrame: sender.mainFrame };
    assert.equal(await app.handlers.get('sm-totp:submit-local')(event, 'JBSW Y3DP EHPK 3PXP'), true);
    const result = await app.handlers.get('sm-totp:display')(event, true);
    assert.equal(result.copyFailed, true);
    assert.ok(/^\d{6}$/.test(result.code));
  } finally { app.dispose(); }
});

const activePath = (userData, accountId) => path.join(userData, 'totp', `${accountId}.enc`);

const accountId = 'acc_test';
async function open(app, mode = 'generated') {
  const mainEvent = app.event();
  mainEvent.senderFrame.url = flipDriveCase(mainEvent.senderFrame.url);
  const enroll = app.handlers.get('sm-totp:enroll');
  for (const untrusted of [{ ...mainEvent, sender: {} }, { ...mainEvent, senderFrame: { ...mainEvent.senderFrame } },
    { ...mainEvent, senderFrame: null }]) {
    assert.equal((await enroll(untrusted, { accountId, mode })).ok, false);
    assert.equal(app.child, undefined);
  }
  mainEvent.senderFrame.url += '#untrusted';
  assert.equal((await enroll(mainEvent, { accountId, mode })).ok, false);
  assert.equal(app.child, undefined);
  mainEvent.senderFrame.url = mainEvent.senderFrame.url.slice(0, -'#untrusted'.length);
  const result = enroll(mainEvent, { accountId, mode });
  await new Promise(setImmediate);
  const sender = app.child.webContents;
  const event = { sender, senderFrame: sender.mainFrame };
  event.senderFrame.url = flipDriveCase(event.senderFrame.url);
  const read = app.handlers.get('sm-totp:enrollment-read');
  const act = app.handlers.get('sm-totp:enrollment-action');
  const { token, qr } = read(event);
  assert.equal(app.child.options.webPreferences.sandbox, true);
  return { result, event, read, act, qr, payload: { action: 'confirm', token, accountId } };
}
for (const mode of ['generated', 'manual']) test(mode + ' enrollment commits once, status only', async () => {
  const app = loadMain();
  try {
    const { result, event, read, act, qr, payload } = await open(app, mode);
    assert.equal(read(app.event()).ok, false);
    assert.equal(read({ ...event, senderFrame: { ...event.senderFrame } }).ok, false);
    const url = event.senderFrame.url;
    event.senderFrame.url = 'file:///wrong.html';
    assert.equal(read(event).ok, false);
    event.senderFrame.url = url;
    assert.equal((await act(event, { ...payload, accountId: 'acc_other' })).ok, false);
    assert.equal((await act(event, { ...payload, token: 'wrong' })).ok, false);
    if (mode === 'manual') {
      assert.equal(qr, undefined);
      assert.equal((await act(event, { ...payload, secret: '!' })).invalid, true);
      payload.secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    } else assert.ok(qr.startsWith('data:image/png;base64,'));
    assert.deepEqual(await act(event, payload), { ok: true });
    assert.deepEqual(await result, { ok: true });
    assert.equal((await act(event, payload)).ok, false);
    assert.match(fs.readFileSync(activePath(app.userData, accountId), 'utf8'), /^encrypted:[A-Z2-7]{32}$/);
  } finally { app.dispose(); }
});
for (const cause of ['cancel', 'close', 'navigate', 'expiry', 'delete']) test(cause + ' clears pending enrollment', async () => {
  const app = loadMain();
  const active = activePath(app.userData, accountId);
  fs.mkdirSync(path.dirname(active), { recursive: true });
  fs.writeFileSync(active, syntheticCiphertext);
  try {
    const { result, event, read, act, payload } = await open(app);
    if (cause === 'cancel') await act(event, { ...payload, action: 'cancel' });
    if (cause === 'close') app.child.destroy();
    if (cause === 'navigate') event.sender.emit('will-navigate', { preventDefault() {} });
    if (cause === 'expiry') {
      const now = Date.now;
      Date.now = () => now() + 300001;
      try { assert.equal(read(event).ok, false); } finally { Date.now = now; }
    }
    if (cause === 'delete') app.listeners.get('sm-totp:remove')(app.event(), { accountId });
    assert.equal((await result).ok, false);
    assert.equal((await act(event, payload)).ok, false);
    assert.deepEqual(fs.readdirSync(path.dirname(active)), cause === 'delete' ? [] : [accountId + '.enc']);
    if (cause !== 'delete') assert.equal(fs.readFileSync(active, 'utf8'), syntheticCiphertext);
  } finally { app.dispose(); }
});
test('secondary startup exits before readiness or profile access', () => {
  const calls = [];
  const source = fs.readFileSync(require.resolve('../main'), 'utf8');
  vm.runInNewContext(source, {
    process: { type: 'browser' }, module: {},
    require: name => name === 'electron' ? { app: {
      requestSingleInstanceLock() { calls.push('lock'); return false; },
      exit(code) { calls.push(code); },
      on() {},
      whenReady() { assert.fail('Secondary reached readiness setup'); },
      getPath() { assert.fail('Secondary accessed profile'); }
    } } : name.startsWith('./') ? {} : require(name)
  });
  assert.deepEqual(calls, ['lock', 0]);
});

test('failed pending unlink remains retryable through account TOTP deletion', async () => {
  const app = loadMain();
  const active = activePath(app.userData, accountId);
  const other = activePath(app.userData, 'acc_other');
  const unlink = fs.unlinkSync;
  try {
    const { result, event, act, payload } = await open(app);
    fs.writeFileSync(active, syntheticCiphertext);
    fs.writeFileSync(other, syntheticCiphertext);
    const pending = path.join(path.dirname(active), `${accountId}.${payload.token}.pending`);
    const remove = () => {
      const sender = app.event();
      app.listeners.get('sm-totp:remove')(sender, { accountId });
      return sender.returnValue;
    };
    fs.unlinkSync = file => {
      if (file === pending) throw Object.assign(new Error('Synthetic unlink failure'), { code: 'EPERM' });
      return unlink(file);
    };
    await act(event, { ...payload, action: 'cancel' });
    assert.equal((await result).ok, false);
    assert.deepEqual(remove(), { ok: true, cleanupPending: true });
    assert.equal(fs.existsSync(pending), true);
    assert.equal(fs.existsSync(active), false);
    fs.unlinkSync = unlink;
    assert.deepEqual(remove(), { ok: true, cleanupPending: false });
    assert.deepEqual(fs.readdirSync(path.dirname(active)), ['acc_other.enc']);
  } finally { fs.unlinkSync = unlink; app.dispose(); }
});

test('expiry timer closes window and clears pending enrollment without IPC', async () => {
  const app = loadMain();
  const schedule = global.setTimeout;
  const clear = global.clearTimeout;
  const timer = { unref() {} };
  let expire;
  let cleared = false;
  try {
    global.setTimeout = (callback, delay, ...args) => {
      if (delay !== 300000) return schedule(callback, delay, ...args);
      expire = callback;
      return timer;
    };
    global.clearTimeout = handle => {
      if (handle === timer) cleared = true;
      else clear(handle);
    };
    const { result, event, read } = await open(app);
    const window = app.child;
    expire();
    assert.equal(window.isDestroyed(), true);
    assert.equal(cleared, true);
    assert.equal((await result).ok, false);
    assert.deepEqual(fs.readdirSync(path.join(app.userData, 'totp')), []);
    assert.equal(read(event).ok, false);
  } finally { app.dispose(); global.setTimeout = schedule; global.clearTimeout = clear; }
});

test('account removal keeps card until TOTP cleanup succeeds', () => {
  const source = fs.readFileSync(require.resolve('../app'), 'utf8');
  const remove = source.match(/    function removeAccountBrowser\(accId\) \{[\s\S]*?\n    \}/)[0];
  const calls = [];
  let cleanupPending = true;
  const context = {
    accountList: [{ id: accountId }, { id: 'acc_other' }],
    window: { smTotp: { remove(id) { calls.push(id); return { ok: true, cleanupPending }; } } },
    alert() { calls.push('alert'); },
    document: { getElementById(id) { assert.equal(id, `card-${accountId}`); return { remove() { calls.push('card'); } }; } },
    saveAccounts() { calls.push('save'); }
  };
  vm.createContext(context);
  vm.runInContext(`${remove}\nremoveAccountBrowser('${accountId}');`, context);
  assert.equal(context.accountList.length, 2);
  assert.deepEqual(calls, [accountId, 'alert']);
  cleanupPending = false;
  vm.runInContext(`removeAccountBrowser('${accountId}');`, context);
  assert.equal(context.accountList.length, 1);
  assert.equal(context.accountList[0].id, 'acc_other');
  assert.deepEqual(calls, [accountId, 'alert', accountId, 'card', 'save']);
});

test('rejects untrusted primary, unknown account and unavailable encryption', async () => {
  const app = loadMain({ encryptionAvailable: false });
  try {
    const enroll = app.handlers.get('sm-totp:enroll');
    assert.equal((await enroll(app.invalidEvent(), { accountId, mode: 'manual' })).ok, false);
    assert.equal((await enroll(app.event(), { accountId: 'acc_unknown', mode: 'manual' })).ok, false);
    assert.equal((await enroll(app.event(), { accountId, mode: 'generated' })).ok, false);
    assert.equal(app.child, undefined);
  } finally { app.dispose(); }
});
