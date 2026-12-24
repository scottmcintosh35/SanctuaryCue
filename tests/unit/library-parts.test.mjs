// The library in parts (app/js/core/library-parts.js, 1.46.1): what a big library stores at a change.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { loadLibrary } from './library-load.test.mjs';
const src = fs.readFileSync(new URL('../../app/js/core/library-parts.js', import.meta.url), 'utf8');
const { lpSnap, lpDelta, lpApply } = vm.runInThisContext(`(() => { ${src}; return { lpSnap, lpDelta, lpApply }; })()`);
const lib = () => ({ songs: Array.from({ length: 300 }, (_, i) => ({ id: 's' + i, title: 'Song ' + i, text: 'words "quoted" \n é 🎵 ' + i })), services: [{ id: 'a', items: [{ id: 'i1' }] }], ccliLog: [{ songId: 's1', date: '2031-01-01' }], settings: { mix: { master: 1 }, sg: null, gone: undefined, n: 5 }, songUse: {}, media: [], currentServiceId: 'a', dbv: 7, none: null });
const applied = (base, now) => { const d = lpDelta(lpSnap(now, lpSnap(base)), lpSnap(base)); return d ? lpApply(JSON.parse(JSON.stringify(base)), JSON.parse(d)) : JSON.parse(JSON.stringify(base)); };
const same = (a, b) => assert.deepEqual(a, JSON.parse(JSON.stringify(b)));

