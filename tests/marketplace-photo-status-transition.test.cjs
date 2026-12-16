'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const app = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');

test('photo terminal diagnostics run once on status transition', async () => {
  const transition = app.slice(app.indexOf('        const statusChanged = status !== lastStatus;'), app.indexOf('        if ([\'NEED_TYPING\'', app.indexOf('        const statusChanged = status !== lastStatus;')));
  const handlerStart = app.indexOf("          if (status === 'WAITING_UPLOAD' && statusChanged)");
  const handler = app.slice(handlerStart, app.indexOf("          if (status === 'PHOTO_PREVIEW')", handlerStart));
  assert.ok(transition && handler);
  const logs = [];
  const context = vm.createContext({ lastStatus: null, sameSince: 0, Date, logs,
    log: message => logs.push(message), wv: {}, safeExec: async () => ({ connected: true, files: 1, assigned: null, previews: 0, expected: 1 }) });
  const run = vm.runInContext(`(async status => { ${transition} ${handler} })`, context);
  await run('WAITING_UPLOAD');
  await run('WAITING_UPLOAD');
  await run('PHOTO_FAILED');
  await run('PHOTO_FAILED');
  assert.equal(logs.filter(line => line.includes('unggah berjalan')).length, 1);
  assert.equal(logs.filter(line => line.includes('preview=timeout')).length, 1);
  assert.match(logs.find(line => line.includes('preview=timeout')), /new=0 expected=1 input=1 files=1 assigned=\?/);
});
