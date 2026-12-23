// The livestream's own graphics (app/js/output/stream-graphics.js) and what they do to each picture (receivers.js), 1.41.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const ctx = vm.createContext({ structuredClone, ASPECTS: { '16:9': 16 / 9 }, layUsesSlide: () => false, live: {}, setInterval() {} });
const src = f => fs.readFileSync(new URL('../../app/js/' + f, import.meta.url), 'utf8');
vm.runInContext(src('output/outputs.js') + src('output/stream-graphics.js') + src('integrations/obs-rules.js') + src('output/receivers.js')
  + ';globalThis.T = {sgClean, sgCleanSpeakers, sgCleanPresets, sgRefParts, sgApply, sgCovers, screenState, screenBase, outPublicLive, obsClean, obsRuleScene, ltCuesClean, ltCuesDue}', ctx);
const T = ctx.T, plain = v => JSON.parse(JSON.stringify(v));
const priv = { text: 'Back soon', bg: { kind: 'color', color: '#111111' }, theme: {} };
const L = (o = {}) => ({ transition: 400, aspect: '16:9', slide: { text: 'Amazing grace', ref: 'John 3:16 (KJV)' }, theme: { id: 'room' }, bg: { kind: 'image', mediaId: 'bg1' }, message: 'CAR 42', ticker: { text: 'NEWS' }, lt: { l1: 'ROOM NAME', l2: '', n: 1 }, black: false, clearText: false,
  timer: { showOnOutput: true }, logo: { show: false }, bug: { show: false }, screens: { output: {}, alt: {} }, stream: { key: '#00b140', theme: { id: 'lower' } }, cams: {}, outputOff: false, privacy: null, outs: {}, ...o, sg: { ...sg0, ...(o.sg || {}) } });
const sg0 = { words: true, roomLt: true, alerts: true, ticker: true, trMs: 550, black: false, screen: null, lt: null, ref: null, brand: null };
const own = { kind: 'stream', layers: {}, camera: 'none' }, screen = { id: 'standby', bg: { kind: 'color', color: '#222222' }, slide: { text: 'Please wait' }, theme: { id: 't' } };
const STREAMS = [['stream'], ['obs'], ['custom', own]], ROOM = [['main'], ['alt'], ['custom', { kind: 'audience', layers: {}, camera: 'none' }]];

test('nothing chosen: every livestream picture is what it was before 1.41', () => {
  for (const [v, oc] of STREAMS) { const a = plain(T.screenState(L(), v, oc)), b = plain(T.screenBase(L(), v, oc)); assert.equal(a.lt.l1, 'ROOM NAME'); assert.deepEqual(a.sgDraw, { ref: null, brand: null, ms: 550 }); delete a.sg; delete b.sg; delete a.sgDraw; delete a.ltMs; assert.deepEqual(a, b, v); }
});

test('the room’s screens never change, whatever the livestream shows', () => {
  const sg = { black: true, screen, lt: { l1: 'S' }, brand: { text: 'B' }, ref: { l1: 'R' }, words: false, alerts: false };
  for (const [v, oc] of ROOM) { const a = plain(T.screenState(L({ sg }), v, oc)), b = plain(T.screenState(L(), v, oc)); assert.ok(!a.sg && !a.sgDraw, v + ': no livestream graphics in the room’s picture'); assert.deepEqual(a, b, v); assert.equal(a.slide.text, 'Amazing grace'); }
});

test('which wins: privacy, then black, then a livestream screen, then the service', () => {
  for (const [v, oc] of STREAMS) {
    const all = { black: true, screen, lt: { l1: 'SPEAKER' }, brand: { text: 'BRAND' }, ref: { l1: 'REF' } };
    const p = JSON.stringify(T.screenState(L({ privacy: priv, sg: all }), v, oc)); assert.ok(!/SPEAKER|BRAND|"REF"|Please wait|Amazing|CAR|NEWS/.test(p), v + ': privacy: ' + p);
    const b = T.screenState(L({ sg: all }), v, oc); assert.equal(b.black, true); assert.equal(b.transition, 0, 'at once'); assert.equal(b.slide, null); assert.ok(!/SPEAKER|BRAND|Please wait|Amazing|CAR|NEWS/.test(JSON.stringify(b)), v + ': black');
    const s = T.screenState(L({ sg: { ...all, black: false } }), v, oc); assert.equal(s.slide.text, 'Please wait'); assert.ok(!/SPEAKER|BRAND|Amazing|CAR|NEWS|ROOM NAME/.test(JSON.stringify(s)), v + ': screen');
    assert.equal(T.screenState(L({ outputOff: true, sg: { screen } }), v, oc).slide.text, 'Please wait', 'a livestream screen also while Output is off');
  }
  assert.equal(T.sgCovers(L({ sg: { black: true } })), true); assert.equal(T.sgCovers(L({ sg: { screen } })), true); assert.equal(T.sgCovers(L()), false); assert.equal(T.sgCovers(L({ privacy: priv, sg: { black: true } })), false, 'privacy has its own path');
});

