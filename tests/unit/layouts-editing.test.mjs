// Screen layouts (1.38): bindings (and their privacy rules), auto-fit, geometry (snap, guides, align, distribute,
// resize, rotate, coordinates, aspect), z-order, groups, and the designer's undo / redo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const ctx = vm.createContext({ structuredClone, Date, Math, JSON });
const src = f => fs.readFileSync(new URL('../../app/js/' + f, import.meta.url), 'utf8');
vm.runInContext(['core/validate.js', 'layouts/model.js', 'layouts/bindings.js', 'layouts/geometry.js', 'layouts/history.js'].map(src).join('\n') + `
;globalThis.G = {slBind, slFitSize, slSnap, slBounds, slGuides, slAlign, slDistribute, slResize, slAngle, slToCanvas, slToScreen, slFitZoom, slZoomAt, slZorder, slMoveTo, slGroup, slUngroup, slExpandGroups, slHistory, slCleanEl};`, ctx);
const G = ctx.G;
const plain = v => JSON.parse(JSON.stringify(v));
// (values made in the test's own context are compared as plain JSON)
const deq = (a, b, m) => assert.deepEqual(plain(a), plain(b), ...(m ? [m] : []));
const E = (type, bind = {}, style = {}) => G.slCleanEl({ type, bind, style });
const live = { slide: { label: 'Verse 1', text: 'Amazing grace', chords: '[G]Amazing grace', ref: '' }, next: { label: 'Chorus', text: 'My chains are gone' },
  itemTitle: 'Amazing Grace', nextTitle: 'Amazing Grace', songInfo: 'Key G', message: 'Car ABC123', ticker: { text: 'Coffee after' }, lt: { l1: 'Pastor Sam', l2: 'Welcome' },
  timer: { running: false, remaining: 90, showOnOutput: true }, logo: { mediaId: 'logo1', text: 'Our Church' }, notes: { text: 'SECRET NOTES', size: 100, page: 0 }, stageMsg: 'SECRET MESSAGE', cams: { main: { dev: { deviceId: 'd1' } } } };

test('bindings: each element shows its part of the live state', () => {
  const b = (e, S = live, c = {}) => G.slBind(e, S, { kind: 'audience', fmtTime: ms => `${Math.round(ms / 1000)}s`, chordHTML: t => `<i>${t}</i>`, ...c });
  assert.equal(b(E('lyrics')).text, 'Amazing grace');
  assert.equal(b(E('scripture')).text, '', 'not Scripture');
  const scr = { ...live, slide: { text: 'For God so loved', ref: 'John 3:16 (KJV)' } };
  assert.equal(b(E('scripture'), scr).text, 'For God so loved'); assert.equal(b(E('scriptureRef'), scr).text, 'John 3:16 (KJV)');
  assert.equal(b(E('scriptureVersion'), scr).text, 'KJV'); assert.equal(b(E('lyrics', { only: 'songs' }), scr).text, '', 'lyrics for songs only skip Scripture');
  assert.equal(b(E('scriptureVersion'), { slide: { text: 'a', text2: 'b', tr1: 'KJV', tr2: 'WEB' } }).text, 'KJV · WEB');
  assert.equal(b(E('text', { text: '{item} / {church} / {info}' })).text, 'Amazing Grace / Our Church / Key G');
  assert.equal(b(E('countdown', { mode: 'timer' })).text, '90s');
  assert.equal(b(E('announcement', { text: 'Welcome' })).text, 'Car ABC123'); assert.equal(b(E('announcement', { text: 'Welcome' }), { ...live, message: '' }).text, 'Welcome');
  assert.equal(b(E('announcement', { live: false, text: 'Welcome' })).text, 'Welcome');
  assert.equal(b(E('ticker')).text, 'Coffee after'); deq(plain(b(E('lowerThird')).lt), { l1: 'Pastor Sam', l2: 'Welcome' });
  assert.equal(b(E('nextSlide')).text, 'Chorus\nMy chains are gone'); assert.equal(b(E('chords')).html, '<i>[G]Amazing grace</i>');
  assert.equal(b(E('logo')).mediaId, 'logo1'); assert.equal(b(E('camera', { cam: 'main' })).cam.dev.deviceId, 'd1');
  assert.equal(b(E('camera', { cam: 'alt' })).cam, null); assert.equal(b(E('qr', { text: 'https://x.org' })).qr, 'https://x.org');
  const t = new Date(2026, 11, 20, 10, 0, 0).getTime();
  assert.equal(G.slBind(E('countdown', { mode: 'time', time: '10:30' }), live, { now: () => t, fmtTime: ms => ms / 60000 + 'm' }).text, '30m');
  assert.equal(G.slBind(E('countdown', { mode: 'time', time: '09:30', endText: 'Welcome!' }), live, { now: () => t }).text, 'Welcome!');
});

