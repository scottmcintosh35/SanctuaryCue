// The library is read while the scripts are still loading (core/data.js). Whatever migrate() needs must already be
// there: if not, a library that has that part is taken for a damaged one and the app starts empty (caught in 1.41
// before it was released). So: the scripts, in the order of index.html, up to data.js, with a library that has everything.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const app = f => fs.readFileSync(new URL('../../app/' + f, import.meta.url), 'utf8');
export function loadLibrary(stored, upTo = 'js/core/data.js', more = {}, search = '') {
  const order = [...app('index.html').matchAll(/<script src="([^"]+)"/g)].map(m => m[1]), store = new Map([...(stored ? [['sanctuary-db', JSON.stringify(stored)]] : []), ...Object.entries(more || {})]);
  const any = new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : any, set: () => true, apply: () => any, construct: () => any });
  const ctx = vm.createContext({ structuredClone, console, URL, URLSearchParams, TextEncoder, TextDecoder, Blob, setTimeout() {}, clearTimeout() {}, setInterval() {}, clearInterval() {}, performance, crypto, indexedDB: any, navigator: any, addEventListener() {}, matchMedia: () => any,
    localStorage: { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) }, location: { search, hash: '', href: 'file:///index.html', protocol: 'file:', origin: 'null' },
    document: any, BroadcastChannel: class { postMessage() {} }, ResizeObserver: any, MutationObserver: any, Element: class {}, HTMLElement: class {}, HTMLInputElement: class {}, HTMLMediaElement: class {}, Node: class {}, Image: class {}, Audio: class {}, FontFace: class {} });
  ctx.window = ctx; ctx.self = ctx;
  for (const f of order.slice(0, order.indexOf(upTo) + 1)) vm.runInContext(app(f), ctx, { filename: f });
  return { ...JSON.parse(vm.runInContext('JSON.stringify({db, damaged: DB_DAMAGED})', ctx)), keys: [...store.keys()], ctx, store };
}
const id = 'svc00001', full = () => ({ songs: [{ id: 's1', title: 'My song', sections: [], lines: '' }], currentServiceId: id, themes: [{ id: 'classic', name: 'Mine' }],
  people: [{ id: 'pp1', name: 'Ann', roles: 'Sound' }], recur: [{ id: 'rr1', name: 'Sunday', dow: 0, start: '10:00', from: '2031-01-05' }],
  services: [{ id, name: 'Kept', start: '10:00', archived: true, plan: { status: 'ready', team: [{ id: 't1', role: 'Sound', name: 'Ann', ok: 'yes' }] }, items: [{ id: 'i1', type: 'song', songId: 's1' }], ltCues: [{ id: 'c1', on: 'item', itemId: 'i1', after: 3, l1: 'Sam' }] }],
  media: [{ id: 'm1', name: 'Snow', type: 'image', folder: 'Winter/2026', cat: 'Loop', fav: true, tags: ['x'] }], mediaFolders: ['Empty'], mediaCols: [{ id: 'c1', name: 'Set', ids: ['m1'] }], mediaBin: [{ id: 'm2', kind: 'media', at: 5, item: { id: 'm2', name: 'Gone', type: 'image' } }],
  pdParts: [{ id: 'part0001', name: 'Plate', w: 100, h: 50, els: [{ type: 'shape', shape: 'heart', w: 100, h: 50 }] }],
  mixPresets: [{ id: 'p1', name: 'Sunday', mix: { sources: [{ id: 'm1', deviceId: 'x' }] } }],
  settings: { themesV2: true, volStart: true, vol: { view: 'simple', perms: { words: true, audio: false }, quick: [{ id: 'q1', a: 'timer', mins: 5, name: '' }], call: 'Sam' }, obs: { on: true, url: 'ws://127.0.0.1:4455', rules: { video: 'V', other: 'M', clear: '' } }, streamFull: true, mix: { sources: [{ id: 'm1', deviceId: 'x', label: 'Desk', name: 'Desk', gain: 1 }], master: { gain: 1 } }, screens: {} } });

test('a library with everything in it is read, not taken for damaged', () => {
  const r = loadLibrary(full()); assert.equal(r.damaged, ''); assert.equal(r.db.media[0].folder, 'Winter/2026'); assert.equal(r.db.mediaCols[0].ids[0], 'm1'); assert.equal(r.db.mediaBin[0].item.name, 'Gone'); assert.equal(r.db.settings.vol.quick[0].mins, 5); assert.equal(r.db.settings.vol.perms.audio, false); assert.deepEqual(r.keys.filter(k => /damaged/.test(k)), []); assert.equal(r.db.services[0].name, 'Kept'); assert.equal(r.db.pdParts[0].els[0].shape, 'heart'); assert.equal(r.db.services[0].plan.team[0].ok, 'yes'); assert.equal(r.db.services[0].archived, true); assert.equal(r.db.people[0].name, 'Ann'); assert.equal(r.db.recur[0].dow, 0);
  assert.deepEqual(r.db.settings.obs.rules, { video: 'V', other: 'M', clear: '' }); assert.equal(r.db.services[0].ltCues.length, 1); assert.equal(r.db.settings.mix.sources[0].label, 'Desk'); assert.equal(r.db.settings.mix.sources[0].ch, 'st'); assert.equal(r.db.mixPresets[0].mix.sources.length, 1); assert.ok(r.db.settings.sg.screens.standby);
  assert.ok(!r.db.settings.panels?.hidden?.includes('strm'), 'the Livestream box shows for a church that streams');
});
test('reading what was read changes nothing; a new library starts clean', () => {
  const a = loadLibrary(full()).db, b = loadLibrary(a); assert.equal(b.damaged, ''); assert.deepEqual(b.db, a);
  const f = loadLibrary(null); assert.equal(f.damaged, ''); assert.ok(f.db.settings.panels.hidden.includes('strm')); assert.equal(f.db.songs.length > 0, true);
});
