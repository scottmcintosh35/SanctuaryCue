// Outputs as data in the library (app/js/output/outputs.js) and how each is drawn (receivers.js screenState), 1.37.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const ctx = vm.createContext({ structuredClone, ASPECTS: { '16:9': 16 / 9, '16:10': 1.6, '4:3': 4 / 3 }, layUsesSlide: () => false });
const src = f => fs.readFileSync(new URL('../../app/js/' + f, import.meta.url), 'utf8');
vm.runInContext(src('output/outputs.js') + '\n' + src('output/stream-graphics.js') + '\n' + src('output/receivers.js') + `
;globalThis.O = {OUT_BUILTIN, OUT_PRESETS, OUT_MAX, outNormalize, outFromPreset, outDuplicate, outDelete, outClean, outRender, outSensitive, outUniqueName, outAspectOk, screenState, outPublicLive, outPrivatePayload, sameVideo, outScrub, OUT_MAX_DEPTH, slCovered, slLayoutState, slLayoutFor, slUnderLayout};`, ctx);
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

/* ---- 1.37.1: public payloads, and the documented precedence of each output's own settings ---- */
const PRIVATE = ['Point 1: private', 'Wrap up', 'Speaker: thank the band'];
const leaks = v => PRIVATE.filter(t => JSON.stringify(v).includes(t));
const P = (o = {}) => L({ slide: { text: '', notes: 'Speaker: thank the band', media: { id: 'm1' } }, next: { text: 'Verse 2', notes: 'Speaker: thank the band' }, pk: 'i1:3', ...o });

test('the live state every screen is sent carries no sermon notes, stage messages or speaker notes', () => {
  const pub = O.outPublicLive(P());
  assert.deepEqual(leaks(pub), [], 'nothing private in the public payload');
  assert.deepEqual([pub.notes, pub.stageMsg], [null, '']);
  assert.equal(pub.slide.media.id, 'm1', 'the rest of the slide is kept'); assert.equal(pub.next.text, 'Verse 2');
  // and what each kind of screen draws from it (the Output, Alternate, Stream, OBS, and the church's own outputs)
  for (const v of ['main', 'alt', 'stream', 'obs']) assert.deepEqual(leaks(O.screenState(pub, v)), [], v);
  for (const k of ['audience', 'stream']) assert.deepEqual(leaks(O.screenState(pub, 'custom', oc(k, { camera: 'main' }))), [], k);
  assert.deepEqual(leaks(O.screenState(O.outPublicLive(P({ privacy: { text: 'Back soon', bg: {}, theme: {} } })), 'custom', oc('stream'))), [], 'privacy screen');
  assert.deepEqual(leaks(O.outPublicLive(P({ slide: null, next: null }))), [], 'no slide');
});

test('the private part goes only to confidence outputs, and only what each one\'s switches allow', () => {
  const lib = [...O.outNormalize([]),
    O.outClean({ id: 'pastor1', name: 'Pastor', kind: 'confidence', fb: { notes: true } }),
    O.outClean({ id: 'choir1', name: 'Choir', kind: 'confidence', fb: { notes: false, stageMsg: false } }),
    O.outClean({ id: 'band1', name: 'Band', kind: 'confidence' }),
    O.outClean({ id: 'live1', name: 'Livestream', kind: 'stream' }), O.outClean({ id: 'hall1', name: 'Hall', kind: 'audience' }),
    O.outClean({ id: 'off1', name: 'Off', kind: 'confidence', enabled: false, fb: { notes: true } })];
  const r = plain(O.outPrivatePayload(P(), { foldback: {}, foldback2: { notes: false } }, lib));
  assert.deepEqual(Object.keys(r).sort(), ['band1', 'choir1', 'fb1', 'fb2', 'pastor1'], 'no entry for audience, livestream or switched-off outputs');
  assert.deepEqual([r.fb1.notes.text, r.fb1.stageMsg], ['Point 1: private', 'Wrap up'], 'the Foldback shows both, as before');
  assert.deepEqual([r.fb2.notes, r.fb2.stageMsg], [null, 'Wrap up'], 'Foldback 2 with notes switched off');
  assert.deepEqual([r.pastor1.notes.text, r.pastor1.stageMsg], ['Point 1: private', 'Wrap up']);
  assert.deepEqual([r.choir1.notes, r.choir1.stageMsg], [null, ''], 'the choir: neither');
  assert.deepEqual([r.band1.notes, r.band1.stageMsg], [null, 'Wrap up'], 'a confidence monitor: no sermon notes unless switched on');
  assert.deepEqual([r.pastor1.slideNotes, r.pastor1.pk], ['Speaker: thank the band', 'i1:3'], 'speaker notes for the slide they belong to');
});