test('bindings respect the output layers: Words off empties the word elements; alerts off leaves the element’s own text', () => {
  const S = { ...live, clearText: true };
  for (const t of ['lyrics', 'scripture', 'scriptureRef', 'scriptureVersion', 'chords']) assert.equal(G.slBind(E(t), S, {}).text, '', t);
  assert.equal(G.slBind(E('announcement', { text: 'Hi' }), { ...live, message: '' }, {}).text, 'Hi');
});

test('1.38.1: a countdown on the live timer shows only where the timer may be shown; other countdowns as designed', () => {
  const c = k => ({ kind: k, fmtTime: ms => `${Math.round(ms / 1000)}s`, cdText: () => '4:59' });
  const hidden = { ...live, timer: { ...live.timer, showOnOutput: false } };
  assert.equal(G.slBind(E('countdown', { mode: 'timer' }), hidden, c('audience')).text, '', 'operator hasn’t shown the timer (or the output’s Timer layer is off)');
  assert.equal(G.slBind(E('countdown', { mode: 'timer' }), hidden, c('stream')).text, '');
  assert.equal(G.slBind(E('countdown', { mode: 'timer' }), live, c('audience')).text, '90s');
  assert.equal(G.slBind(E('countdown', { mode: 'timer' }), hidden, c('confidence')).text, '90s', 'a confidence monitor shows the timer, as the Foldback does');
  assert.equal(G.slBind(E('countdown', { mode: 'timer' }), { ...live, timer: null }, c('confidence')).text, '', 'its own Timer switch off');
  const t = new Date(2026, 11, 20, 10, 0, 0).getTime();
  assert.equal(G.slBind(E('countdown', { mode: 'time', time: '10:30' }), hidden, { kind: 'audience', now: () => t, fmtTime: ms => ms / 60000 + 'm' }).text, '30m', 'a countdown to a time is independent');
  assert.equal(G.slBind(E('countdown', { mode: 'slide' }), { ...hidden, slide: { cd: { to: 1 } } }, c('audience')).text, '4:59', 'a slide’s own countdown is independent');
});

test('1.38.1: Words off also empties the next slide; a confidence monitor keeps the words, as the Foldback does', () => {
  const S = { ...live, clearText: true };
  assert.equal(G.slBind(E('nextSlide'), S, { kind: 'audience' }).text, '');
  assert.equal(G.slBind(E('lyrics'), S, { kind: 'confidence' }).text, 'Amazing grace');
  assert.equal(G.slBind(E('nextSlide'), S, { kind: 'confidence' }).text, 'Chorus\nMy chains are gone');
  assert.equal(G.slBind(E('text', { text: 'Welcome' }), S, { kind: 'audience' }).text, 'Welcome', 'a static text element stays');
});

test('1.38.1: logo elements follow the output’s logo (S.brand); its Logo layer off empties them', () => {
  assert.equal(G.slBind(E('logo'), { ...live, logo: {}, brand: { logo: { mediaId: 'L2' } } }, {}).mediaId, 'L2', 'an own-item output keeps the logo in its layout');
  const off = G.slBind(E('logo'), { ...live, brand: null }, {}); assert.equal(off.mediaId, ''); assert.equal(off.text, '');
  assert.equal(G.slBind(E('logo'), live, {}).mediaId, 'logo1', 'without S.brand (previews), the live logo');
});

test('privacy: sermon notes, stage messages and speaker notes only in a confidence window allowed to show them', () => {
  const S = { ...live, slide: { text: '', notes: 'SPEAKER NOTES' } };
  const cases = [{ kind: 'audience', allowPrivate: true }, { kind: 'stream', allowPrivate: true }, { kind: 'confidence', allowPrivate: false }, { kind: 'audience' }, {}];
  for (const c of cases) {
    const all = ['sermonNotes', 'stageMessage', 'lyrics'].map(t => JSON.stringify(G.slBind(E(t), S, c))).join(' ');
    assert.ok(!/SECRET|SPEAKER/.test(all), 'private content shown with ' + JSON.stringify(c));
  }
  const ok = { kind: 'confidence', allowPrivate: true };
  assert.equal(G.slBind(E('sermonNotes'), S, ok).notes.text, 'SECRET NOTES'); assert.equal(G.slBind(E('stageMessage'), S, ok).text, 'SECRET MESSAGE');
  assert.equal(G.slBind(E('lyrics'), S, ok).text, 'SPEAKER NOTES', 'a slide without words shows its speaker notes on a confidence monitor, as before');
  // a malformed layout: a private element whatever its outputs say, on an audience output, shows nothing
  const forged = { ...E('stageMessage'), outputs: ['audience'] };
  assert.equal(G.slBind(forged, S, { kind: 'audience', allowPrivate: false }).text, '');
});

