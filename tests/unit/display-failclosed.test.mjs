// 1.37.1: private outputs fail closed. Confidence, pastor and livestream outputs are put full screen only on a display
// SanctuaryCue is sure of and the operator has confirmed (desktop/display-registry.js trust, display-plan.js resolve,
// exposed, planAway), the private live state reaches only confidence outputs (desktop/private-state.js), and the load
// estimate counts every window (display-plan.js estimateLoad). All with simulated displays: see RELEASE_CHECKLIST.md
// for what only real monitors can show.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { match, learn, confirm, trustedKey } = require('../../desktop/display-registry.js');
const { resolve, exposed, planAway, estimateLoad } = require('../../desktop/display-plan.js');
// 1.37.3: display 1 (the primary) is the operator's only because it is set for the operator; the primary alone is not
const OP = { operator: ['1'] };
const store = require('../../desktop/displays-store.js');
const priv = require('../../desktop/private-state.js');

const E = (id, label, x, w = 1920, h = 1080) => ({ id, label, bounds: { x, y: 0, width: w, height: h }, scaleFactor: 1 });
const op = E(1, 'Laptop', 0, 1920, 1080);                         // the operator's monitor (primary)
const pj = (id, x) => E(id, 'EPSON PJ', x);                       // the room's projector
const dell = (id, x) => E(id, 'DELL P2719H', x);                  // identical stage monitors
const where = (r, id) => r[id].state === 'display' ? r[id].displays.map(x => String(x.id)) : r[id].state;
// learn the displays, then (like the operator in the Display Manager) confirm the ones named
function setup(ds, confirmKeys = []) {
  let ids = learn([], ds, 1).identities;
  for (const k of confirmKeys) { const m = match(ids, ds); ids = confirm(ids, ds, k, m.byKey[k]); }
  return ids;
}
const place = (outs, ids, ds) => resolve(outs, ds, 1, match(ids, ds));

test('a sensitive output losing its assigned monitor: missing, never moved to another display', () => {
  const ds = [op, pj(2, 1920), dell(3, 3840)];
  const ids = setup(ds, ['d3']);
  const outs = [{ id: 'main', target: 'auto' }, { id: 'pastor', sensitive: true, target: { identity: 'd3' } }];
  assert.deepEqual(where(place(outs, ids, ds), 'pastor'), ['3']);
  const gone = [op, pj(2, 1920)];
  const r = place(outs, ids, gone);
  assert.equal(r.pastor.state, 'missing'); assert.deepEqual(where(r, 'main'), ['2'], 'the projector keeps the audience output');
  // its window, left full screen where the monitor was (or moved by Windows onto the projector), is exposed: hidden
  assert.equal(exposed({ bounds: pj(2, 1920).bounds, fullScreen: true, visible: true }, r.pastor, gone, 1, OP), true, 'moved onto the projector: hide');
  assert.equal(exposed({ bounds: dell(3, 3840).bounds, fullScreen: true, visible: true }, r.pastor, gone, 1, OP), true, 'on no display at all: hide');
  assert.equal(exposed({ bounds: op.bounds, fullScreen: true, visible: true }, r.pastor, gone, 1, OP), false, 'on the operator\'s own monitor: allowed');
  assert.equal(exposed({ bounds: pj(2, 1920).bounds, fullScreen: true, visible: false }, r.pastor, gone, 1, OP), false, 'already hidden');
  // where it goes instead: a window in the middle of the operator's monitor
  assert.equal(planAway({ bounds: pj(2, 1920).bounds, fullScreen: true }, gone, 1, OP).action, 'window');
  assert.equal(planAway({ bounds: { x: 480, y: 270, width: 960, height: 540 }, fullScreen: false }, gone, 1, OP).action, 'keep');
  // the monitor comes back: placed again
  assert.deepEqual(where(place(outs, ids, ds), 'pastor'), ['3']);
});

