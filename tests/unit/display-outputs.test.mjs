// Where any number of outputs go (desktop/display-plan.js resolve and estimateLoad, 1.37).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { resolve, targetFor, estimateLoad, planTo } = require('../../desktop/display-plan.js');

const D = (id, x, w = 1920, h = 1080) => ({ id, bounds: { x, y: 0, width: w, height: h } });
const main = D(1, 0), a = D(2, 1920), b = D(3, 3840), c = D(4, 5760), d = D(5, 7680);
const ids = keys => ({ byKey: keys, status: Object.fromEntries(Object.keys(keys).map(k => [k, 'connected'])) });
const where = (r, id) => r[id].state === 'display' ? r[id].displays.map(x => x.id) : r[id].state;
const four = (o = {}) => [{ id: 'main', target: 'auto' }, { id: 'alt', enabled: false, target: 'auto' }, { id: 'fb1', enabled: false, target: 'auto' }, { id: 'fb2', enabled: false, target: 'auto' }]
  .map(x => ({ ...x, ...(o[x.id] || {}) }));

test('the four screens as data give exactly what 1.36 gave', () => {
  const cases = [
    [{}, [main, a, b]], [{ alt: { enabled: true } }, [main, a, b]], [{ alt: { enabled: true }, fb1: { enabled: true } }, [main, a]],
    [{ main: { target: { display: '3' } }, alt: { enabled: true } }, [main, a, b]], [{ main: { target: 'window' }, fb1: { enabled: true } }, [main, a]],
  ];
  const role = { main: 'output', alt: 'alt', fb1: 'foldback', fb2: 'foldback2' };
  for (const [o, ds] of cases) {
    const outs = four(o), r = resolve(outs, ds, 1);
    const cfg = Object.fromEntries(outs.map(x => [role[x.id], { enabled: x.enabled !== false, display: typeof x.target === 'string' ? x.target : x.target.display }]));
    for (const x of outs.filter(y => y.enabled !== false)) {
      const old = targetFor(role[x.id], cfg, ds, 1);
      assert.deepEqual(r[x.id].state === 'display' ? r[x.id].displays[0].id : null, old ? old.id : null, JSON.stringify(o) + ' ' + x.id);
    }
  }
});

test('six outputs: Auto fills the free displays in order, then the rest open as windows', () => {
  const outs = [...four({ alt: { enabled: true }, fb1: { enabled: true }, fb2: { enabled: true } }), { id: 'nursery', target: 'auto' }, { id: 'lobby', target: 'auto' }];
  const r = resolve(outs, [main, a, b, c, d], 1);
  assert.deepEqual(['main', 'alt', 'fb1', 'fb2', 'nursery', 'lobby'].map(i => where(r, i)), [[2], [3], [4], [5], 'window', 'window']);
  assert.equal(r.lobby.reason, 'no free display');
});

test('a named display: its output goes there whatever number Windows gives it; missing when unplugged', () => {
  const outs = [{ id: 'main', target: { identity: 'd2' } }, { id: 'conf', target: 'auto' }];
  assert.deepEqual(where(resolve(outs, [main, a, b], 1, ids({ d2: '3' })), 'main'), [3]);
  assert.deepEqual(where(resolve(outs, [main, a, b], 1, ids({ d2: '3' })), 'conf'), [2], 'Auto skips the named one');
  const gone = resolve(outs, [main, a], 1, { byKey: {}, status: { d2: 'missing' } });
  assert.equal(gone.main.state, 'missing');
  assert.deepEqual(where(gone, 'conf'), [2]);
});

test('a display SanctuaryCue is not sure of is never used: the output waits for the operator', () => {
  const amb = { byKey: {}, status: { d2: 'ambiguous' }, candidates: { d2: ['2', '3'] } };
  const r = resolve([{ id: 'fb1', target: { identity: 'd2' }, sensitive: true }], [main, a, b], 1, amb);
  assert.equal(r.fb1.state, 'ambiguous');
  // Auto with a sensitive output whose last display is uncertain: not moved onto whichever display is free
  const r2 = resolve([{ id: 'stream', target: 'auto', autoPick: 'd2', sensitive: true }], [main, a, b], 1, amb);
  assert.equal(r2.stream.state, 'ambiguous');
  // an audience output on Auto simply takes the next free display
  assert.equal(resolve([{ id: 'main', target: 'auto', autoPick: 'd2' }], [main, a, b], 1, amb).main.state, 'display');
});