test('precedence: custom size > output aspect > own item > live item; output theme > own item theme > live theme', () => {
  const own = { slide: { text: 'Lobby' }, theme: { id: 'ownTheme' }, bg: { kind: 'image' }, aspect: '4:3' };
  const lv = L({ aspect: '16:10' });
  const cases = [
    [{}, '16:10', 'main'], [{ aspect: '21:9' }, '21:9', 'main'], [{ aspect: '21:9', size: { w: 1280, h: 1024 } }, '1280:1024', 'main'],
    [{ themeId: 'blue', theme: { id: 'blue' } }, '16:10', 'blue'],
    [{ source: 'own', own }, '4:3', 'ownTheme'], [{ source: 'own', own, aspect: '16:9' }, '16:9', 'ownTheme'],
    [{ source: 'own', own, themeId: 'blue', theme: { id: 'blue' }, size: { w: 800, h: 600 } }, '800:600', 'blue'],
  ];
  for (const [x, aspect, theme] of cases) {
    const S = O.screenState(lv, 'custom', oc('audience', x));
    assert.deepEqual([S.aspect, S.theme.id], [aspect, theme], JSON.stringify(x));
  }
  // the built-in Alternate output keeps 1.36's rule (its own item's aspect wins)
  assert.equal(O.screenState(L({ screens: { alt: { aspect: '16:9' } }, altOwn: own }), 'alt').aspect, '4:3');
  // a livestream output: 16:9 unless it has its own shape, the Stream theme unless it has its own, and its privacy
  // screen at its own shape
  assert.deepEqual([O.screenState(lv, 'custom', oc('stream')).aspect, O.screenState(lv, 'custom', oc('stream')).theme.id], ['16:9', 'lower']);
  assert.equal(O.screenState(lv, 'custom', oc('stream', { size: { w: 1080, h: 1920 }, themeId: 't', theme: { id: 't' } })).theme.id, 't');
  const priv = { bg: { kind: 'color', color: '#000' }, text: 'Back soon', theme: { id: 'p' } };
  assert.equal(O.screenState(L({ privacy: priv }), 'custom', oc('stream', { size: { w: 1080, h: 1920 } })).aspect, '1080:1920', 'a portrait stream output keeps its shape under Privacy Lock');
  assert.equal(O.screenState(L({ privacy: priv }), 'custom', oc('stream')).aspect, '16:9');
});

test('layers: words, backgrounds, logo, alerts, timer and camera, each combination', () => {
  const layerKeys = ['slide', 'bg', 'logo', 'alerts', 'timer'];
  for (let mask = 0; mask < 32; mask++) for (const camera of ['none', 'main']) {
    const layers = Object.fromEntries(layerKeys.map((k, i) => [k, !!(mask & (1 << i))]));
    const S = O.screenState(L(), 'custom', oc('audience', { layers, camera }));
    const what = JSON.stringify({ layers, camera });
    assert.equal(!!S.clearText, !layers.slide, 'words ' + what);
    if (camera === 'main') assert.equal(S.bg.kind, 'camera', 'the camera layer is not turned off by Backgrounds off ' + what);
    else assert.equal(!!S.clearBg, !layers.bg, 'backgrounds ' + what);
    assert.equal(!!(S.logo && S.logo.show), layers.logo, 'logo ' + what);
    assert.equal(S.message, layers.alerts ? 'Car lights on' : '', 'alerts ' + what);
    assert.equal(S.timer.showOnOutput, layers.timer, 'timer ' + what);
    assert.equal(O.screenState(L({ black: true }), 'custom', oc('audience', { layers, camera })).black, true, 'black wins ' + what);
    assert.equal(O.screenState(L({ outputOff: true }), 'custom', oc('audience', { layers, camera })).black, true, 'Output off wins ' + what);
  }
  // an output theme's own background replaces the live background, unless Backgrounds is off
  const tb = { id: 'tb', bg: { kind: 'image', mediaId: 'themeBg' } };
  assert.equal(O.screenState(L(), 'custom', oc('audience', { themeId: 'tb', theme: tb })).bg.mediaId, 'themeBg');
  assert.equal(O.screenState(L(), 'custom', oc('audience', { themeId: 'tb', theme: tb, layers: { bg: false } })).clearBg, true);
});

