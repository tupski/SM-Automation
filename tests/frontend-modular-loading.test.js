'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

function readGitFile(revision, file) {
  return childProcess.execFileSync('git', ['show', `${revision}:${file}`], {
    cwd: root,
    encoding: 'utf8'
  });
}

test('root frontend loads extracted local CSS and scripts synchronously in legacy dependency order', () => {
  const html = read('index.html');
  const css = read('style.css');
  const app = read('app.js');
  const moduleScripts = [
    'modules/listing-store.js',
    'modules/media-store.js',
    'modules/ui-workspace.js',
    'app.js'
  ];

  assert.equal((html.match(/<link rel="stylesheet" href="style\.css">/g) || []).length, 1);
  assert.doesNotMatch(html, /<style\b/i);
  assert.doesNotMatch(html, /<script(?:\s[^>]*)?>\s*[\s\S]*?function\s+appBoot\s*\(/i);
  let previous = -1;
  for (const script of moduleScripts) {
    const index = html.indexOf(`<script src="${script}"></script>`);
    assert.ok(index > previous, `${script} must load synchronously in legacy order`);
    previous = index;
  }
  assert.match(css, /\.browser-grid\s*\{/);
  assert.match(css, /#main-sidebar\.sb-collapsed/);
  assert.match(app, /function appBoot\(\)/);
  assert.match(app, /window\.smLoadRowsToMarketplace/);
});

test('original extraction exactly matches pre-extraction inline sources', () => {
  const extraction = '57e7198';
  const baseline = readGitFile(`${extraction}^`, 'index.html');
  const styleMatch = baseline.match(/<style>\s*([\s\S]*?)\s*<\/style>/i);
  const scriptMatch = baseline.match(/<script>\s*([\s\S]*?)\s*<\/script>\s*<\/body>/i);

  assert.ok(styleMatch, 'baseline inline style block must exist');
  assert.ok(scriptMatch, 'baseline inline application script must exist');
  assert.equal(readGitFile(extraction, 'style.css').trim(), styleMatch[1].trim());
  assert.equal(readGitFile(extraction, 'app.js').trim(), scriptMatch[1].trim());
});

test('extracted root files preserve HTML IDs, inline handlers, globals, and localStorage keys', () => {
  const html = read('index.html');
  const app = read('app.js');
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length, 'HTML IDs must remain unique');
  for (const id of ['main-sidebar', 'main-grid-area', 'grid-container', 'ws-nav', 'ws-nav-browser', 'ws-nav-listings', 'ws-nav-media', 'ws-nav-settings', 'listings-page', 'media-page', 'settings-page', 'listing-modal', 'media-picker-modal', 'new-acc-name', 'excel-file-input', 'post-category', 'post-title', 'post-price', 'post-location', 'post-desc', 'post-photos', 'publish-all-btn', 'stop-all-btn', 'report-page', 'inbox-page', 'group-desktop-page']) {
    assert.ok(ids.includes(id), `Missing preserved ID ${id}`);
  }
  for (const symbol of ['accountList', 'currentPlatform', 'PLATFORMS', 'appBoot', 'loadSavedAccounts', 'postToAllBrowsers', 'smLoadRowsToMarketplace', 'smLoadRowsToCarousell']) {
    assert.ok(app.includes(symbol), `Missing legacy symbol ${symbol}`);
  }
  for (const key of ['sm_popout_on', 'sm_fb_groups', 'sm_speed_mode', 'sm_typing_mode', 'sm_led', 'sm_zoom', 'sm_platform', 'sm_inbox', 'sm_report']) {
    assert.ok(app.includes(key), `Missing localStorage key ${key}`);
  }
  assert.match(html, /on(click|change|input|submit|keydown)="/);
});

test('frontend contains no duplicate IDs and all local assets use existing files', () => {
  const html = read('index.html');
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
  const localReferences = [
    ...html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="(?![a-z][a-z0-9+.-]*:|\/\/|#)([^"?#]+)(?:[?#][^"]*)?"/gi)
  ].map(match => match[1]);

  assert.deepEqual(duplicates, [], 'HTML IDs must not be duplicated');
  assert.ok(localReferences.includes('style.css'));
  assert.ok(localReferences.includes('app.js'));
  for (const reference of localReferences) {
    assert.ok(fs.existsSync(path.join(root, reference)), `Missing local asset: ${reference}`);
  }
});

test('frontend extraction leaves Electron and preload security/session configuration unchanged', () => {
  const main = read('main.js');
  const preload = read('preload.js');
  assert.match(main, /nodeIntegration:\s*true/);
  assert.match(main, /contextIsolation:\s*false/);
  assert.match(main, /webviewTag:\s*true/);
  assert.match(main, /preload:\s*path\.join\(__dirname, 'preload\.js'\)/);
  assert.match(preload, /sm-media-storage:load/);
  assert.match(preload, /sm-media-storage:save/);
});