test('lower thirds, alerts, ticker and words on the livestream each have a switch', () => {
  for (const [v, oc] of STREAMS) {
    const S = o => T.screenState(L({ sg: o }), v, oc);
    assert.equal(S({ lt: { l1: 'SPEAKER' } }).lt.l1, 'SPEAKER', 'its own wins'); assert.equal(S({ roomLt: false }).lt, null); assert.equal(S({ roomLt: false, lt: { l1: 'SPEAKER' } }).lt.l1, 'SPEAKER');
    assert.equal(S({ alerts: false }).message, ''); assert.equal(S({ ticker: false }).ticker, null); assert.equal(S({ words: false }).slide, null);
    assert.equal(S({ trMs: 1200 }).ltMs, 1200);
  }
  const full = T.screenState(L({ stream: { key: '#0f0', theme: {}, full: true }, sg: { words: false } }), 'stream'); assert.equal(full.slide.text, 'Amazing grace', 'the full service is whole');
});

test('Output off and a camera faded to black take the graphics away, except the livestream’s own lower third while Output is off', () => {
  const sg = { lt: { l1: 'SPEAKER' }, brand: { text: 'BRAND' }, ref: { l1: 'REF' } };
  const off = T.screenState(L({ outputOff: true, sg }), 'stream'); assert.equal(off.sgDraw, null); assert.equal(off.lt.l1, 'SPEAKER');
  const dark = T.screenState(L({ cams: { stream: { black: true } }, sg }), 'stream'); assert.equal(dark.sgDraw, null); assert.equal(dark.lt, null);
  assert.equal(T.screenState(L({ black: true, sg }), 'stream').sgDraw.ref, null, 'the reference goes with the words'); assert.equal(T.screenState(L({ clearText: true, sg }), 'stream').sgDraw.brand.text, 'BRAND');
});

test('the OBS page: full service only when chosen, see-through again when a camera is on the livestream', () => {
  const f = T.screenState(L({ obsFull: true }), 'obs'); assert.equal(f.bg.mediaId, 'bg1'); assert.equal(f.vid.muted, true);
  assert.equal(T.screenState(L({ obsFull: true, camOn: true }), 'obs').bg.color, 'transparent'); assert.equal(T.screenState(L(), 'obs').bg.color, 'transparent');
  const off = T.screenState(L({ obsFull: true, outputOff: true }), 'obs'); assert.equal(off.black, true); assert.ok(!JSON.stringify(off).includes('bg1'));
  const p = T.screenState(L({ obsFull: true, privacy: priv }), 'obs'); assert.ok(!JSON.stringify(p).includes('bg1'), 'privacy'); assert.equal(p.slide.text, 'Back soon', 'the full page shows the privacy screen, not a hole'); assert.equal(T.screenState(L({ privacy: {} }), 'obs').slide, null, 'the see-through one shows nothing');
});

test('the settings: whatever is in the file, only known fields with sane values come out; clean twice is the same', () => {
  const bad = { words: 'no', trMs: 1e9, lt: { look: 'x"><script>', accent: 'red', dark: -5, font: 'A\u0000B' }, ref: { pos: 'zz', secs: -1 }, brand: { mediaId: '../../etc', size: 9999, text: 'x'.repeat(500), evil: 1 }, screens: { standby: { text: 5, color: 'url(x)', mediaId: 'ok1', cd: 'x' }, bogus: {} }, extra: { a: 1 } };
  const c = plain(T.sgClean(bad)); assert.deepEqual(plain(T.sgClean(c)), c);
  assert.equal(c.trMs, 3000); assert.deepEqual([c.lt.look, c.lt.accent, c.lt.dark, c.lt.font], ['band', '#d9a441', 0, 'AB']); assert.deepEqual([c.ref.pos, c.ref.secs, c.brand.mediaId, c.brand.size, c.brand.text.length], ['tl', 0, '', 300, 80]);
  assert.deepEqual([c.screens.standby.text, c.screens.standby.color, c.screens.standby.mediaId, c.screens.standby.cd], ['', '#10131a', 'ok1', '']); assert.ok(!('extra' in c) && !('bogus' in c.screens) && !('evil' in c.brand));
  for (const x of [null, [], 'x', 5, undefined]) assert.equal(T.sgClean(x).words, true);
  const d = plain(T.sgClean({})); assert.equal(d.screens.standby.text, 'We’ll be right back'); assert.equal(d.screens.standby.mute, true); assert.equal(d.screens.pre.mute, false);
  assert.deepEqual(plain(T.sgCleanSpeakers([{ id: 'a', name: ' Sam ', title: '' }, { id: 'a', name: 'twice' }, { id: 'b' }, null, { id: '<', name: 'x' }])), [{ id: 'a', name: 'Sam', title: '' }]);
  const p = plain(T.sgCleanPresets([{ id: 'p', name: 'Sunday', data: { streamFull: true, streamKey: '#123456', streamThemeId: 'lower', sg: {}, password: 'SECRET', 'sanctuary-obs-pw': 'SECRET' } }])); assert.equal(p.length, 1); assert.ok(!JSON.stringify(p).includes('SECRET'), 'nothing unknown is kept'); assert.deepEqual(plain(T.sgCleanPresets(p)), p);
});