test('words off also keeps the words out of a camera layout\'s slide box', () => {
  const keep = O.screenState; ctx.layUsesSlide = bg => bg && bg.kind === 'layout';
  try {
    const cams = { main: { layout: { id: 'lay1', boxes: [{ k: 'slide' }] } } };
    const on = keep(L({ cams }), 'custom', oc('audience', { camera: 'main' }));
    assert.equal(on.bg.slide.slide.text, 'Amazing grace', 'words on: in the layout box');
    const off = keep(L({ cams }), 'custom', oc('audience', { camera: 'main', layers: { slide: false } }));
    assert.equal(off.bg.slide.slide, null, 'words off: not in the layout box either');
  } finally { ctx.layUsesSlide = () => false; }
});

test('independent media: the Output\'s video controls reach an output only while it shows the same video', () => {
  const vid = { kind: 'video', mediaId: 'v' }, nc = (o = {}) => L({ cams: {}, ...o });
  assert.equal(O.sameVideo(O.screenState(nc(), 'main').bg, vid), true, 'the Output follows');
  assert.equal(O.sameVideo(O.screenState(nc(), 'custom', oc('audience')).bg, vid), true, 'an output showing the service\'s video follows');
  const tv = { id: 'tv', bg: { kind: 'video', mediaId: 'themeVideo' } };
  assert.equal(O.sameVideo(O.screenState(nc({ slide: { text: 'x' } }), 'custom', oc('audience', { themeId: 'tv', theme: tv })).bg, vid), false, 'its theme\'s own video plays on its own');
  const own = { slide: { text: 'Lobby' }, theme: {}, bg: { kind: 'video', mediaId: 'v' }, aspect: '' };
  // an own output is never driven by the Output's controls, even with the same file (receivers.js: !ownNow)
  assert.equal(!!O.screenState(L(), 'custom', oc('audience', { source: 'own', own, camera: 'none' })).slide, true);
  assert.equal(O.sameVideo(O.screenState(L(), 'custom', oc('audience', { camera: 'main' })).bg, vid), false, 'a camera layer is not a video');
});

