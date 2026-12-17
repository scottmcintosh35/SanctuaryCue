// Outputs as data in the library (app/js/output/outputs.js) and how each is drawn (receivers.js screenState), 1.37.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const ctx = vm.createContext({ structuredClone, ASPECTS: { '16:9': 16 / 9, '16:10': 1.6, '4:3': 4 / 3 }, layUsesSlide: () => false });
const src = f => fs.readFileSync(new URL('../../app/js/' + f, import.meta.url), 'utf8');
vm.runInContext(src('output/outputs.js') + '\n' + src('output/receivers.js') + `
;globalThis.O = {OUT_BUILTIN, OUT_PRESETS, OUT_MAX, outNormalize, outFromPreset, outDuplicate, outDelete, outClean, outRender, outSensitive, outUniqueName, outAspectOk, screenState};`, ctx);
const O = ctx.O;
const plain = v => JSON.parse(JSON.stringify(v));
const screens = { output: { aspect: '4:3' }, alt: { aspect: '16:9', themeId: 'blue', showBg: false, showAlerts: true, showLogo: true, showTimer: false },
  foldback: { layout: 'custom', scale: 120, boxes: [{ k: 'notes', x: 1, y: 1, w: 50, h: 50 }] }, foldback2: { layout: 'current', notes: false } };

test('a library from 1.36 gets the four screens as built-in outputs; run twice, the same', () => {
  const once = O.outNormalize(undefined);
  assert.deepEqual(plain(once), [{ id: 'main', builtin: true, name: 'Output' }, { id: 'alt', builtin: true, name: 'Alternate output' },
    { id: 'fb1', builtin: true, name: 'Foldback' }, { id: 'fb2', builtin: true, name: 'Foldback 2' }]);
  assert.deepEqual(plain(O.outNormalize(once)), plain(once));
  const mine = O.outFromPreset('nursery', once);
  const lib = O.outNormalize([...once, mine]);
  assert.deepEqual(plain(O.outNormalize(plain(lib))), plain(lib), 'with an output of its own, still the same the second time');
});

test('the ten presets, each a working output of the right kind', () => {
  const want = { sanctuary: 'audience', altAudience: 'audience', choir: 'confidence', pastor: 'confidence', confidence: 'confidence', livestream: 'stream',
    nursery: 'audience', overflow: 'audience', fellowship: 'audience', lobby: 'audience' };
  assert.deepEqual(Object.keys(O.OUT_PRESETS), Object.keys(want));
  let list = O.outNormalize([]);
  for (const [k, kind] of Object.entries(want)) {
    const o = O.outFromPreset(k, list, [{ k: 'notes', x: 0, y: 0, w: 50, h: 50 }]); list = [...list, o];
    assert.equal(o.kind, kind, k); assert.equal(o.preset, k); assert.match(o.id, /^o[a-z0-9]+$/);
    assert.deepEqual(plain(O.outClean(o)), plain(o), `${k} is already clean`);
  }
  const by = k => list.find(o => o.preset === k);
  assert.equal(by('choir').fb.notes, false, 'the choir never sees the sermon notes');
  assert.equal(by('pastor').fb.notes, true); assert.equal(by('pastor').fb.layout, 'custom'); assert.equal(by('pastor').fb.boxes.length, 1);
  assert.equal(by('nursery').layers.slide, false); assert.equal(by('lobby').source, 'own');
  assert.ok(O.outSensitive(by('livestream')) && O.outSensitive(by('choir')) && !O.outSensitive(by('overflow')));
});

test('create, duplicate, rename and delete; names stay unique; built-in outputs cannot be deleted', () => {
  let list = O.outNormalize([]);
  const a = O.outFromPreset('overflow', list); list = [...list, a];
  const b = O.outFromPreset('overflow', list); list = [...list, b];
  assert.equal(b.name, 'Overflow Room 2');
  const c = O.outDuplicate(list, a.id); list = [...list, c];
  assert.equal(c.name, 'Overflow Room copy'); assert.notEqual(c.id, a.id); assert.equal(c.kind, 'audience');
  const fbCopy = O.outDuplicate(list, 'fb1', screens);
  assert.equal(fbCopy.kind, 'confidence'); assert.equal(fbCopy.fb.scale, 120); assert.equal(fbCopy.fb.notes, true, 'Foldback shows notes, so its copy does');
  assert.equal(fbCopy.builtin, undefined);
  const altCopy = O.outDuplicate(list, 'alt', screens);
  assert.deepEqual([altCopy.themeId, altCopy.layers.bg, altCopy.layers.timer], ['blue', false, false]);
  assert.equal(O.outDelete(list, 'main'), list, 'the Output stays');
  assert.equal(O.outDelete(list, a.id).length, list.length - 1);
  assert.equal(O.outUniqueName('output', list, 'x'), 'output 2', 'case does not make a name different');
});