test('a Scripture reference splits into the passage and its translation', () => {
  assert.deepEqual(plain(T.sgRefParts('John 3:16 (KJV)')), { l1: 'John 3:16', l2: 'KJV' }); assert.deepEqual(plain(T.sgRefParts('Psalm 23')), { l1: 'Psalm 23', l2: '' }); assert.deepEqual(plain(T.sgRefParts('1 John 1:9 (KJV · ASV)')), { l1: '1 John 1:9', l2: 'KJV · ASV' }); assert.deepEqual(plain(T.sgRefParts(null)), { l1: '', l2: '' });
});

test('OBS scenes by kind of item: its own, else the general rule', () => {
  const r = { video: 'V', other: 'O', clear: 'C', type: { scripture: 'S', image: 'I' } }, s = (it, sl) => T.obsRuleScene(r, it, sl);
  assert.deepEqual([s(null), s({ type: 'song' }), s({ type: 'scripture' }), s({ type: 'youtube' }), s({ type: 'media' }, { media: { type: 'video' } }), s({ type: 'media' }, { media: { type: 'image' } }), s({ type: 'playlist' }, { media: { type: 'video' } }), s({ type: 'presentation' }, { media: { type: 'video', deck: true } })], ['C', 'O', 'S', 'V', 'V', 'I', 'V', 'O']);
  assert.equal(T.obsRuleScene(undefined, { type: 'song' }), ''); assert.equal(T.obsRuleScene({ ...r, type: { video: 'VV' } }, { type: 'youtube' }), 'VV');
});

test('OBS settings: checked, a 1.40 library keeps its rules, a password never gets in', () => {
  const old = { on: true, url: 'ws://127.0.0.1:4455', rules: { video: 'V', other: 'M', clear: '' } }; assert.deepEqual(plain(T.obsClean(old)), old);
  const c = plain(T.obsClean({ ...old, password: 'SECRET', pw: 'SECRET', url: 'javascript:alert(1)', presets: [{ id: 'a', name: 'Sunday', rules: { other: 'X', type: { song: 'Y', nope: 'Z' } } }, { id: 'a' }, { id: '"' }], preset: 'a', auto: 'preview', resync: false }));
  assert.ok(!JSON.stringify(c).includes('SECRET')); assert.equal(c.url, 'ws://127.0.0.1:4455'); assert.equal(c.presets.length, 1); assert.deepEqual(c.presets[0].rules, { video: '', other: 'X', clear: '', type: { song: 'Y' } }); assert.deepEqual([c.preset, c.auto, c.resync], ['a', 'preview', false]); assert.deepEqual(plain(T.obsClean(c)), c);
  assert.equal(T.obsClean('x'), undefined);
});

test('timed lower thirds: once each time, not for another item, not long after', () => {
  const cues = plain(T.ltCuesClean([{ id: 'c1', on: 'item', itemId: 'i1', after: 5, l1: 'Sam', secs: 8 }, { id: 'c2', on: 'clock', time: '10:30', to: 'all', l1: 'Welcome' }, { id: 'c3', on: 'clock', time: '99:99', l1: 'x' }, { id: 'c4', l1: '', l2: '' }]));
  assert.equal(cues.length, 3); const t = new Date(2026, 5, 7, 10, 29, 0).getTime(), done = new Set(), due = (now, itemId, itemSince) => Array.from(T.ltCuesDue(cues, { now, itemId, itemSince }, done), ([c, k]) => { done.add(k); return c.id; });
  assert.deepEqual(due(t + 4000, 'i1', t), []); assert.deepEqual(due(t + 5000, 'i1', t), ['c1']); assert.deepEqual(due(t + 6000, 'i1', t), [], 'once'); assert.deepEqual(due(t + 9000, 'i2', t), []);
  assert.deepEqual(due(t + 60000, 'i2', t), ['c2']); assert.deepEqual(due(t + 90000, 'i2', t), []); assert.deepEqual(due(t + 200000, 'i1', t + 194000), ['c1'], 'again when the item starts again'); assert.deepEqual(due(t + 900000, 'i1', t + 400000), [], 'too late');
});