// 1.37.2: nested presentation content. 1.37.1 filtered the live and next slide only; the Alternate output's own item
// and an output's own item (Lobby Announcements) carried the whole slide, PowerPoint speaker notes included.
test('public payloads never carry private notes in nested presentation content', () => {
  const SECRET = 'SECRET-SPEAKER-NOTE', MSG = 'SECRET-STAGE-MESSAGE', SERMON = 'SECRET-SERMON';
  const ppt = n => ({ label: 'Slide ' + n, text: '', notes: SECRET + n, adv: 0, media: { id: 'm' + n, type: 'image' }, speakerNotes: SECRET, futureField: { notes: SECRET } });
  const p = {
    slide: ppt(1), next: ppt(2), notes: { doc: SERMON, page: 0 }, stageMsg: MSG,
    altOwn: { slide: ppt(3), theme: {}, bg: { kind: 'image' }, title: 'Deck', index: 0, count: 3 },
    outs: { lobby: { name: 'Lobby', kind: 'audience', own: { slide: ppt(4), title: 'Deck' }, fb: null, layers: {} },
      conf: { name: 'Pastor', kind: 'confidence', fb: { notes: true, stageMsg: true, layout: 'notes' }, own: null } },
    cams: { layout: { slot: { notes: SECRET, privateNotes: SERMON } } }, prod: { st: { slideNotes: SECRET, nextNotes: SECRET } },
    plan: { title: 'Sermon', notes: SERMON }, screens: { foldback: { notes: true, stageMsg: false } },
  };
  const pub = O.outPublicLive(p), j = JSON.stringify(pub);
  for (const s of [SECRET, MSG, SERMON]) assert.ok(!j.includes(s), `no ${s} anywhere in ${j.slice(0, 400)}`);
  // what is drawn is kept
  assert.deepEqual(plain(pub.slide), { label: 'Slide 1', text: '', adv: 0, media: { id: 'm1', type: 'image' } });
  assert.deepEqual(plain(pub.altOwn.slide), { label: 'Slide 3', text: '', adv: 0, media: { id: 'm3', type: 'image' } });
  assert.deepEqual(plain(pub.outs.lobby.own.slide), { label: 'Slide 4', text: '', adv: 0, media: { id: 'm4', type: 'image' } });
  assert.equal(pub.altOwn.title, 'Deck'); assert.equal(pub.cams.layout.slot !== undefined, true);
  // switches named like private fields are settings, not content: kept
  assert.deepEqual(plain(pub.outs.conf.fb), { notes: true, stageMsg: true, layout: 'notes' });
  assert.deepEqual(plain(pub.screens.foldback), { notes: true, stageMsg: false });
  assert.equal(pub.notes, null); assert.equal(pub.stageMsg, '');
  // the private part is still there for the confidence monitors (sent through the main process)
  const priv = O.outPrivatePayload(p, {}, [{ id: 'conf', enabled: true, kind: 'confidence', fb: { notes: true } }]);
  assert.equal(priv.conf.slideNotes, SECRET + 1); assert.equal(priv.conf.stageMsg, MSG); assert.equal(priv.conf.notes.doc, SERMON);
  // every slide field the screens draw passes
  const full = { label: 'L', text: 't', text2: 't2', tr1: 'A', tr2: 'B', ref: 'John 3:16', foot: 'CCLI', chords: 'C G', blank: true, media: { id: 'x' }, yt: { vid: 'v' }, ytTitle: 'Y', cd: { mode: 'mins' }, adv: 3 };
  assert.deepEqual(plain(O.outPublicLive({ slide: full }).slide), full);
});

test('the Choir Monitor shows neither sermon notes nor stage messages, as documented; one saved before 1.37.2 is corrected once', () => {
  const lib = O.outNormalize(undefined);
  const c = O.outFromPreset('choir', lib);
  assert.equal(c.fb.notes, false); assert.equal(c.fb.stageMsg, false);
  const old = { ...plain(c), pv: undefined, fb: { ...plain(c.fb), stageMsg: true } };   // as 1.37.0 / 1.37.1 saved it
  const fixed = O.outClean(old);
  assert.equal(fixed.fb.stageMsg, false); assert.equal(fixed.pv, 2);
  // switched on again by the operator in 1.37.2: kept
  assert.equal(O.outClean({ ...fixed, fb: { ...fixed.fb, stageMsg: true } }).fb.stageMsg, true);
  const priv = O.outPrivatePayload({ stageMsg: 'Wrap up', notes: { doc: 'x' } }, {}, [{ ...c, enabled: true }]);
  assert.deepEqual([priv[c.id].stageMsg, priv[c.id].notes], ['', null], 'nothing private reaches it');
});

