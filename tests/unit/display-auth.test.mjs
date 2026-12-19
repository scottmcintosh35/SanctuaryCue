// 1.37.2: display authorization and whole-window checks. Knowing which display is which (confirmed) is not permission
// to show private content on it: each display has a use ('operator' | 'audience' | 'confidence' | 'stream'), and a
// private output goes only on a display whose use is its kind, never moved to another display by itself
// (desktop/display-plan.js resolve). A private window is checked as a whole rectangle against every display
// (exposed, planAway). The use is set once from how the displays were used (desktop/displays-store.js migrateAuth).
// All with simulated displays: see RELEASE_CHECKLIST.md for what only real monitors can show.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { match, learn, confirm } = require('../../desktop/display-registry.js');
const { resolve, exposed, planAway, EDGE } = require('../../desktop/display-plan.js');
// 1.37.3: display 1 (the primary) is the operator's only because it is set for the operator; the primary alone is not
const OP = { operator: ['1'] };
const store = require('../../desktop/displays-store.js');

const E = (id, label, x, w = 1920, h = 1080) => ({ id, label, bounds: { x, y: 0, width: w, height: h }, scaleFactor: 1 });
const op = E(1, 'Laptop', 0);                    // the operator's monitor (primary), d1
const pj = E(2, 'EPSON PJ', 1920);                // the room's projector, d2
const stage = E(3, 'DELL P2719H', 3840);           // a stage monitor, d3
const stage2 = E(4, 'LG 27UL500', 5760);           // another stage monitor, d4
const where = (r, id) => r[id].state === 'display' ? r[id].displays.map(x => String(x.id)) : r[id].state;
function setup(ds, confirmKeys = []) {
  let ids = learn([], ds, 1).identities;
  for (const k of confirmKeys) { const m = match(ids, ds); ids = confirm(ids, ds, k, m.byKey[k]); }
  return ids;
}
const place = (outs, ids, ds, use) => resolve(outs, ds, 1, { ...match(ids, ds), use });

test('a private Auto output losing its display while a confirmed public display is free: missing, never moved there', () => {
  const ds = [op, pj, stage], ids = setup(ds, ['d2', 'd3']);
  const outs = [{ id: 'stream', sensitive: true, kind: 'stream', target: 'auto', autoPick: 'd3' }];
  const use = { d2: 'audience', d3: 'stream' };
  assert.deepEqual(where(place(outs, ids, ds, use), 'stream'), ['3'], 'on its own display');
  const gone = [op, pj];   // the stage display is unplugged; the projector (confirmed, public) is free
  const r = place(outs, ids, gone, use);
  assert.equal(r.stream.state, 'missing'); assert.match(r.stream.reason, /never moved to another display/);
  // 1.37.1 moved it: the same displays without use information still follow the 1.37.1 rule (a confirmed display)
  assert.deepEqual(where(resolve(outs, gone, 1, match(ids, gone)), 'stream'), ['2'], '(what 1.37.1 did)');
});

test('even another display authorized for the same kind is not taken once it had a display of its own', () => {
  const ds = [op, pj, stage, stage2], ids = setup(ds, ['d2', 'd3', 'd4']);
  const use = { d3: 'confidence', d4: 'confidence' };
  const outs = [{ id: 'pastor', sensitive: true, kind: 'confidence', target: 'auto', autoPick: 'd3' }];
  assert.equal(place(outs, ids, [op, pj, stage2], use).pastor.state, 'missing', 'd4 is free and set for confidence monitors, but it is another display');
  // a private output that never had a display takes the first free display set for its kind (and skips the others)
  const fresh = [{ id: 'pastor', sensitive: true, kind: 'confidence', target: 'auto' }];
  assert.deepEqual(where(place(fresh, ids, [op, pj, stage2], { d4: 'confidence' }), 'pastor'), ['4']);
  assert.equal(place(fresh, ids, [op, pj, stage2], { d4: 'stream' }).pastor.state, 'window', 'nothing set for confidence monitors: a window');
});