test('Auto keeps its display when Windows renumbers and reorders them (1.36 could swap two screens)', () => {
  const outs = [{ id: 'main', target: 'auto', autoPick: 'd3' }, { id: 'fb1', target: 'auto', autoPick: 'd2', sensitive: true }];
  // the projector (d3) is now listed first, the confidence monitor (d2) second
  const r = resolve(outs, [main, D(8, 3840), D(9, 1920)], 1, ids({ d3: '8', d2: '9' }));
  assert.deepEqual([where(r, 'main'), where(r, 'fb1')], [[8], [9]]);
  // the confidence monitor unplugged: the confidence output does not move onto the projector
  const r2 = resolve(outs, [main, D(8, 3840)], 1, { byKey: { d3: '8' }, status: { d3: 'connected', d2: 'missing' } });
  assert.deepEqual([where(r2, 'main'), where(r2, 'fb1')], [[8], 'window']);
  // the operator's monitor is never kept, even if it was picked before
  assert.equal(where(resolve([{ id: 'main', target: 'auto', autoPick: 'd1' }], [D(1, 0)], 1, ids({ d1: '1' })), 'main'), 'window');
});

test('groups: one output on several displays; a member unplugged leaves the others showing', () => {
  const groups = { side: ['d2', 'd3'] };
  const outs = [{ id: 'main', target: { group: 'side' } }, { id: 'lobby', target: 'auto' }];
  const r = resolve(outs, [main, a, b, c], 1, ids({ d2: '2', d3: '3' }), groups);
  assert.deepEqual(where(r, 'main'), [2, 3]); assert.deepEqual(where(r, 'lobby'), [4]);
  const one = resolve(outs, [main, b], 1, { byKey: { d3: '3' }, status: { d3: 'connected', d2: 'missing' } }, groups);
  assert.deepEqual(where(one, 'main'), [3]);
  const none = resolve(outs, [main], 1, { byKey: {}, status: {} }, groups);
  assert.equal(none.main.state, 'missing');
  assert.equal(resolve([{ id: 'x', target: { group: 'gone' } }], [main], 1, {}, groups).x.reason, 'its group no longer exists');
  assert.equal(resolve([{ id: 'x', target: { group: 'empty' } }], [main], 1, {}, { empty: [] }).x.reason, 'its group has no displays');
});

test('switched off, not shown and in a window', () => {
  const r = resolve([{ id: 'a', enabled: false }, { id: 'b', target: 'none' }, { id: 'c', target: 'window' }, { id: 'd' }], [main, a], 1);
  assert.deepEqual(['a', 'b', 'c', 'd'].map(i => where(r, i)), ['none', 'none', 'window', [2]]);
});

test('placement of a window with a resolved target', () => {
  assert.deepEqual(planTo({ bounds: { ...a.bounds }, fullScreen: true }, a, [main, a], 1), { action: 'keep' });
  assert.equal(planTo({ bounds: { x: 10, y: 10, width: 960, height: 540 }, fullScreen: false }, a, [main, a], 1).action, 'fullscreen');
  assert.equal(planTo({ bounds: { ...main.bounds }, fullScreen: true }, null, [main], 1).action, 'window');
});

test('load estimate: a warning well before the computer is overloaded', () => {
  assert.equal(estimateLoad([{ w: 1920, h: 1080, video: true }, { w: 1920, h: 1080 }]).level, 'ok');
  const fourK = { w: 3840, h: 2160, video: true, own: true };
  const two = estimateLoad([fourK, fourK]);
  assert.equal(two.level, 'high', 'two 4K screens with video: check it'); assert.equal(two.videoHd, 8);
  const three = estimateLoad([fourK, fourK, { w: 1920, h: 1080, video: true }]);
  assert.equal(three.level, 'over'); assert.match(three.reasons[0], /moving pictures on about 9 full-HD screens/);
  assert.equal(estimateLoad(Array.from({ length: 10 }, () => ({ w: 1280, h: 720 }))).level, 'high');
  assert.equal(estimateLoad([fourK]).memMB, 120);
  assert.equal(estimateLoad(null).level, 'ok');
});