test('a copy is exactly what JSON.stringify gives, its length too; nothing changed gives the same copy', () => {
  for (const d of [lib(), {}, { a: [], b: {}, c: [1, null, undefined, 'x'], d: [{ id: 'x' }, { id: 'x' }], e: [{ id: 5 }], '"odd"': { 'k"ey': 1 }, 7: 1 }]) { const s = lpSnap(d); assert.equal(String(s), JSON.stringify(d)); assert.equal(s.length, JSON.stringify(d).length); assert.equal(lpSnap(JSON.parse(JSON.stringify(d)), s) === s || d.c !== undefined, true); }
  const d = lib(), s = lpSnap(d); assert.equal(lpSnap(d, s), s); assert.equal(lpDelta(s, s), '');
});
test('one song changed: only that song is new, in memory and in what is stored', () => {
  const d = lib(), a = lpSnap(d); d.songs[150].title = 'Changed'; const b = lpSnap(d, a), x = lpDelta(b, a);
  assert.ok(b.own < 100 && x.length < 200, `${b.own} ${x.length}`); assert.equal(b.parts.get('songs').js[149], a.parts.get('songs').js[149]); assert.equal(b.parts.get('media'), a.parts.get('media')); assert.equal(String(b), JSON.stringify(d));
});
test('only the named parts are looked at', () => { const d = lib(), a = lpSnap(d); d.songs[0].title = 'Not looked at'; d.settings.n = 6; const b = lpSnap(d, a, ['settings']); const r = JSON.parse(String(b)); assert.equal(r.settings.n, 6); assert.equal(r.songs[0].title, 'Song 0'); assert.equal(JSON.parse(String(lpSnap(d, b))).songs[0].title, 'Not looked at'); });
test('adding, removing, moving, replacing: the stored changes give back the library', () => {
  const does = [d => d.songs.push({ id: 'new' }), d => d.songs.splice(10, 5), d => d.songs.unshift({ id: 'first' }), d => d.songs.reverse(), d => { d.songs = []; }, d => { d.songs.splice(3, 1); d.songs.push({ id: 's3', title: 'back' }); }, d => d.ccliLog.push({ songId: 's2' }), d => d.ccliLog.shift(), d => { d.settings.mix.master = 2; delete d.settings.n; d.settings.z = [1]; }, d => { delete d.media; d.extra = { a: 1 }; }, d => { d.none = { now: 'an object' }; d.settings = [1]; }, d => { d.songs[0].id = 'renamed'; }, d => { d.songs[1].id = 's0'; }, d => { d.songUse = { s1: ['x'], __proto__x: 1 }; }, d => { d.currentServiceId = 'b'; }, () => {}];
  for (const [i, f] of does.entries()) { const a = lib(), b = lib(); f(b); same(applied(a, b), b); same(applied(b, a), a); assert.ok(String(f), i); }
  // many random changes on top of one another, always against the one base
  let seed = 7; const rnd = n => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n; const base = lib(), d = lib(); let prev = lpSnap(base); const b0 = prev;
  for (let i = 0; i < 400; i++) { const k = rnd(6), L = d.songs; if (k === 0) L.splice(rnd(L.length + 1), 0, { id: 'n' + i, title: 't' }); else if (k === 1 && L.length) L.splice(rnd(L.length), 1); else if (k === 2 && L.length) L[rnd(L.length)].title = 'c' + i; else if (k === 3) d.settings['k' + rnd(9)] = i; else if (k === 4) d.ccliLog.push({ i }); else L.push(...L.splice(rnd(L.length + 1), 1));
    prev = lpSnap(d, prev); assert.equal(String(prev), JSON.stringify(d)); if (i % 20 === 0) same(lpApply(JSON.parse(String(b0)), JSON.parse(lpDelta(prev, b0))), d); }
});
test('changes that do not belong are an error, and a key called __proto__ is only a key', () => {
  assert.throws(() => lpApply({ songs: 5 }, { gone: [], set: [['songs', { r: [['a', {}]] }]] })); assert.throws(() => lpApply({ l: [1] }, { gone: [], set: [['l', { h: 4, t: [] }]] })); assert.throws(() => lpApply({ songs: [] }, { gone: [], set: [['songs', { r: [], o: ['x'] }]] }));
  const o = lpApply({ settings: {} }, JSON.parse('{"gone":[],"set":[["settings",{"m":[["__proto__",{"bad":1}]]}],["__proto__",{"v":{"bad":1}}]]}')); assert.equal(o.bad, undefined); assert.equal(o.settings.bad, undefined);
});
// what the app does at its start with them
const big = () => ({ songs: Array.from({ length: 1200 }, (_, i) => ({ id: 's' + i, title: 'Song ' + i, text: 'la '.repeat(300), arrangements: [], lines: '', copyright: '' })), services: [{ id: 'svc00001', name: 'S', items: [] }], settings: { mix: { sources: [], master: { gain: 1 } } } });
const mark = (j, v1) => { if (v1) { let h = 2166136261; for (let i = 0, step = Math.max(1, Math.floor(j.length / 65536)); i < j.length; i += step) h = Math.imul(h ^ j.charCodeAt(i), 16777619); return j.length + ':' + (h >>> 0); } let h = 2166136261, g = 5381; for (let i = 0; i < j.length; i++) { const c = j.charCodeAt(i); h = Math.imul(h ^ c, 16777619); g = Math.imul(g, 33) + c | 0; } return j.length + ':' + (h >>> 0) + ':' + (g >>> 0); };
test('at the start: the changes beside the library are taken in; those of another library, or 1.46.0\'s form, as they should be', () => {
  const L = big(), raw = JSON.stringify(L), next = big(); next.songs[700].title = 'Changed on Sunday'; next.songs.push({ id: 'new1', title: 'New' }); const delta = lpDelta(lpSnap(next, lpSnap(L)), lpSnap(L));
  const aside = of => ({ 'sanctuary-db-aside': `{"v":2,"of":${JSON.stringify(of)},"delta":${delta}}` });
  let r = loadLibrary(L, undefined, aside(mark(raw))); assert.equal(r.damaged, ''); assert.equal(r.db.songs[700].title, 'Changed on Sunday'); assert.equal(r.db.songs.at(-1).id, 'new1');
  r = loadLibrary(L, undefined, aside('other')); assert.equal(r.db.songs[700].title, 'Song 700'); assert.equal(r.damaged, '');
  r = loadLibrary(L, undefined, { 'sanctuary-db-aside': JSON.stringify({ of: mark(raw, true), set: { ccliLog: [{ songId: 's5' }] } }) }); assert.equal(r.db.ccliLog[0].songId, 's5', '1.46.0 crashed, then 1.46.1 was installed');
  for (const bad of ['{"v":2,', `{"v":2,"of":${JSON.stringify(mark(raw))},"delta":{"gone":[],"set":[["songs",{"h":99999,"t":[]}]]}}`]) { r = loadLibrary(L, undefined, { 'sanctuary-db-aside': bad }); assert.equal(r.damaged, ''); assert.equal(r.db.songs.length, 1200); assert.ok(r.keys.includes('sanctuary-db-aside-unread')); }
});
test('a screen\'s window does not read the library', () => { for (const v of ['output', 'stream', 'stage', 'out', 'prod', 'alt']) { const L = big(); L.songs[0].title = 'PRIVATE'; const r = loadLibrary(L, undefined, {}, '?view=' + v); assert.ok(!JSON.stringify(r.db).includes('PRIVATE'), v); assert.equal(r.damaged, ''); } });