// 1.37.3: outScrub stopped at depth 12 and returned whatever was deeper unfiltered, so a note nested deep enough in a
// camera layout, a theme or anything a later version adds reached public screens. Deeper content is now dropped.
test('content nested too deep for the scrub, or containing itself, is dropped from public payloads', () => {
  const SECRET = 'SECRET-DEEP-NOTE';
  const nest = (n, leaf) => { let v = leaf; for (let i = 0; i < n; i++) v = { box: v }; return v; };
  // a private note far deeper than the limit: gone, and so is everything at that depth
  const deep = nest(40, { notes: SECRET, text: 'deep words' });
  const before = O.outScrub.dropped;
  const pub = O.outPublicLive({ slide: { text: 'Amazing grace' }, cams: { layout: deep } });
  const j = JSON.stringify(pub);
  assert.ok(!j.includes(SECRET), 'the deep note is not sent');
  assert.ok(!j.includes('deep words'), 'nothing past the limit is sent, private or not');
  assert.ok(O.outScrub.dropped > before, 'and it is counted');
  assert.equal(pub.slide.text, 'Amazing grace', 'the rest of the payload is kept');
  // just within the limit: scrubbed as usual and kept
  const ok = O.outScrub(nest(O.OUT_MAX_DEPTH - 1, { notes: SECRET, text: 'kept words' }));
  const k = JSON.stringify(ok);
  assert.ok(k.includes('kept words') && !k.includes(SECRET), 'within the limit: kept, its note removed');
  // a private note at every depth from 0 to past the limit: never sent
  for (let n = 0; n <= O.OUT_MAX_DEPTH + 4; n++) assert.ok(!JSON.stringify(O.outScrub(nest(n, { stageMsg: SECRET }))).includes(SECRET), 'depth ' + n);
  // arrays: what is too deep inside an entry is dropped (its shallow part stays), the other entries are kept
  const arr = O.outScrub({ list: [{ a: 1 }, nest(30, { notes: SECRET }), { b: 2 }] });
  assert.ok(!JSON.stringify(arr).includes(SECRET)); assert.deepEqual(plain(arr.list[0]), { a: 1 }); assert.deepEqual(plain(arr.list[2]), { b: 2 });
  // and an entry that is itself past the limit is left out of its list
  const inList = O.outScrub(nest(O.OUT_MAX_DEPTH - 1, { list: [{ c: 1 }, 'text'] }));
  assert.ok(!JSON.stringify(inList).includes('"c"') && JSON.stringify(inList).includes('"text"'), JSON.stringify(inList).slice(-60));
  // content that contains itself (a JSON payload never does; structured clone allows it): the loop is dropped
  const loop = { name: 'x', notes: SECRET }; loop.self = loop; loop.kids = [loop, { ok: true }];
  const l = O.outScrub(loop);
  assert.deepEqual(plain(l), { name: 'x', kids: [{ ok: true }] });
  // the same object twice side by side is not a loop: kept both times
  const shared = { text: 'shared' };
  assert.deepEqual(plain(O.outScrub({ a: shared, b: shared })), { a: { text: 'shared' }, b: { text: 'shared' } });
  // switches named like private fields stay at any kept depth
  assert.deepEqual(plain(O.outScrub(nest(5, { notes: true }))), plain(nest(5, { notes: true })));
});

test('1.38.1: Black and Output off cover every audience layout, own item included; livestream layouts keep Privacy Lock rules', () => {
  const live = { black: false, outputOff: false, logo: { show: false, mediaId: 'lg' }, bug: { show: false, mediaId: 'lg' }, screens: { alt: { showLogo: false } }, stream: { key: '#00ff00' }, timer: {} };
  const own = { kind: 'audience', own: { slide: { text: 'Lobby loop' }, bg: { kind: 'color', color: '#123' } }, layers: {} };
  const S = O.screenState({ ...live, black: true }, 'custom', own);
  assert.equal(S.black, false, 'the standard rendering of an own-item output is unchanged');
  assert.equal(O.slCovered(S, { ...live, black: true }, false), true, 'its layout is covered by the global Black');
  assert.equal(O.slCovered(S, { ...live, outputOff: true }, false), true);
  assert.equal(O.slCovered({}, live, false), false);
  assert.equal(O.slCovered({ black: true }, live, false), true, 'a camera’s black');
  assert.equal(O.slCovered({}, { ...live, black: true }, true), false, 'a livestream layout stays on Black (its words go)');
  assert.equal(O.slCovered({}, { ...live, outputOff: true }, true), true);
  // the Logo layer
  assert.equal(O.slLayoutState({}, live, 'custom', { layers: { logo: false } }).brand, null);
  assert.equal(plain(O.slLayoutState({}, live, 'custom', own).brand).logo.mediaId, 'lg');
  assert.equal(O.slLayoutState({}, live, 'alt', null).brand, null, 'the Alternate output’s Show logo off');
  assert.equal(plain(O.slLayoutState({}, live, 'main', null).brand).bug.mediaId, 'lg');
});

test('1.38.1: Privacy Lock: the livestream output’s state is the privacy screen, nothing of the room', () => {
  const live = { privacy: { text: 'We’ll be right back', bg: { kind: 'color', color: '#000' }, theme: {} }, slide: { text: 'SECRET WORDS' }, message: 'CAR', stream: { key: '#0f0' }, lt: { l1: 'X' } };
  const S = O.screenState(live, 'custom', { kind: 'stream', layers: {} });
  assert.equal(S.slide.text, 'We’ll be right back'); assert.ok(!/SECRET|CAR/.test(JSON.stringify(S)));
});