test('auto-fit: the largest size that fits, between the minimum and the maximum, in a few measurements', () => {
  let n = 0; const fits = lim => s => { n++; return s <= lim; };
  assert.equal(G.slFitSize(fits(73), 200, 20), 73); assert.ok(n < 12, 'binary search: ' + n);
  assert.equal(G.slFitSize(fits(500), 200, 20), 200); assert.equal(G.slFitSize(fits(5), 200, 20), 20, 'below the minimum: the minimum (clipped)');
  assert.equal(G.slFitSize(fits(50), 40, 60), 40, 'a minimum above the maximum is the maximum');
});

test('geometry: snapping, smart guides, align, distribute', () => {
  assert.equal(G.slSnap(47, 20), 40); assert.equal(G.slSnap(51, 20), 60); assert.equal(G.slSnap(7.4, 0), 7);
  const canvas = { w: 1920, h: 1080 };
  const g = G.slGuides({ x: 955, y: 300, w: 10, h: 10 }, [{ x: 100, y: 304, w: 50, h: 50 }], canvas, 6);
  assert.equal(g.dx, 0); assert.equal(g.dy, -1, 'the nearest line wins (its middle to the other’s top)'); deq(plain(g.lines), [{ axis: 'x', pos: 960 }, { axis: 'y', pos: 304 }], 'centre on the canvas, top on the other element');
  const c = G.slGuides({ x: 952, y: 10, w: 20, h: 20 }, [], canvas, 6); assert.equal(c.dx, -2, 'centred on the canvas');
  const rs = [{ x: 10, y: 10, w: 100, h: 50 }, { x: 300, y: 80, w: 20, h: 20 }];
  deq(G.slAlign(rs, 'left', canvas).map(r => r.x), [10, 10]); deq(G.slAlign(rs, 'right', canvas).map(r => r.x + r.w), [320, 320]);
  deq(G.slAlign([rs[0]], 'hcenter', canvas)[0].x, 910, 'one element aligns to the canvas'); deq(G.slAlign(rs, 'bottom', canvas).map(r => r.y + r.h), [100, 100]);
  const d = G.slDistribute([{ x: 0, y: 0, w: 10, h: 10 }, { x: 200, y: 0, w: 10, h: 10 }, { x: 30, y: 0, w: 20, h: 10 }], 'x');
  deq(d.map(r => r.x), [0, 200, 95], 'equal gaps of 85');
});

test('geometry: resize from each handle, proportional resize, rotation, zoom and coordinates, aspect', () => {
  const r = { x: 100, y: 100, w: 200, h: 100 };
  deq(plain(G.slResize(r, 'se', 50, 20)), { x: 100, y: 100, w: 250, h: 120 });
  deq(plain(G.slResize(r, 'nw', 50, 20)), { x: 150, y: 120, w: 150, h: 80 });
  deq(plain(G.slResize(r, 'e', -500, 0)), { x: 100, y: 100, w: 4, h: 100 }, 'never below the minimum');
  const p = G.slResize(r, 'se', 100, 0, { keepRatio: true }); assert.equal(p.w / p.h, 2, 'proportional');
  const q = G.slResize(r, 'n', 0, -50, { keepRatio: true }); assert.equal(q.w / q.h, 2); assert.equal(q.y + q.h, 200, 'the bottom stays');
  assert.equal(G.slAngle(0, 0, 0, -10), 0); assert.equal(G.slAngle(0, 0, 10, 0), 90); assert.equal(G.slAngle(0, 0, 10, -9, true), 45);
  const v = { scale: 0.5, ox: 40, oy: 30 }; const c = G.slToCanvas(140, 80, v); deq(plain(c), { x: 200, y: 100 });
  deq(plain(G.slToScreen(200, 100, v)), { x: 140, y: 80 });
  const z = G.slZoomAt(v, 140, 80, 2); deq(plain(G.slToCanvas(140, 80, z)), { x: 200, y: 100 }, 'zooming keeps the point under the mouse');
  assert.equal(G.slFitZoom({ w: 3840, h: 1080 }, { w: 1000, h: 800 }, 0), 1000 / 3840, 'ultra-wide fits by width');
  assert.equal(G.slFitZoom({ w: 1080, h: 1920 }, { w: 1000, h: 800 }, 0), 800 / 1920, 'portrait fits by height');
});

