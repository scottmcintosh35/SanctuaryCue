// Recognising physical displays again after Windows renumbers them (desktop/display-registry.js, 1.37).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { match, learn, confirm, norm } = require('../../desktop/display-registry.js');

// an Electron display: id, label (EDID name), bounds in DIPs, scale
const E = (id, label, x, w = 1920, h = 1080, scale = 1, y = 0) => ({ id, label, bounds: { x, y, width: w / scale, height: h / scale }, scaleFactor: scale });
const laptop = E(1, 'Built-in display', 0, 2560, 1600, 2), epson = E(2, 'EPSON PJ', 1280), lg = E(3, 'LG TV', 3200, 3840, 2160);
const learnAll = ds => learn([], ds, 1).identities;

test('every display seen gets a name of its own; identical names are numbered', () => {
  const dell = x => E(10 + x, 'DELL P2719H', x * 1920);
  const ids = learnAll([dell(0), dell(1), dell(2)]);
  assert.deepEqual(ids.map(i => i.name), ['DELL P2719H', 'DELL P2719H (2)', 'DELL P2719H (3)']);
  assert.deepEqual(ids.map(i => i.key), ['d1', 'd2', 'd3']);
  assert.deepEqual(ids[0].size, [1920, 1080]);
  assert.equal(learnAll([E(4, '', 0, 1280, 720)])[0].name, 'Display 1280×720', 'a display without a name');
});

test('renumbered: the same displays come back with other ids and are still recognised', () => {
  const ids = learnAll([laptop, epson, lg]);
  const after = [E(7, 'Built-in display', 0, 2560, 1600, 2), E(9, 'EPSON PJ', 1280), E(8, 'LG TV', 3200, 3840, 2160)];
  const m = match(ids, after);
  assert.deepEqual(m.byKey, { d1: '7', d2: '9', d3: '8' });
  assert.deepEqual(m.unknown, []);
});

test('three identical monitors (same name, same resolution) are told apart by position, also after renumbering', () => {
  const dell = (id, x) => E(id, 'DELL P2719H', x);
  const ids = learnAll([dell(1, 0), dell(2, 1920), dell(3, 3840)]);
  const m = match(ids, [dell(30, 3840), dell(10, 0), dell(20, 1920)]);
  assert.deepEqual(m.byKey, { d1: '10', d2: '20', d3: '30' });
});

test('identical monitors that moved: never guessed; the operator is asked, and confirming settles it', () => {
  const dell = (id, x, y = 0) => E(id, 'DELL P2719H', x, 1920, 1080, 1, y);
  const ids = learnAll([dell(1, 0), dell(2, 1920), dell(3, 3840)]);
  // the two on the right were rearranged in Windows (both at new positions): two saved, two connected, no way to tell
  const now = [dell(1, 0), dell(5, 1920, 1080), dell(6, 3840, 1080)];
  const m = match(ids, now);
  assert.equal(m.byKey.d1, '1', 'the one that did not move is still sure');
  assert.equal(m.status.d2, 'ambiguous'); assert.equal(m.status.d3, 'ambiguous');
  assert.deepEqual(m.candidates.d2.sort(), ['5', '6']);
  assert.deepEqual(m.unknown, [], 'and neither is taken as a new display');
  // learning leaves them alone (no new identities for displays that may be d2 or d3)
  assert.equal(learn(ids, now, 2).identities.length, 3);
  // the operator identifies display 6 as d2: then d3 can only be display 5
  const fixed = confirm(ids, now, 'd2', '6');
  const m2 = match(fixed, now);
  assert.deepEqual(m2.byKey, { d1: '1', d2: '6', d3: '5' });
});

test('one of two identical monitors moved: the one still in place is sure, and the other is the only one left', () => {
  const dell = (id, x) => E(id, 'DELL P2719H', x);
  const ids = learnAll([dell(1, 1920), dell(2, 3840)]);
  const m = match(ids, [E(0, 'Built-in display', 0, 2560, 1600, 2), dell(4, 1920), dell(5, 7680)]);
  assert.deepEqual(m.byKey, { d1: '4', d2: '5' });
});

test('a second identical monitor plugged in where none was: the saved one is matched by position, the new one is new', () => {
  const dell = (id, x) => E(id, 'DELL P2719H', x);
  const ids = learnAll([dell(1, 1920)]);
  const r = learn(ids, [dell(1, 1920), dell(2, 3840)], 5);
  assert.equal(r.match.byKey.d1, '1');
  assert.equal(r.identities.length, 2); assert.equal(r.identities[1].name, 'DELL P2719H (2)');
});

test('identical monitors with neither at its saved position, but more connected than saved: asks rather than picks', () => {
  const dell = (id, x) => E(id, 'DELL P2719H', x);
  const ids = learnAll([dell(1, 1920)]);
  const m = match(ids, [dell(4, 0), dell(5, 3840)]);
  assert.equal(m.status.d1, 'ambiguous');
  assert.deepEqual(m.unknown, []);
});

test('the projector set to another resolution is the same projector; a different model in its place is a new display', () => {
  const ids = learnAll([laptop, epson]);
  assert.equal(match(ids, [laptop, E(2, 'EPSON PJ', 1280, 1280, 800)]).byKey.d2, '2', 'same name and position');
  const swapped = learn(ids, [laptop, E(2, 'BenQ MW', 1280)], 9);
  assert.equal(swapped.match.status.d2, 'missing', 'the Epson is not connected');
  assert.equal(swapped.identities.find(i => i.label === 'BenQ MW').name, 'BenQ MW');
});

test('a display moved to another position keeps its identity, and learning follows it', () => {
  const ids = learnAll([laptop, epson]);
  const moved = [laptop, E(2, 'EPSON PJ', -1920)];
  const r = learn(ids, moved, 10);
  assert.equal(r.match.byKey.d2, '2'); assert.deepEqual(r.identities[1].pos, [-1920, 0]); assert.equal(r.identities[1].lastSeen, 10);
});

test('a dock that sleeps: displays missing, then back with different ids, each where it was', () => {
  const ids = learnAll([laptop, epson, lg]);
  const gone = match(ids, [laptop]);
  assert.deepEqual([gone.status.d2, gone.status.d3], ['missing', 'missing']);
  const back = match(ids, [E(40, 'LG TV', 3200, 3840, 2160), laptop, E(41, 'EPSON PJ', 1280)]);
  assert.deepEqual([back.byKey.d2, back.byKey.d3], ['41', '40']);
});

test('nothing breaks on odd input', () => {
  assert.deepEqual(match(null, null), { byKey: {}, status: {}, candidates: {}, unknown: [], sure: {}, twin: {}, confirmed: {} });
  assert.deepEqual(match([{ key: '../x' }, null], [laptop]).unknown, ['1'], 'unusable keys are ignored');
  assert.equal(confirm(learnAll([laptop]), [laptop], 'nope', '1'), null);
  assert.equal(norm({ id: 3, bounds: { x: 1, y: 2, width: 960, height: 540 }, scaleFactor: 2 }).w, 1920);
});
