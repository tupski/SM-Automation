const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
function slice(startText, endText) {
  const start = source.indexOf(startText);
  const end = source.indexOf(endText, start);
  assert.ok(start >= 0 && end > start, `cannot locate ${startText}`);
  return source.slice(start, end);
}
const resolverSource = slice('    function marketplaceControl(', '    function buildCenterScript(');
const controls = vm.runInNewContext(`${resolverSource}\nmarketplaceControl`, { document: {}, getComputedStyle: () => ({ visibility: 'visible' }) });

function makeInput({ label = '', placeholder = '', width = 180, disabled = false } = {}) {
  const attrs = { 'aria-label': label, placeholder };
  return {
    tagName: 'INPUT', placeholder, disabled,
    matches: selector => selector === ':disabled' && disabled,
    closest: () => null,
    getAttribute: key => attrs[key] || null,
    getBoundingClientRect: () => ({ left: 10, top: 20, width, height: 24 }),
    contains: other => other === this
  };
}
function rootFor(nodes) { return { querySelectorAll: () => nodes }; }

for (const [name, label, placeholder] of [
  ['Indonesian', '', 'Cari kota'], ['English', '', 'Search for a city'], ['Spanish', '', 'Buscar una ciudad'],
  ['Indonesian label', 'Lokasi', ''], ['English label', 'Location', ''], ['Spanish label', 'Ubicación', '']
]) {
  test(`location search resolver handles ${name}`, () => {
    const input = makeInput({ label, placeholder });
    assert.equal(controls('locationSearch', rootFor([input])).el, input);
  });
}

test('location search resolver rejects empty, hidden, disabled and ambiguous fields', () => {
  assert.equal(controls('locationSearch', rootFor([makeInput()])).el, null);
  assert.equal(controls('locationSearch', rootFor([makeInput({ placeholder: 'Search for a city', width: 0 })])).el, null);
  assert.equal(controls('locationSearch', rootFor([makeInput({ placeholder: 'Search for a city', disabled: true })])).el, null);
  assert.equal(controls('locationSearch', rootFor([makeInput({ placeholder: 'Search for a city' }), makeInput({ label: 'Location' })])).ambiguous, true);
});

test('location search resolver accepts replaced DOM node and not stale node', () => {
  let node = makeInput({ placeholder: 'Cari kota' });
  const root = { querySelectorAll: () => [node] };
  assert.equal(controls('locationSearch', root).el, node);
  const previous = node;
  node = makeInput({ placeholder: 'Buscar una ciudad' });
  assert.equal(controls('locationSearch', root).el, node);
  assert.notEqual(node, previous);
});

test('queue status keeps success, failure, and manual review counters separate', async () => {
  const queueSource = slice('    async function runAccountQueue(', '    function setRunUi(');
  async function exercise(postResult, confirmed) {
    let calls = 0, cleanup = 0, now = 0;
    const states = [];
    const runtime = {
      MAX_JOB_ATTEMPTS: 3, waitForWebviewLoad: async () => {},
      marketplaceTargetReady: async () => 'ready',
      postOneListing: async () => { calls++; return postResult; },
      safeExec: async (_view, script) => script === 'probe' ? 'READY_TO_SUBMIT' : (script.includes('role="status"') && confirmed),
      buildFillScript: () => 'probe', finishAfterPublish: async () => { cleanup++; },
      Date: { now: () => now }, sleep: async ms => { now += ms; }, humanWait: async ms => { now += ms; },
      rand: min => min, setTimeout() {}, followRunningCard() {}, logPhoto() {},
      setCardState: (_id, state) => states.push(state)
    };
    const runQueue = vm.runInNewContext(queueSource + '\nrunAccountQueue', runtime);
    const run = { cancelled: false };
    const result = await runQueue({ id: 'fixture', name: 'fixture' }, [{ rowIndex: 0, data: { title: 'Synthetic', price: '100' } }],
      { manualPhotos: [], requireReady: true, sp: { mult: 1 }, run }, { isConnected: true });
    return { ...result, calls, cleanup, states };
  }
  const finished = await exercise('OK', true);
  assert.deepEqual([finished.okCount, finished.failCount, finished.status, finished.calls, finished.cleanup, finished.states.at(-1)], [1, 0, undefined, 1, 0, 'done']);
  const failed = await exercise('GAGAL: fixture', false);
  assert.deepEqual([failed.okCount, failed.failCount, failed.status, failed.calls, failed.cleanup, failed.states.at(-1)], [0, 1, undefined, 3, 0, 'error']);
  const manual = await exercise('SUBMIT_UNCONFIRMED', false);
  assert.deepEqual([manual.okCount, manual.failCount, manual.status, manual.calls, manual.cleanup, manual.states.at(-1)], [0, 1, 'submit-unconfirmed', 1, 0, 'error']);
});

test('account dispatch rejects malformed jobs before touching account view', async () => {
  const dispatch = slice('    async function marketplaceDispatchAccount(', '    function marketplaceQueueAccounts(');
  const fn = vm.runInNewContext(dispatch + '\nmarketplaceDispatchAccount', {});
  assert.equal(await fn('g1', 'acc_fixture', [{ data: null }], {}), 'queue-invalid');
});

test('cancelled or partial queue never transitions to finished success', async () => {
  const queueSource = slice('    async function runAccountQueue(', '    function setRunUi(');
  const states = [];
  const runtime = {
    MAX_JOB_ATTEMPTS: 3, Date: { now: () => 0 },
    setCardState: (_id, status, detail) => states.push([status, detail]), logPhoto() {},
    waitForWebviewLoad: async () => {}, marketplaceTargetReady: async () => 'ready',
    postOneListing: async () => 'CANCELLED', buildFillScript: () => '', safeExec: async () => null,
    finishAfterPublish: async () => {}, sleep: async () => {}, humanWait: async () => {}, rand: min => min,
    setTimeout() {}, followRunningCard() {}
  };
  const runQueue = vm.runInNewContext(queueSource + '\nrunAccountQueue', runtime);
  const result = await runQueue({ id: 'fixture', name: 'fixture' }, [
    { rowIndex: 0, data: { title: 'One', price: '100' } },
    { rowIndex: 1, data: { title: 'Two', price: '200' } }
  ], { manualPhotos: [], requireReady: true, sp: { mult: 1 }, run: { cancelled: false } }, { isConnected: true });
  assert.equal(result.okCount + result.failCount, 0);
  assert.equal(result.status, 'cancelled');
  assert.notEqual(states.at(-1)[0], 'done');
});