test('confirmed is not authorized: a chosen display must be set for the output\'s kind', () => {
  const ds = [op, pj, stage], ids = setup(ds, ['d2', 'd3']);
  const outs = [{ id: 'fb1', sensitive: true, target: { identity: 'd2' } }];   // a Foldback: kind confidence
  assert.equal(place(outs, ids, ds, { d2: 'audience' }).fb1.state, 'unauthorized', 'a public display');
  assert.equal(place(outs, ids, ds, { d2: '' }).fb1.state, 'unauthorized', 'a display with no use set');
  assert.equal(place(outs, ids, ds, { d2: 'stream' }).fb1.state, 'unauthorized', 'a livestream display is not a confidence monitor');
  assert.deepEqual(where(place(outs, ids, ds, { d2: 'confidence' }), 'fb1'), ['2']);
  // and the 1.36 display number, and groups, the same way
  assert.equal(place([{ id: 'fb1', sensitive: true, target: { display: '2' } }], ids, ds, { d2: 'audience' }).fb1.state, 'unauthorized');
  const g = resolve([{ id: 'c', sensitive: true, kind: 'confidence', target: { group: 'g' } }], ds, 1, { ...match(ids, ds), use: { d2: 'audience', d3: 'confidence' } }, { g: ['d2', 'd3'] });
  assert.deepEqual(where(g, 'c'), ['3'], 'only the group\'s displays set for it'); assert.match(g.c.reason, /not set for this kind/);
});

test('audience outputs on Auto skip displays set for private use; an audience output chosen there is the operator\'s choice', () => {
  const ds = [op, pj, stage], ids = setup(ds, ['d2', 'd3']);
  const r = place([{ id: 'main', target: 'auto' }], ids, ds, { d2: 'confidence', d3: '' });
  assert.deepEqual(where(r, 'main'), ['3'], 'the confidence display is skipped');
  assert.deepEqual(where(place([{ id: 'main', target: 'auto', autoPick: 'd2' }], ids, ds, { d2: 'stream' }), 'main'), ['3'], 'even the display it had');
  assert.deepEqual(where(place([{ id: 'main', target: { identity: 'd2' } }], ids, ds, { d2: 'confidence' }), 'main'), ['2']);
});

const D = [op, E(2, 'PJ', 1920), E(3, 'Stage', -1920)];   // the stage display to the left of the operator's
const at = (x, y, width, height) => ({ x, y, width, height });
test('a private window wholly on a public display is exposed, full screen or not', () => {
  const r = { state: 'window', displays: [] };
  assert.equal(exposed({ bounds: at(2200, 100, 960, 540), fullScreen: false }, r, D, 1, OP), true, 'a window dragged onto the projector');
  assert.equal(exposed({ bounds: at(1920, 0, 1920, 1080), fullScreen: true }, r, D, 1, OP), true);
  assert.equal(exposed({ bounds: at(400, 100, 960, 540), fullScreen: false }, r, D, 1, OP), false, 'on the operator\'s monitor: fine');
  assert.equal(exposed({ bounds: at(2200, 100, 960, 540), fullScreen: false, visible: false }, r, D, 1, OP), false, 'hidden: nothing to see');
});

test('a private window spanning the operator\'s monitor and a public display is exposed (1.37.1 looked at its centre only)', () => {
  const r = { state: 'window', displays: [] };
  const span = { bounds: at(1920 - 800, 100, 960, 540), fullScreen: false };   // centre on the operator's monitor
  assert.equal(exposed(span, r, D, 1, OP), true);
  assert.equal(planAway(span, D, 1, OP).action, 'window', 'and it is moved back');
  const left = { bounds: at(-100, 100, 960, 540), fullScreen: false };          // a strip over the stage display on the left
  assert.equal(exposed(left, r, D, 1, OP), true);
  // the invisible resize border Windows adds (a few pixels) does not count
  const border = { bounds: at(-EDGE + 1, 100, 960, 540), fullScreen: false };
  assert.equal(exposed(border, r, D, 1, OP), false); assert.equal(planAway(border, D, 1, OP).action, 'keep');
  // full screen on its own display, with that display's neighbours untouched: fine
  assert.equal(exposed({ bounds: at(-1920, 0, 1920, 1080), fullScreen: true }, { state: 'display', displays: [D[2]] }, D, 1, OP), false);
  // a full-screen window bigger than its display, reaching another display: exposed (reaching the operator's own is not)
  assert.equal(exposed({ bounds: at(-100, 0, 4000, 1080), fullScreen: true }, { state: 'display', displays: [D[1]] }, D, 1, OP), true);
  assert.equal(exposed({ bounds: at(-1920, 0, 2400, 1080), fullScreen: true }, { state: 'display', displays: [D[2]] }, D, 1, OP), false);
});

