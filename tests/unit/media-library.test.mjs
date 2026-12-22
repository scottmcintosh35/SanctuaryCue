// The media library's rules (1.46, app/js/library/model.js): folders, searching, sorting, the recycle bin, duplicates,
// media files from somewhere else, songs that come in twice, and putting a library right.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const c = vm.createContext({ crypto, TextEncoder, console, structuredClone });
vm.runInContext(fs.readFileSync(new URL('../../app/js/library/model.js', import.meta.url), 'utf8') + ';globalThis.X = {mlFolder, mlTags, mlCleanEntry, mlCleanFolders, mlCleanCols, mlCleanBin, mlClean, mlFolderTree, mlInFolder, mlQuery, mlWords, mlMatch, mlSort, mlBinLeft, mlBinDue, mlDupGroups, mlHash, mlFileName, mlFileProblems, mlFileEntry, mlSize, songsPlan, libraryRepair, ML_PIECE};', c);
const X = c.X, J = v => JSON.parse(JSON.stringify(v)), same = (a, b, m) => assert.deepEqual(J(a), J(b), m), DAY = 864e5;

test('folders: a clean path, never outside, at most four deep; the tree counts what is below', () => {
  assert.equal(X.mlFolder(' Christmas / 2026/ '), 'Christmas/2026'); assert.equal(X.mlFolder('../../x\\y'), 'x/y'); assert.equal(X.mlFolder('a/b/c/d/e'), 'a/b/c/d'); assert.equal(X.mlFolder(null), ''); assert.ok(X.mlFolder('x'.repeat(400)).length <= 50);
  same(X.mlFolderTree([{ folder: 'A/B' }, { folder: 'A' }, {}, { folder: 'Z' }], ['A/C']).map(x => [x.path, x.count, x.depth]), [['A', 2, 0], ['A/B', 1, 1], ['A/C', 0, 1], ['Z', 1, 0]]);
  assert.equal(X.mlInFolder({ folder: 'A/B' }, 'A'), true); assert.equal(X.mlInFolder({ folder: 'AB' }, 'A'), false); assert.equal(X.mlInFolder({}, 'A'), false);
});
test('a library from before has nothing changed but the new lists; damaged fields are dropped, the rest of an entry stays', () => {
  const old = { media: [{ id: 'm1', name: 'A', type: 'image', tags: ['x'], stockFile: 'f' }], audio: [{ id: 'a1', name: 'S', dur: 3 }], settings: {} }, d = X.mlClean(J(old));
  same([d.media, d.audio, d.mediaFolders, d.mediaCols, d.mediaBin, d.settings.binDays], [old.media, old.audio, [], [], [], 30]);
  same(X.mlCleanEntry({ id: 'm', folder: 5, cat: {}, fav: 'yes', used: 'x', added: -1, tags: 'no', licence: ['a'], other: 1 }), { id: 'm', other: 1 });
  const b = X.mlClean({ media: [{ id: 'm1', name: 'A' }], mediaBin: [{ id: 'm1', item: { name: 'twice' } }, { id: 'm2', kind: 'nope', item: { name: 'B' }, at: 5 }, { id: '../x', item: {} }, null, { id: 'm3' }], mediaCols: [{ id: 'c1', name: ' Set ', ids: ['m1', 'm1', 4, '<b>'] }, { id: 'c1', name: 'again' }, { id: 'c2', name: '' }], settings: { binDays: 3 } });
  same(b.mediaBin, [{ id: 'm2', kind: 'media', item: { name: 'B', id: 'm2' }, at: 5 }], 'what is in the library is not in the bin too'); same(b.mediaCols, [{ id: 'c1', name: 'Set', ids: ['m1'] }]); assert.equal(b.settings.binDays, 30); same(X.mlClean(J(b)), b, 'reading what was read changes nothing');
});
test('searching: words in any order, quotes, leaving out, and asking about tags, kinds, sizes and lengths', () => {
  const now = 1e12, m = { name: 'Snowy morning.mp4', type: 'video', tags: ['Christmas', 'calm'], folder: 'Winter/2026', cat: 'Loop', fav: true, used: now - 5 * DAY, added: now - 90 * DAY }, x = { size: 30 * 1048576, dur: 200, unused: false };
  const yes = (q, y = x) => X.mlMatch(X.mlQuery(q), m, y, now);
  for (const q of ['', 'morning snowy', '"snowy morning"', 'SNOW', 'calm', 'winter', 'tag:christ', 'folder:winter', 'folder:"winter/2026"', 'cat:loop', 'type:video', 'type:vid snowy', 'is:favourite', 'is:fav', 'is:recent', 'size>20mb', 'size<1gb', 'longer>3:00', 'shorter>4:00', 'snow -easter', 'foo:bar -x'.replace('foo:bar', 'morning')]) assert.equal(yes(q), true, q);
  for (const q of ['"morning snowy"', 'easter', 'tag:easter', 'type:image', 'snow -calm', 'is:new', 'is:unused', 'is:missing', 'is:broken', 'size>40mb', 'longer>4:00', 'cat:logo']) assert.equal(yes(q), false, q);
  assert.equal(yes('is:unused', { unused: true }), true); assert.equal(yes('size>1mb', {}), false, 'a size that is not known is no answer'); assert.equal(X.mlQuery('snow is:nonsense').plain, true, 'not one of the questions: an ordinary word');
  assert.equal(X.mlMatch(X.mlQuery('type:audio'), { name: 'a' }), true, 'audio entries have no type'); assert.equal(X.mlQuery('('.repeat(5000)).words.length, 1);
});
test('order: name with numbers as numbers, newest, last used, size and length from what is known; a tie keeps its place', () => {
  const l = [{ id: 'a', name: 'Slide 10', added: 1, used: 5 }, { id: 'b', name: 'slide 2', added: 3 }, { id: 'c', name: 'Slide 1', added: 3, used: 9 }], ids = (by, i) => X.mlSort(l, by, i).map(m => m.id).join('');
  assert.equal(ids(''), 'abc'); assert.equal(ids('name'), 'cba'); assert.equal(ids('new'), 'cba'); assert.equal(ids('used'), 'cab'); assert.equal(ids('size', id => ({ size: { a: 1, b: 9 }[id] })), 'bac'); assert.equal(l.map(m => m.id).join(''), 'abc', 'the list itself stays');
});
test('the recycle bin: days left, and only what is over and not needed goes', () => {
  const now = 100 * DAY, bin = [{ id: 'old', at: 60 * DAY }, { id: 'needed', at: 60 * DAY }, { id: 'new', at: 99 * DAY }];
  assert.equal(X.mlBinLeft(bin[2], 30, now), 29); assert.equal(X.mlBinLeft(bin[0], 30, now), 0); assert.equal(X.mlBinLeft(bin[0], 0, now), Infinity);
  same(X.mlBinDue(bin, 30, id => id === 'needed', now).map(b => b.id), ['old']); same(X.mlBinDue(bin, 0, () => false, now), [], 'kept until somebody deletes it');
});
test('duplicates: by contents, never by name; the one that is used is kept; a large file is hashed in pieces', async () => {
  const g = X.mlDupGroups([{ id: 'a', size: 5, hash: 'h', added: 1 }, { id: 'b', size: 5, hash: 'h', added: 2 }, { id: 'c', size: 5, hash: 'other' }, { id: 'd', size: 6, hash: 'h' }, { id: 'e', size: 5 }], id => id === 'b' ? 3 : 0);
  same(g.map(x => x.map(y => y.id)), [['b', 'a']]);
  const big = new Uint8Array(X.ML_PIECE + 100), other = big.slice(); other[X.ML_PIECE + 50] = 1; const h = await Promise.all([big, big.slice(), other].map(b => X.mlHash(new Blob([b])))); assert.match(h[0], /^[0-9a-f]{64}$/); assert.equal(h[0], h[1]); assert.notEqual(h[0], h[2]);
  assert.equal(await X.mlHash(new Blob(['abc'])), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'); assert.equal(await X.mlHash(new Blob([big]), () => false), '', 'stopped');
});
test('file names that can be used anywhere', () => {
  const t = new Set(); same(['Photo.png', 'Photo.png', 'a/b:c*?.mp4', 'Song', 'CON.txt', '...', 'x.jpeg'].map((n, i) => X.mlFileName(n, ['image/png', 'image/png', 'video/mp4', 'audio/mpeg', '', 'image/webp', 'image/jpeg'][i], t)), ['Photo.png', 'Photo (2).png', 'a_b_c__.mp4', 'Song.mp3', '_CON.txt', 'File.webp', 'x.jpeg']);
  assert.equal(X.mlFileName('clip.exe', 'video/mp4'), 'clip.mp4', 'the ending says what is in it'); assert.equal(X.mlSize(0), ''); assert.equal(X.mlSize(1536), '2 KB'); assert.equal(X.mlSize(5.5 * 1048576), '5.5 MB');
});
test('a media file from somewhere else: its list is checked, and only known fields come in', () => {
  const ok = { format: 'sanctuarycue-media', version: 1, media: [{ id: 'a', name: 'A', type: 'image' }] }; same(X.mlFileProblems(ok), []);
  for (const bad of [null, [], {}, { ...ok, format: 'x' }, { ...ok, version: 2 }, { ...ok, media: 'x' }, { ...ok, blobs: [] }, { ...ok, media: [] }]) assert.ok(X.mlFileProblems(bad).length, JSON.stringify(bad));
  same(X.mlFileEntry({ id: 'a', name: 'A\u0000B', type: 'image', stockFile: 's', designId: 'd', folder: '../x', tags: ['t', 't'], fav: 1, evil: 1, used: 5 }, 'media'), { id: 'a', name: 'A B', type: 'image', folder: 'x', tags: ['t'] });
  for (const bad of [{ id: '../a', type: 'image' }, { id: 'a', type: 'script' }, null, { type: 'image' }]) assert.equal(X.mlFileEntry(bad, 'media'), null);
});
test('songs that come in: the same words are the same song; the same title with other words is asked about', () => {
  const here = [{ id: '1', title: 'Amazing Grace', author: 'Newton', text: 'Amazing grace!\nHow sweet' }], p = X.songsPlan([{ id: 'x', title: 'AMAZING GRACE', text: 'amazing grace  how sweet' }, { id: 'y', title: 'Amazing grace', text: 'Other words' }, { id: 'z', title: 'Amazing Grace', author: 'Somebody else', text: 'A new song' }, { id: 'n', title: 'New', text: 'n' }, { id: 'n2', title: 'New', text: 'n' }], here);
  same([p.same.length, p.clash.map(c => [c.new.id, c.here.id]), p.add.map(s => s.id)], [2, [['y', '1']], ['z', 'n']]);
});
test('putting a library right: dead links go, what was made stays, and nothing in the recycle bin is forgotten', () => {
  let n = 0; const d = { themes: [{ id: 't' }], media: [{ id: 'm' }, { id: 'm' }], audio: [], mediaBin: [{ id: 'b' }], mediaCols: [{ id: 'c', name: 'C', ids: ['m', 'gone', 'b'] }], songs: [{ id: 's', title: 'One', themeId: 'gone', bgMediaId: 'gone' }, { id: 's', title: 'Two', bgMediaId: 'b' }], presentations: [], services: [{ id: 'v', items: [{ id: 'i', type: 'media', mediaId: 'gone' }, { id: 'j', type: 'playlist', mediaIds: ['m', 'gone'] }] }], settings: { defaultThemeId: 'gone', logoMediaId: 'gone' } };
  const said = X.libraryRepair(d, () => 'new' + ++n); assert.equal(said.length, 5, said.join('; ')); same(d.songs, [{ id: 's', title: 'One', themeId: '' }, { id: 'new1', title: 'Two', bgMediaId: 'b' }]); assert.equal(d.media.length, 1);
  same(d.services[0].items, [{ id: 'i', type: 'media', mediaId: 'gone' }, { id: 'j', type: 'playlist', mediaIds: ['m'] }], 'a schedule item is never taken out'); same(d.mediaCols[0].ids, ['m', 'b']); same([d.settings.defaultThemeId, d.settings.logoMediaId], ['t', '']); same(X.libraryRepair(d, () => 'x'), [], 'and then there is nothing left to do');
});