test('everything read from a library is checked: ids, names, sizes, aspect ratios, layers, limits', () => {
  const bad = [{ id: 'main', name: 'Projector' }, { id: '../x', kind: 'audience' }, { id: 'o1', name: 'A\u0000'.repeat(50), kind: 'hologram', aspect: '99:1', size: { w: 99999, h: 10 },
    layers: { slide: 'yes', bg: false }, camera: 'everything', fb: { layout: 'spiral', scale: 9000, boxes: [{ k: 'notes', x: -5, y: 500, w: 0, h: 50, fs: 1 }, { k: '<b>' }] },
    source: 'web', onMissing: 'explode', builtin: true },
  { id: 'o1', name: 'duplicate id' }, { id: 'o2', name: 'Projector' }, ...Array.from({ length: 80 }, (_, i) => ({ id: 'z' + i, name: 'Many' }))];
  const out = O.outNormalize(bad);
  assert.equal(out[0].name, 'Projector', 'a built-in output keeps the name the church gave it');
  const o1 = out.find(o => o.id === 'o1');
  assert.ok(o1.name.length <= 40 && o1.name.startsWith('A A')); assert.equal(o1.kind, 'audience'); assert.equal(o1.aspect, ''); assert.equal(o1.size, null);
  assert.deepEqual(plain(o1.layers), { slide: true, bg: false, logo: true, alerts: true, timer: true });
  assert.deepEqual([o1.camera, o1.fb.layout, o1.fb.scale, o1.source, o1.onMissing, o1.builtin], ['none', 'current-next', 200, 'live', 'window', undefined]);
  assert.deepEqual(plain(o1.fb.boxes), [{ k: 'notes', x: 0, y: 100, w: 5, h: 50, fs: 40 }]);
  assert.equal(out.filter(o => o.id === 'o1').length, 1);
  assert.equal(out.find(o => o.id === 'o2').name, 'Projector 2');
  assert.equal(out.length, 4 + O.OUT_MAX, 'a damaged library cannot ask for thousands of windows');
  assert.ok(O.outAspectOk('21:9') && O.outAspectOk('16:10') && !O.outAspectOk('1:0') && !O.outAspectOk('21/9'));
});

const L = (o = {}) => ({ slide: { text: 'Amazing grace' }, theme: { id: 'main' }, bg: { kind: 'video', mediaId: 'v' }, aspect: '16:9', message: 'Car lights on', ticker: null, lt: null,
  timer: { showOnOutput: true }, logo: { show: true }, bug: { show: true }, screens: { alt: {} }, stream: { key: '#00b140', theme: { id: 'lower' } }, transition: 400,
  notes: { text: 'Point 1: private', page: 0 }, stageMsg: 'Wrap up', cams: { main: { dev: { id: 'cam1' } }, stream: { dev: { id: 'cam2' } } }, ...o });
const oc = (kind, x = {}) => O.outRender(O.outClean({ id: 'o9', name: 'Test', kind, ...x }), x.theme, x.own);

test('an audience output: its own theme, aspect ratio, custom size, layers and camera', () => {
  const S = O.screenState(L(), 'custom', oc('audience', { themeId: 'blue', theme: { id: 'blue' }, aspect: '21:9', layers: { logo: false, alerts: false, timer: false }, camera: 'main' }));
  assert.deepEqual([S.theme.id, S.aspect, S.message, S.timer.showOnOutput, plain(S.logo)], ['blue', '21:9', '', false, {}]);
  assert.equal(S.bg.kind, 'camera', 'its camera layer follows the Output\'s camera');
  const sized = O.screenState(L(), 'custom', oc('audience', { size: { w: 1280, h: 1024 } }));
  assert.equal(sized.aspect, '1280:1024', 'a custom size draws at its own shape');
  const nursery = O.screenState(L(), 'custom', oc('audience', { layers: { slide: false }, camera: 'none' }));
  assert.equal(nursery.clearText, true); assert.equal(nursery.message, 'Car lights on'); assert.equal(nursery.bg.kind, 'video');
  assert.equal(O.screenState(L({ outputOff: true }), 'custom', oc('audience')).black, true, 'Output OFF blanks it like the Output');
  assert.equal(O.screenState(L(), 'custom', null).black, true, 'switched off or deleted: black');
});

test('independent content: an output showing its own item while the Output shows the service', () => {
  const own = { slide: { text: 'Coffee after the service' }, theme: { id: 'lobby' }, bg: { kind: 'image' }, aspect: '' };
  const S = O.screenState(L(), 'custom', oc('audience', { source: 'own', own }));
  assert.equal(S.slide.text, 'Coffee after the service'); assert.equal(S.theme.id, 'lobby');
  assert.equal(O.screenState(L(), 'main').slide.text, 'Amazing grace');
});

test('privacy: Privacy Lock covers every livestream output; the room\'s outputs carry on', () => {
  const priv = { bg: { kind: 'color', color: '#000' }, text: 'We will be back shortly', theme: { id: 'p' } };
  const stream = O.screenState(L({ privacy: priv }), 'custom', oc('stream', { camera: 'stream' }));
  assert.equal(stream.slide.text, 'We will be back shortly'); assert.equal(stream.bg.kind, 'color');
  assert.equal(JSON.stringify(stream).includes('cam2'), false, 'no camera behind the privacy screen');
  const room = O.screenState(L({ privacy: priv }), 'custom', oc('audience'));
  assert.equal(room.slide.text, 'Amazing grace');
  const live = O.screenState(L(), 'custom', oc('stream', { camera: 'stream' }));
  assert.equal(live.bg.kind, 'camera'); assert.equal(live.theme.id, 'lower', 'the stream\'s look by default');
});

test('audience and livestream outputs never carry sermon notes or stage messages to the screen', () => {
  for (const k of ['audience', 'stream']) {
    const S = O.screenState(L(), 'custom', oc(k));
    // the stage draws slide, background, alerts, ticker, lower third, timer, logo and bug: never notes or stageMsg
    assert.deepEqual([S.notes, S.stageMsg], [null, ''], k);
    assert.equal(JSON.stringify(S).includes('private'), false, k);
    assert.equal(S.slide && S.slide.text, 'Amazing grace');
  }
  const r = O.outRender(O.outClean({ id: 'o5', name: 'Choir', kind: 'confidence', fb: { notes: false, stageMsg: false } }));
  assert.deepEqual([r.fb.notes, r.fb.stageMsg], [false, false]);
  assert.equal(O.outRender(O.outClean({ id: 'o6', name: 'Hall', kind: 'audience' })).fb, null, 'an audience output has no confidence settings at all');
});