test('displays set for the operator are as safe as the operator\'s own monitor', () => {
  const r = { state: 'window', displays: [] };
  const onLeft = { bounds: at(-1500, 100, 960, 540), fullScreen: false };
  assert.equal(exposed(onLeft, r, D, 1, OP), true);
  assert.equal(exposed(onLeft, r, D, 1, { operator: ['3'] }), false);
  assert.equal(planAway(onLeft, D, 1, { operator: ['3'] }).action, 'keep');
  assert.equal(planAway({ ...onLeft, fullScreen: true }, D, 1, { operator: ['3'] }).action, 'window', 'never full screen away from its display');
});

test('migration: each display gets the use it had; conflicts and displays only seen get none', () => {
  const data = store.validate({ format: store.FORMAT, v: 1, trust: 1,
    identities: [{ key: 'a', confirmed: true }, { key: 'b', confirmed: true }, { key: 'c', confirmed: true }, { key: 'd' }, { key: 'e', confirmed: true }, { key: 'f', confirmed: true }],
    assignments: { fb1: { identity: 'a' }, main: { identity: 'b' }, pastor: { group: 'g1' }, over: { group: 'g1' } },
    groups: [{ id: 'g1', members: ['c'] }], autoPicks: { stream: 'e', alt: 'd' } }).data;
  assert.equal(data.auth, undefined, 'a 1.37.1 file is not migrated yet');
  const kinds = { fb1: 'confidence', main: 'audience', pastor: 'confidence', over: 'audience', stream: 'stream', alt: 'audience' };
  assert.equal(store.migrateAuth(data, id => kinds[id] || null), true);
  const use = Object.fromEntries(data.identities.map(i => [i.key, i.use || '']));
  assert.deepEqual(use, { a: 'confidence', b: 'audience', c: '', d: 'audience', e: 'stream', f: '' });
  assert.equal(data.auth, 1);
  assert.equal(store.migrateAuth(data, () => 'confidence'), false, 'once only');
  // a display only seen is not given a private use from an Auto pick (it was never confirmed)
  const seen = store.validate({ format: store.FORMAT, v: 1, trust: 1, identities: [{ key: 'x' }], autoPicks: { stream: 'x' } }).data;
  store.migrateAuth(seen, () => 'stream'); assert.equal(seen.identities[0].use, undefined);
  // kept through saving and loading; anything else is dropped
  const back = store.validate(JSON.parse(JSON.stringify(data))).data;
  assert.deepEqual(back.identities.map(i => i.use || ''), ['confidence', 'audience', '', 'audience', 'stream', '']);
  assert.equal(back.auth, 1);
  assert.equal(store.validate({ format: store.FORMAT, v: 1, identities: [{ key: 'z', use: 'everything' }] }).data.identities[0].use, undefined);
  assert.equal(store.empty().auth, 1, 'a new computer starts with uses (none set)');
  // 1.37.2 → back to 1.37.1 (which drops each display's use when it saves) → 1.37.2 again: migrated again
  const downgraded = { ...JSON.parse(JSON.stringify(data)), authUses: 3, identities: data.identities.map(({ use: _u, ...i }) => i) };
  assert.equal(store.validate(downgraded).data.auth, undefined, 'uses lost by an older version: migrated again');
  assert.equal(store.validate({ ...downgraded, authUses: 0 }).data.auth, 1, 'none were set: nothing to redo');
});