test('z-order and groups', () => {
  const els = ['a', 'b', 'c', 'd'].map((id, z) => ({ id, z, group: '' }));
  const ids = l => l.map(e => e.id).join('');
  assert.equal(ids(G.slZorder(els, ['a'], 'front')), 'bcda'); assert.equal(ids(G.slZorder(els, ['d'], 'back')), 'dabc');
  assert.equal(ids(G.slZorder(els, ['b'], 'forward')), 'acbd'); assert.equal(ids(G.slZorder(els, ['c'], 'backward')), 'acbd');
  assert.equal(ids(G.slZorder(els, ['c', 'd'], 'forward')), 'abcd', 'already at the front');
  deq(G.slZorder(els, ['a'], 'front').map(e => e.z), [0, 1, 2, 3]);
  assert.equal(ids(G.slMoveTo(els, 0, 2)), 'bcad');
  const g = G.slGroup(els, ['a', 'c'], 'g1'); deq(g.map(e => e.group), ['g1', '', 'g1', '']);
  deq(G.slExpandGroups(g, ['a']), ['a', 'c'], 'selecting one selects its group');
  deq(G.slUngroup(g, ['c']).map(e => e.group), ['', '', '', '']);
  assert.equal(G.slGroup(els, ['a'], 'g2'), els, 'one element is not a group');
});

test('undo and redo: steps, merging, limits, redo cleared by a new change', () => {
  const h = G.slHistory(3, 900); h.reset({ v: 0 });
  h.push({ v: 1 }, '', 0); h.push({ v: 2 }, 'type', 1000); h.push({ v: 3 }, 'type', 1500);
  assert.equal(h.size, 2, 'typing merged into one step');
  deq(plain(h.undo()), { v: 1 }); deq(plain(h.undo()), { v: 0 }); assert.equal(h.undo(), null);
  deq(plain(h.redo()), { v: 1 }); h.push({ v: 9 }, '', 5000); assert.equal(h.redo(), null, 'a new change clears redo');
  for (let i = 0; i < 10; i++) h.push({ v: 100 + i }, '', 6000 + i * 2000);
  assert.equal(h.size, 3, 'at most max steps'); assert.equal(h.push({ v: 109 }), false, 'no step for no change');
});

test('1.38.2: a livestream layout shows the live timer only when its countdown asks for it; a library without the setting keeps it off', () => {
  const c = k => ({ kind: k, fmtTime: ms => `${Math.round(ms / 1000)}s` });
  // what a livestream output's state carries (receivers.js screenState): showOnOutput always off, onStream on
  const streamS = { ...live, timer: { ...live.timer, showOnOutput: false, onStream: true } };
  assert.equal(E('countdown', { mode: 'timer' }).bind.onStream, false, 'off unless chosen (layouts from 1.38.0 and 1.38.1)');
  assert.equal(E('countdown', { mode: 'timer', onStream: 'yes' }).bind.onStream, false, 'only true turns it on');
  assert.equal(G.slBind(E('countdown', { mode: 'timer' }), streamS, c('stream')).text, '', 'not asked for: the livestream shows no timer, as before');
  assert.equal(G.slBind(E('countdown', { mode: 'timer', onStream: true }), streamS, c('stream')).text, '90s', 'asked for: shown on the livestream');
  const off = { ...live, timer: { ...live.timer, showOnOutput: false } };   // Output off or Privacy Lock: no onStream
  assert.equal(G.slBind(E('countdown', { mode: 'timer', onStream: true }), off, c('stream')).text, '', 'not while the livestream state withholds it');
  assert.equal(G.slBind(E('countdown', { mode: 'timer', onStream: true }), off, c('audience')).text, '', 'the setting does nothing on an audience output');
  assert.equal(G.slBind(E('countdown', { mode: 'timer', onStream: true }), streamS, c('audience')).text, '', 'nor does onStream in a state');
});