test('a sensitive Auto output meeting ambiguous or unconfirmed displays is never placed on them', () => {
  const ds = [op, dell(3, 1920), dell(4, 3840)];
  const ids = setup(ds);                                         // seen, never confirmed
  const outs = [{ id: 'fb1', sensitive: true, target: 'auto' }, { id: 'hall', target: 'auto' }];
  let r = place(outs, ids, ds);
  assert.equal(r.fb1.state, 'unconfirmed', 'a display only seen is not used for a private output');
  assert.deepEqual(where(r, 'hall'), ['3'], 'an audience output on Auto is placed as before');
  // the operator confirms the second Dell (d3; d1 is the operator's monitor): the private output goes there
  const ok = setup(ds, ['d3']);
  r = place(outs, ok, ds);
  assert.deepEqual([where(r, 'fb1'), where(r, 'hall')], [['4'], ['3']]);
  // both Dells rearranged in Windows (new positions): ambiguous; the private output is not guessed onto either
  const moved = [op, dell(13, 5760), dell(14, 7680)];
  r = resolve([{ id: 'fb1', sensitive: true, target: 'auto', autoPick: 'd3' }], moved, 1, match(ok, moved));
  assert.ok(['ambiguous', 'unconfirmed'].includes(r.fb1.state), r.fb1.state);
  // with no trusted display free and nothing else connected, a window (not an error)
  assert.equal(place([{ id: 'fb1', sensitive: true, target: 'auto' }], setup([op]), [op]).fb1.state, 'window');
});

test('an existing full-screen output losing its trusted assignment is hidden at once and moved to a window', () => {
  const ds = [op, dell(3, 1920), dell(4, 3840)];
  const ids = setup(ds, ['d1', 'd2']);
  const outs = [{ id: 'pastor', sensitive: true, target: { identity: 'd2' } }];
  const before = place(outs, ids, ds);
  const fs = { bounds: before.pastor.displays[0].bounds, fullScreen: true, visible: true };
  assert.equal(exposed(fs, before.pastor, ds, 1, OP), false, 'on its trusted display: stays');
  // Windows renumbers the identical monitors (a dock reconnects): same positions, new ids. Matched by position, but
  // no longer sure which physical monitor is which: the pastor's notes must not stay full screen on it
  const renum = [op, dell(30, 1920), dell(40, 3840)];
  const after = place(outs, ids, renum);
  assert.equal(after.pastor.state, 'unconfirmed');
  assert.equal(exposed({ bounds: renum[1].bounds, fullScreen: true, visible: true }, after.pastor, renum, 1, OP), true);
  // the operator confirms (Identify, "It is display 2"): placed again
  const re = confirm(learn(ids, renum, 2).identities, renum, 'd2', '40');
  assert.deepEqual(where(place(outs, re, renum), 'pastor'), ['40']);
});

test('identical monitors exchanging positions or connections: audience outputs follow by position, private ones wait', () => {
  const ds = [op, dell(3, 1920), dell(4, 3840)];
  const ids = setup(ds, ['d2', 'd3']);                           // d1 is the operator's monitor
  const outs = [{ id: 'stage', sensitive: true, target: { identity: 'd2' } }, { id: 'side', target: { identity: 'd3' } }];
  assert.deepEqual([where(place(outs, ids, ds), 'stage'), where(place(outs, ids, ds), 'side')], [['3'], ['4']]);
  // exchanged positions in Windows (same ids, swapped places)
  const swapped = [op, dell(4, 1920), dell(3, 3840)];
  let m = match(ids, swapped);
  assert.deepEqual([m.sure.d2, m.sure.d3], [false, false], 'neither is sure any more');
  let r = resolve(outs, swapped, 1, m);
  assert.equal(r.stage.state, 'unconfirmed', 'the private output waits'); assert.deepEqual(where(r, 'side'), ['3'], 'the audience output follows the position');
  // exchanged connections (cables swapped: each id now at the other's place, as Windows reports it)
  const cables = [op, dell(4, 1920), dell(3, 3840)];
  assert.equal(resolve(outs, cables, 1, match(ids, cables)).stage.state, 'unconfirmed');
  assert.equal(trustedKey(match(ids, cables), '4'), '', 'no trusted identity for that display');
  // learning does not make a guess sure: the next look still waits for the operator
  const relearned = learn(ids, swapped, 5).identities;
  assert.equal(resolve(outs, swapped, 1, match(relearned, swapped)).stage.state, 'unconfirmed');
  // one monitor that is not identical to anything is sure whatever its id
  const solo = setup([op, pj(2, 1920)], ['d2']);
  assert.equal(match(solo, [op, pj(99, 1920)]).sure.d2, true);
});

