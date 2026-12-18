// displays.json: read, checked, written in one step, and the 1.36 Displays settings taken over (desktop/displays-store.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const store = require('../../desktop/displays-store.js');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-displays-'));
const file = n => path.join(dir, n, 'displays.json');
const E = (id, label, x) => ({ id, label, bounds: { x, y: 0, width: 1920, height: 1080 }, scaleFactor: 1 });
const screens = (o = {}) => ({ output: { display: 'auto' }, alt: { enabled: false, display: 'auto' }, foldback: { display: 'auto' }, foldback2: { display: 'auto' }, ...o });

test('no file yet: a fresh start, no error', () => {
  const r = store.load(file('none'));
  assert.equal(r.error, ''); assert.deepEqual(r.data, store.empty());
});

test('written in one step and read back the same', () => {
  const f = file('rt'), d = store.empty();
  d.identities.push({ key: 'd1', name: 'Main projector', label: 'EPSON PJ', size: [1920, 1080], scale: 1, pos: [1920, 0], lastSeen: 5, lastId: '7', confirmed: true });
  d.assignments.main = { identity: 'd1' }; d.groups.push({ id: 'g1', name: 'Side screens', members: ['d1'] });
  d.future = { kept: true };   // a later version's field
  store.save(f, d);
  assert.ok(!fs.existsSync(f + '.tmp'));
  const r = store.load(f);
  assert.equal(r.error, ''); assert.deepEqual(r.data, d);
});

test('a damaged file is kept aside and SanctuaryCue starts with every output on Auto', () => {
  const f = file('bad'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, '{"format": "sanctuarycue-displ');
  const r = store.load(f);
  assert.match(r.error, /damaged.*kept aside/); assert.deepEqual(r.data, store.empty());
  assert.ok(fs.existsSync(f + '.damaged'));
  fs.writeFileSync(f, '[1,2,3]');
  assert.match(store.load(f).error, /not a SanctuaryCue displays file/);
});

test('every entry is checked: bad keys, names, sizes, targets and groups are dropped, not trusted', () => {
  const { data, problems } = store.validate({ format: store.FORMAT,
    identities: [{ key: 'd1', name: 'x'.repeat(99), label: 'A\u0000B', size: [1920, 1080], pos: [0, 'x'], scale: 99 }, { key: '../evil' }, { key: 'd1' }],
    assignments: { main: { identity: 'd1' }, alt: { identity: '<img>' }, 'bad id!': 'auto', fb1: 'window', x1: { display: '2528732444' }, x2: { group: 'g1' }, x3: 'sometimes' },
    groups: [{ id: 'g1', name: 'Side', members: ['d1', 'd9', 'd1'] }, { id: '' }],
    autoPicks: { main: 'd1', alt: 'd9' }, legacy: { output: 'auto', other: 'x' } });
  assert.equal(data.identities.length, 1);
  assert.equal(data.identities[0].name.length, 40); assert.equal(data.identities[0].label, 'A B');
  assert.equal(data.identities[0].pos, null); assert.equal(data.identities[0].scale, 1);
  assert.deepEqual(data.assignments, { main: { identity: 'd1' }, fb1: 'window', x1: { display: '2528732444' }, x2: { group: 'g1' } });
  assert.deepEqual(data.groups, [{ id: 'g1', name: 'Side', members: ['d1'] }]);
  assert.deepEqual(data.autoPicks, { main: 'd1' }); assert.deepEqual(data.legacy, { output: 'auto' });
  assert.ok(problems.length >= 5);
});

test('targets from the console: only the known forms', () => {
  assert.deepEqual(['auto', 'window', 'none', 'id:d2', 'group:g1', '12', 'id:../x', 'javascript:x', ''].map(store.parseTarget),
    ['auto', 'window', 'none', { identity: 'd2' }, { group: 'g1' }, { display: '12' }, null, null, null]);
  assert.equal(store.targetText({ identity: 'd2' }), 'id:d2');
});

test('migration from 1.36: the four screens keep their displays; run twice, nothing changes', () => {
  const ds = [E(1, 'Laptop', 0), E(2, 'EPSON PJ', 1920), E(3, 'LG TV', 3840)];
  const d = store.empty();
  const sc = screens({ output: { display: '2' }, foldback: { enabled: true, display: '3' }, alt: { display: 'window' } });
  assert.deepEqual(store.adoptScreens(d, sc, ds).sort(), ['alt', 'fb1', 'fb2', 'main']);
  const key = l => d.identities.find(i => i.label === l).key;
  assert.deepEqual(d.assignments, { main: { identity: key('EPSON PJ') }, alt: 'window', fb1: { identity: key('LG TV') }, fb2: 'auto' });
  const before = JSON.stringify(d);
  assert.deepEqual(store.adoptScreens(d, sc, ds), [], 'the second time: nothing taken over');
  assert.equal(JSON.stringify(d), before);
  // the projector renumbered: the identity still points at it (resolved by the registry, not the old id)
  assert.equal(d.assignments.main.identity, key('EPSON PJ'));
});

test('a display chosen in 1.36 that is not connected now is kept as it was (a window until it comes back)', () => {
  const d = store.empty();
  store.adoptScreens(d, screens({ output: { display: '77' } }), [E(1, 'Laptop', 0)]);
  assert.deepEqual(d.assignments.main, { display: '77' });
});

test('a choice made in the Display Manager is not undone by the same library value; a restored library is taken over', () => {
  const ds = [E(1, 'Laptop', 0), E(2, 'EPSON PJ', 1920)];
  const d = store.empty(); store.adoptScreens(d, screens(), ds);
  d.assignments.main = { group: 'g1' }; d.legacy.output = '2';   // what the Display Manager does: records what it wrote to the library
  assert.deepEqual(store.adoptScreens(d, screens({ output: { display: '2' } }), ds), []);
  assert.deepEqual(d.assignments.main, { group: 'g1' });
  // a backup from another computer, with its own display number
  assert.deepEqual(store.adoptScreens(d, screens({ output: { display: '912' } }), ds), ['main']);
  assert.deepEqual(d.assignments.main, { display: '912' });
});
