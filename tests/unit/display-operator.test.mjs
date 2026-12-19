// 1.37.3: where a private window may fall back to. Until 1.37.2 the display Windows calls primary was always "the
// operator's monitor". When the operator's monitor is unplugged, Windows makes another display primary, often the
// projector, so a private output with no display of its own fell back onto the projector. Now only a display set for
// the operator that is connected, sure and confirmed is safe (desktop/display-plan.js safeIds, operatorDisplay;
// desktop/display-manager.js operatorIds); with none, a private window is hidden. The operator's monitor is set once
// (desktop/displays-store.js migrateOperator). Simulated displays only: see RELEASE_CHECKLIST.md for real monitors.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { match, learn, confirm, trustedKey } = require('../../desktop/display-registry.js');
const { exposed, planAway, operatorDisplay, operatorBounds, safeIds } = require('../../desktop/display-plan.js');
const store = require('../../desktop/displays-store.js');

const E = (id, label, x, w = 1920, h = 1080) => ({ id, label, bounds: { x, y: 0, width: w, height: h }, workArea: { x, y: 0, width: w, height: h - 40 }, scaleFactor: 1 });
const at = (x, y, w, h) => ({ x, y, width: w, height: h });
const op = E(1, 'Laptop', 0), pj = E(2, 'EPSON PJ', 1920), op2 = E(3, 'DELL P2719H', -1920);
const fileWith = (identities, extra = {}) => ({ ...store.empty(), identities, ...extra });

test('Windows makes the projector primary after the operator\'s monitor is unplugged: private content is not safe there', () => {
  // the operator's monitor (1) is set for the operator; it is unplugged and Windows makes the projector (2) primary
  const after = [pj];
  assert.equal(safeIds(after, 2, { operator: [] }).size, 0, 'the new primary is not safe by itself');
  assert.equal(operatorDisplay(after, 2, { operator: [] }), null);
  assert.equal(operatorBounds(after, 2, { operator: [] }), null, 'nowhere to put a private window');
  const r = { state: 'missing', displays: [] };
  const win = { bounds: at(480, 270, 960, 540), fullScreen: false };   // where a window "on the primary" would be
  assert.equal(planAway(win, after, 2, { operator: [] }).action, 'hide', 'hidden, not moved onto the projector');
  assert.equal(exposed({ ...win, bounds: at(2400, 270, 960, 540) }, r, after, 2, { operator: [] }), true, 'a window on the projector-made-primary is exposed');
  // what 1.37.2 did: the primary counted as the operator's monitor
  assert.equal(planAway({ ...win, bounds: at(2400, 270, 960, 540) }, after, 2, { operator: ['2'] }).action, 'keep', '(1.37.2 kept it there)');
});

test('a second operator display is used when the primary is not the operator\'s', () => {
  const ds = [pj, op2];   // the projector is primary (2); the operator's second monitor (3) is set for the operator
  const o = { operator: ['3'] };
  assert.equal(String(operatorDisplay(ds, 2, o).id), '3');
  const b = operatorBounds(ds, 2, o);
  assert.ok(b.x >= -1920 && b.x + b.width <= 0, 'the fallback window is wholly on the operator\'s display: ' + JSON.stringify(b));
  assert.equal(planAway({ bounds: b, fullScreen: false }, ds, 2, o).action, 'keep');
  assert.equal(exposed({ bounds: b, fullScreen: false }, { state: 'missing' }, ds, 2, o), false);
  assert.equal(exposed({ bounds: at(1800, 100, 960, 540), fullScreen: false }, { state: 'missing' }, ds, 2, o), true, 'but not on the projector');
  // both set for the operator: the primary is preferred
  assert.equal(String(operatorDisplay([op, op2], 1, { operator: ['1', '3'] }).id), '1');
  // an operator id that is not connected counts for nothing
  assert.equal(safeIds([pj], 2, { operator: ['3'] }).size, 0);
});