test('display groups modified or deleted during a service', () => {
  const ds = [op, dell(3, 1920), dell(4, 3840), pj(5, 5760)];
  const ids = setup(ds, ['d2', 'd3']);                           // the two Dells confirmed; the projector (d4) only seen
  const groups = { stage: ['d2', 'd3', 'd4'] };
  const outs = [{ id: 'conf', sensitive: true, target: { group: 'stage' } }, { id: 'aud', target: { group: 'stage' } }];
  let r = resolve(outs, ds, 1, match(ids, ds), groups);
  assert.deepEqual(where(r, 'conf'), ['3', '4'], 'a private output only on its group\'s trusted displays (the projector is left out)');
  assert.match(r.conf.reason, /left out/);
  assert.deepEqual(where(r, 'aud'), ['3', '4', '5'], 'an audience output on all of them');
  // the group changed during the service: only the projector left in it
  r = resolve(outs, ds, 1, match(ids, ds), { stage: ['d4'] });
  assert.equal(r.conf.state, 'unconfirmed'); assert.deepEqual(where(r, 'aud'), ['5']);
  // the group deleted (and its id still in an assignment): nothing shown anywhere from it
  r = resolve(outs, ds, 1, match(ids, ds), {});
  assert.deepEqual([r.conf.state, r.conf.reason], ['missing', 'its group no longer exists']);
  // what the Display Manager does when a group is deleted: private outputs to a window, audience ones to Auto
  // (display-manager.js fallback); placed with those targets, the private one is never on a display
  r = resolve([{ id: 'conf', sensitive: true, target: 'window' }, { id: 'aud', target: 'auto' }], ds, 1, match(ids, ds), {});
  assert.deepEqual([where(r, 'conf'), where(r, 'aud')], ['window', ['3']]);
  // an assignment to a display that is not known at all: missing, not a guess
  assert.equal(resolve([{ id: 'conf', sensitive: true, target: { identity: 'd99' } }], ds, 1, match(ids, ds)).conf.state, 'missing');
  // a 1.36 display number for a private output is used only when that display is trusted
  assert.equal(resolve([{ id: 'conf', sensitive: true, target: { display: '5' } }], ds, 1, match(ids, ds)).conf.state, 'unconfirmed');
  assert.deepEqual(where(resolve([{ id: 'conf', sensitive: true, target: { display: '4' } }], ds, 1, match(ids, ds)), 'conf'), ['4']);
});

test('displays.json from 1.37.0: displays already used stay confirmed; ones only seen do not; done once', () => {
  const raw = { format: 'sanctuarycue-displays', v: 1, identities: [{ key: 'd1', name: 'A', label: 'X', size: [1920, 1080], pos: [0, 0] },
    { key: 'd2', name: 'B', label: 'Y', size: [1920, 1080], pos: [1920, 0] }, { key: 'd3', name: 'C', label: 'Z', size: [1920, 1080], pos: [3840, 0] },
    { key: 'd4', name: 'D', label: 'W', size: [1920, 1080], pos: [5760, 0] }],
  assignments: { fb1: { identity: 'd1' } }, groups: [{ id: 'g1', name: 'G', members: ['d2'] }], autoPicks: { fb2: 'd3' } };
  const { data } = store.validate(raw);
  assert.deepEqual(data.identities.map(i => i.confirmed), [true, true, true, false]);
  assert.equal(data.trust, 1);
  data.identities[0].confirmed = false;
  assert.equal(store.migrateTrust(data), false, 'not again'); assert.equal(data.identities[0].confirmed, false);
  // odd values in the file are not trusted
  const odd = store.validate({ ...raw, trust: 1, identities: [{ key: 'd1', name: 'A', confirmed: 'yes', lastId: 'x<script>' }] }).data.identities[0];
  assert.deepEqual([odd.confirmed, odd.lastId], [false, '']);
});