// The changes beside the library, over a long day (1.46.1): before, every save wrote all of them again, up to 1.5 million
// characters, and the console answered in 2 ms in the first hour and in 125 ms in the seventh.
function longDay() {
  const L = big(); L.songs = Array.from({ length: 1300 }, (_, i) => ({ id: 's' + i, title: 'Song ' + i, text: 'la '.repeat(300), arrangements: [], lines: '', copyright: '' }));
  const r = loadLibrary(L), { ctx, store } = r, run = js => vm.runInContext(js, ctx), wrote = []; let on = null;
  ctx.localStorage.setItem = (k, v) => { store.set(k, String(v)); wrote.push([k, String(v).length]); on?.(); }; ctx.localStorage.removeItem = k => { store.delete(k); on?.(); };
  run('storeWhole(lpSnap(db)); var cur = lpSnap(db);'); wrote.length = 0;
  // what the app would start with now; its own state is left as it is
  const read = () => { const keep = new Map(store), w = wrote.length, o = on; on = null; try { return run(`(() => { const k = [storedMark, storedSnap, asideOn, asideP]; try { const raw = localStorage.getItem('sanctuary-db'); return String(lpSnap(asideRead(JSON.parse(raw), raw))); } finally { [storedMark, storedSnap, asideOn, asideP] = k; } })()`); } finally { on = o; store.clear(); for (const [k, v] of keep) store.set(k, v); wrote.length = w; } };
  return { ctx, run, store, wrote, read, watch: f => { on = f; }, save: js => run(`${js}; cur = lpSnap(db, cur); asideWrite(cur) || (storeWhole(cur), false);`), now: () => run('String(cur)') };
}
test('a save late in a long day writes as little as an early one, and everything comes back', () => {
  const D = longDay(); let whole = 0;
  for (let i = 0; i < 300; i++) { D.wrote.length = 0; assert.equal(D.save(`db.songs[${i}].title = 'Corrected ${i}'`), true); assert.ok(D.wrote.every(w => w[0] !== 'sanctuary-db' && w[1] < 60e3), `save ${i}: ${JSON.stringify(D.wrote)}`); if (i % 100 === 99) assert.equal(D.read(), D.now()); }
  assert.ok(D.run('asideP.n') > 4 && D.run('asideP.chars') > 2.5e5);
  for (let i = 300; i < 500; i++) if (!D.save(`db.songs[${i}].title = 'Corrected ${i}'`)) { whole++; assert.deepEqual([...D.store.keys()].filter(k => /aside/.test(k)), [], 'stored whole: no piece is left'); }
  assert.equal(whole, 1); assert.equal(D.read(), D.now());
});
test('during a service the library is not stored whole, however many songs change; afterwards it is', () => {
  const D = longDay(); D.ctx.anyScreenOpen = () => true;
  for (let i = 0; i < 700; i++) { D.wrote.length = 0; assert.equal(D.save(`db.songs[${i}].title = 'In the service ${i}'`), true, 'save ' + i); assert.ok(D.wrote.every(w => w[1] < 60e3), 'save ' + i + JSON.stringify(D.wrote)); }
  assert.ok(D.run('asideP.chars') > D.run('storedSnap.length / 3')); assert.equal(D.read(), D.now());
  D.ctx.anyScreenOpen = () => false; assert.equal(D.save("db.songs[0].title = 'After it'"), false, 'stored whole');
  assert.equal(D.run('asideP.n'), 0); assert.equal(D.read(), D.now());
});
test('one thing changed again and again does not fill the pieces: they are made one, and the library is not stored whole', () => {
  const D = longDay(); for (let i = 0; i < 60; i++) { assert.equal(D.save(`db.settings.big = '${i} ' + 'x'.repeat(50000); db.songs[${i}].title = 'Again ${i}'`), true, 'save ' + i); if (i % 6 === 5) assert.equal(D.read(), D.now()); }
  assert.ok(D.run('asideP.chars') <= 1.5e6);
});
test('stopped at any moment, the library is as before the change or as after it', () => {
  const D = longDay(); let before = D.now(), bad = 0, seen = 0, after = '';
  for (let i = 0; i < 24; i++) { const js = `db.settings.big = '${i} ' + 'x'.repeat(${i % 3 ? 50000 : 200}); db.songs[${i * 7}].title = 'Now ${i}'`; const at = [];
    D.watch(() => { at.push(D.read()); }); D.save(js); D.watch(null); after = D.now(); for (const x of at) { seen++; if (x !== before && x !== after) bad++; } assert.equal(at.at(-1), after); before = after; }
  assert.ok(seen > 40, String(seen)); assert.equal(bad, 0);
});
test('pieces of another library are not used; a missing piece is said, and what was there is kept', () => {
  const D = longDay(); for (let i = 0; i < 120; i++) D.save(`db.songs[${i}].title = 'Piece ${i}'`); const n = D.run('asideP.n'); assert.ok(n >= 2 && D.store.has('sanctuary-db-aside'));
  const start = more => { const m = new Map(D.store); more(m); const L = JSON.parse(m.get('sanctuary-db')); m.delete('sanctuary-db'); return loadLibrary(L, undefined, Object.fromEntries(m)); };
  let r = start(() => {}); assert.equal(r.db.songs[119].title, 'Piece 119'); assert.equal(r.db.songs[0].title, 'Piece 0');
  r = start(m => m.delete('sanctuary-db-aside-' + n)); assert.equal(r.damaged, ''); assert.equal(r.db.songs[0].title, 'Song 0'); assert.ok(r.keys.includes('sanctuary-db-aside-unread'));
  r = start(m => { for (const [k, v] of m) if (/aside/.test(k)) m.set(k, v.replace(/"of":"[^"]*"/, '"of":"other"')); }); assert.equal(r.db.songs[0].title, 'Song 0'); assert.ok(!r.keys.some(k => /aside-\d/.test(k)));
});