test('1.38.2: livestream outputs allow a layout to show the live timer; the stream stage itself still never draws it; Output off and Privacy Lock withhold it', () => {
  for (const [S, what] of [[O.screenState(L(), 'stream'), 'Stream window'], [O.screenState(L(), 'obs'), 'OBS page'], [O.screenState(L(), 'custom', oc('stream')), 'a livestream output']]) {
    assert.equal(S.timer.showOnOutput, false, what + ': its own stage draws no timer, as before');
    assert.equal(S.timer.onStream, true, what + ': a layout countdown that asks for it may show it');
  }
  assert.ok(!O.screenState(L({ outputOff: true }), 'custom', oc('stream')).timer.onStream, 'Output off');
  assert.ok(!O.screenState(L({ privacy: { text: 'Back soon', bg: {}, theme: {} } }), 'custom', oc('stream')).timer.onStream, 'Privacy Lock');
  assert.ok(!O.screenState(L(), 'custom', oc('audience')).timer.onStream, 'not on audience outputs');
  assert.equal(O.slUnderLayout(O.screenState(L(), 'stream'), { background: { kind: 'none' } }, true).timer.showOnOutput, false, 'under a layout the stage draws no timer');
});

test('Full service: the Stream window shows the room’s picture; Privacy, Output off and a camera win; the OBS page and livestream outputs are unchanged', () => {
  const full = (o = {}) => { const l = L(o); return { ...l, cams: {}, aspect: '4:3', notes: { text: 'NOTES' }, stageMsg: 'STAGE', vid: { muted: false, paused: true }, bg: { kind: 'video', mediaId: 'v' }, logo: { show: true, text: 'Church' },
    slide: { text: 'Words', foot: 'CCLI', vis: { canvas: {} } }, stream: { ...l.stream, full: true }, ...o }; };
  const off = o => { const l = full(o); return { ...l, stream: { ...l.stream, full: false } }; };
  const S = plain(O.screenState(full(), 'stream')), room = plain(O.screenState(full(), 'main'));
  for (const k of ['slide', 'theme', 'bg', 'logo', 'bug', 'timer', 'aspect', 'message', 'lt', 'black', 'clearText', 'clearBg']) assert.deepEqual(S[k], room[k], 'as the room: ' + k);
  assert.deepEqual([S.vid.muted, S.vid.paused], [true, true], 'silent, but paused with the Output'); assert.ok(!/NOTES|STAGE/.test(JSON.stringify(S)), 'nothing private');
  assert.equal(O.screenState(full({ black: true }), 'stream').black, true, 'Black');
  const o = plain(O.screenState(full({ outputOff: true }), 'stream'));
  assert.equal(o.black, true); assert.ok(!o.slide && !o.bg && !o.message && !o.lt, 'Output off: black, nothing of the service');
  const p = plain(O.screenState(full({ privacy: { text: 'Back soon', bg: { kind: 'color', color: '#000' }, theme: {} } }), 'stream'));
  assert.equal(p.slide.text, 'Back soon'); assert.ok(!/Words|CCLI|Church/.test(JSON.stringify(p)), 'Privacy covers it');
  for (const c of [{ dev: { id: 'c1' } }, { layout: { boxes: [] } }, { black: true }])
    assert.deepEqual(plain(O.screenState(full({ cams: { stream: c } }), 'stream')), { ...plain(O.screenState(off({ cams: { stream: c } }), 'stream')), stream: plain(full().stream) }, 'a camera choice draws as before: ' + JSON.stringify(c));
  assert.equal(O.screenState(full({ cams: { main: { dev: { id: 'c1' } } } }), 'stream').bg.kind, 'video', 'the Output’s camera is not the stream’s');
  for (const [v, c] of [['obs'], ['custom', oc('stream')], ['main'], ['alt']]) { const a = plain(O.screenState(full(), v, c)), b = plain(O.screenState(off(), v, c)); delete a.stream; delete b.stream; assert.deepEqual(a, b, v + ' unchanged'); }
});