test('an operator display must be sure and confirmed: an identical monitor that moved does not count', () => {
  const a = E(1, 'LG 27UL500', 0), b = E(2, 'LG 27UL500', 1920);   // identical monitors
  let ids = learn([], [a, b], 1).identities;
  const m0 = match(ids, [a, b]);
  ids = confirm(ids, [a, b], 'd1', m0.byKey.d1);
  ids = ids.map(i => i.key === 'd1' ? { ...i, use: 'operator' } : i);
  assert.equal(trustedKey(match(ids, [a, b]), 1), 'd1', 'sure and confirmed where it was');
  // Windows swaps their numbers and positions: the identity still matches by position but is not sure any more
  const swapped = [E(2, 'LG 27UL500', 0), E(1, 'LG 27UL500', 1920)];
  const m = match(ids, swapped);
  const opKeys = ids.filter(i => i.use === 'operator' && m.status[i.key] === 'connected' && trustedKey(m, m.byKey[i.key]) === i.key);
  assert.deepEqual(opKeys, [], 'not an operator display until confirmed again (display-manager.js operatorIds)');
  // unconfirmed: never one either
  const fresh = learn([], [op], 1).identities.map(i => ({ ...i, use: 'operator' }));
  assert.equal(trustedKey(match(fresh, [op]), 1), '', 'set for the operator but not confirmed');
});

test('the operator\'s monitor is set once, only when SanctuaryCue can be sure which display it is', () => {
  const ds = [op, pj];
  const ids = () => learn([], ds, 1).identities;
  // the console is on the primary display, which no output uses: set for the operator and confirmed
  let d = fileWith(ids(), { assignments: { main: 'auto' }, autoPicks: { main: 'd2' } });
  delete d.op;
  let r = store.migrateOperator(d, match(d.identities, ds), '1', 1);
  assert.equal(r.key, 'd1'); assert.equal(d.identities[0].use, 'operator'); assert.equal(d.identities[0].confirmed, true); assert.equal(d.op, 1);
  assert.equal(store.migrateOperator(d, match(d.identities, ds), '1', 1), null, 'runs once');
  // the operator's monitor unplugged at the update: Windows made the projector primary and the console is on it. The
  // projector is used by the Output (Auto), so it is not taken
  const only = [{ ...pj, id: 2 }];
  d = fileWith(ids(), { autoPicks: { main: 'd2' } }); delete d.op;
  r = store.migrateOperator(d, match(d.identities, only), '2', 2);
  assert.match(r.none, /used by an output/); assert.ok(!d.identities.some(i => i.use === 'operator'));
  // the console is not on the primary display: not taken
  d = fileWith(ids()); delete d.op;
  assert.match(store.migrateOperator(d, match(d.identities, ds), '1', 2).none, /console is not on the primary/);
  // a primary display set for something else, or in a group: not taken
  d = fileWith(ids().map(i => i.key === 'd1' ? { ...i, use: 'audience' } : i)); delete d.op;
  assert.match(store.migrateOperator(d, match(d.identities, ds), '1', 1).none, /set for audience/);
  d = fileWith(ids(), { groups: [{ id: 'g1', name: 'All', members: ['d1', 'd2'] }] }); delete d.op;
  assert.match(store.migrateOperator(d, match(d.identities, ds), '1', 1).none, /used by an output/);
  // already set by the operator: kept as it is
  d = fileWith(ids().map(i => i.key === 'd2' ? { ...i, use: 'operator' } : i)); delete d.op;
  assert.deepEqual(store.migrateOperator(d, match(d.identities, ds), '1', 1), { kept: true });
  assert.equal(d.identities.find(i => i.key === 'd1').use, undefined);
});

test('op is kept in displays.json only with the uses it was looked for with', () => {
  const d = { ...store.empty(), op: 1, identities: [{ key: 'd1', name: 'Laptop', label: 'Laptop', size: [1920, 1080], scale: 1, pos: [0, 0], use: 'operator', confirmed: true }] };
  assert.equal(store.validate(JSON.parse(JSON.stringify(d))).data.op, 1);
  assert.equal(store.validate({ ...JSON.parse(JSON.stringify(d)), auth: undefined }).data.op, undefined, 'no uses: looked for again');
  assert.equal(store.empty().op, undefined, 'a new computer looks for it once the console is open');
  // a 1.37.2 file: no op, so it is looked for after the update
  const old = { ...JSON.parse(JSON.stringify(d)) }; delete old.op;
  assert.equal(store.validate(old).data.op, undefined);
});