test('the main process sends each output only its own private entry, and nothing to public outputs', () => {
  const entry = { notes: { text: 'Point 1', size: 100, page: 2 }, stageMsg: 'Wrap up', slideNotes: 'Speaker', nextNotes: '', pk: 'a:1' };
  assert.deepEqual(priv.entryFor('fb1', entry, null).notes, { text: 'Point 1', size: 100, page: 2 });
  for (const out of [{ kind: 'audience' }, { kind: 'stream' }, null, { kind: 'confidence', enabled: false }]) {
    assert.deepEqual(priv.entryFor('o1', entry, out), priv.EMPTY, JSON.stringify(out));
  }
  // even if the console asked for more, a confidence output gets only what its own switches allow
  assert.deepEqual([priv.entryFor('o1', entry, { kind: 'confidence', notes: false, stageMsg: false }).notes, priv.entryFor('o1', entry, { kind: 'confidence', notes: false, stageMsg: false }).stageMsg], [null, '']);
  assert.equal(priv.entryFor('o1', entry, { kind: 'confidence', notes: true }).notes.text, 'Point 1');
  assert.deepEqual(priv.entryFor('o1', 'junk', { kind: 'confidence' }), priv.EMPTY);
  assert.deepEqual(priv.allowedIds([{ id: 'a', kind: 'confidence' }, { id: 'b', kind: 'stream' }, { id: 'c', kind: 'audience' }, { id: 'd', kind: 'confidence', enabled: false }]), ['fb1', 'fb2', 'a']);
});

test('the load estimate counts every physical window: group copies, own processes, cameras, the Stream and Production windows', () => {
  const hd = { w: 1920, h: 1080 };
  const one = estimateLoad([{ id: 'o1', ...hd, video: true, own: true }]);
  const grouped = estimateLoad([{ id: 'o1', ...hd, video: true, own: true }, { id: 'o1', ...hd, video: true, own: true, copy: true }, { id: 'o1', ...hd, video: true, own: true, copy: true }]);
  assert.deepEqual([one.windows, grouped.windows, grouped.processes, grouped.memMB], [1, 3, 3, 360], 'a group on three displays is three windows');
  assert.deepEqual([grouped.perOutput.o1.windows, grouped.perOutput.o1.copies, grouped.perOutput.o1.sizes.length], [3, 2, 3]);
  const cam = estimateLoad([{ id: 'o2', ...hd, camera: true, own: true }]);
  assert.ok(cam.drawHd > one.drawHd && cam.memMB > one.memMB && cam.cameras === 1, 'a camera layer costs more than a video');
  const still = estimateLoad([{ id: 'o3', ...hd }]);
  assert.ok(still.drawHd < one.drawHd, 'a still screen costs less');
  const withExtras = estimateLoad([{ id: 'main', ...hd, video: true }, { id: 'stream', extra: true, w: 1280, h: 720, video: true }, { id: 'prod', extra: true, w: 1440, h: 900, video: true, camera: true }]);
  assert.equal(withExtras.windows, 3); assert.equal(withExtras.perOutput.stream, undefined, 'the Stream and Production windows count, but are not outputs');
  assert.equal(estimateLoad(Array.from({ length: 2 }, () => ({ w: 3840, h: 2160, video: true, own: true, copy: true }))).level, 'high', 'two 4K copies of one group output');
  assert.equal(estimateLoad(Array.from({ length: 3 }, () => ({ w: 3840, h: 2160, video: true, own: true, copy: true }))).level, 'over', 'three');
  assert.equal(estimateLoad(Array.from({ length: 21 }, () => ({ ...hd, own: true }))).level, 'over', 'many renderer processes');
});
