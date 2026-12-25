// A recording in pieces (as Chromium writes it) becomes an ordinary MP4 in place: desktop/mp4-finish.js (1.46.2)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const { finish, inPieces } = createRequire(import.meta.url)('../../desktop/mp4-finish.js');

const box = (type, ...p) => { const b = Buffer.concat(p.map(x => Buffer.from(x))), h = Buffer.alloc(8); h.writeUInt32BE(b.length + 8, 0); h.write(type, 4, 'latin1'); return Buffer.concat([h, b]); };
const u = (...n) => { const b = Buffer.alloc(n.length * 4); n.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); return b; };
const V = 30000, A = 48000, KEY = 0x2000000, DELTA = 0x1010000;
const trak = (id, scale, kind) => box('trak', box('tkhd', u(3, 0, 0, id, 0, 0, ...Array(15).fill(0))), box('mdia', box('mdhd', u(0, 0, 0, scale, 0, 0)), box('hdlr', u(0)),
  box('minf', box(kind === 'v' ? 'vmhd' : 'smhd', u(0)), box('stbl', box('stsd', u(0, 0), Buffer.from('codec ' + kind)), box('stts', u(0, 0))))));
const START = Buffer.concat([box('ftyp', Buffer.from('isom')), box('moov', box('mvhd', u(0, 0, 0, 1000, 0, ...Array(20).fill(0))), trak(1, V, 'v'), trak(2, A, 'a'), box('mvex', box('trex', u(0, 1, 1, 0, 0, 0)), box('trex', u(0, 2, 1, 1024, 0, 0))))]);
// one second: 30 pictures and 47 sounds, each filled with a number of its own
function piece(n, { audioAt = n * 47 * 1024 } = {}) {
  const pics = Array.from({ length: 30 }, (_, i) => Buffer.alloc(20 + i, (n * 31 + i) & 255)), sounds = Array.from({ length: 47 }, (_, i) => Buffer.alloc(9, (n * 7 + i + 100) & 255));
  const make = (a, b) => box('moof', box('mfhd', u(0, n + 1)),
    box('traf', box('tfhd', u(0x20000, 1)), box('tfdt', u(0, n * V)), box('trun', u(0x000701, 30, a, ...pics.flatMap((p, i) => [1000, p.length, i ? DELTA : KEY])))),
    box('traf', box('tfhd', u(0x20010, 2, 9)), box('tfdt', u(0, audioAt)), box('trun', u(0x000001, 47, b))));
  const size = make(0, 0).length, pl = pics.reduce((s, p) => s + p.length, 0);
  return Buffer.concat([make(size + 8, size + 8 + pl), box('mdat', ...pics, ...sounds)]);
}
const tmp = b => { const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sc-mp4-')), 'r.mp4'); fs.writeFileSync(f, b); return f; };
// reads an ordinary MP4 back, the way a player does: every sample's bytes, times and key pictures
function play(file) {
  const b = fs.readFileSync(file), list = (from, to) => { const o = []; for (let i = from; i < to;) { let n = b.readUInt32BE(i), h = 8; if (n === 1) { n = Number(b.readBigUInt64BE(i + 8)); h = 16; } o.push({ type: b.toString('latin1', i + 4, i + 8), at: i + h, end: i + n }); i += n; } return o; };
  const top = list(0, b.length), find = (x, ...p) => p.reduce((y, t) => list(y.at, y.end).find(z => z.type === t), x), moov = top.find(x => x.type === 'moov'), w = (x, i) => b.readUInt32BE(x.at + i * 4);
  return { top: top.map(x => x.type), ms: w(find(moov, 'mvhd'), 4), tracks: list(moov.at, moov.end).filter(x => x.type === 'trak').map(t => {
    const st = find(t, 'mdia', 'minf', 'stbl'), stts = find(st, 'stts'), stsz = find(st, 'stsz'), stsc = find(st, 'stsc'), co = find(st, 'co64'), stss = find(st, 'stss'), durs = [], data = [];
    for (let i = 0; i < w(stts, 1); i++) for (let k = 0; k < w(stts, 2 + i * 2); k++) durs.push(w(stts, 3 + i * 2));
    let s = 0; for (let c = 0; c < w(co, 1); c++) { let per = 0; for (let i = 0; i < w(stsc, 1); i++) if (w(stsc, 2 + i * 3) <= c + 1) per = w(stsc, 3 + i * 3);
      let at = Number(b.readBigUInt64BE(co.at + 8 + c * 8)); for (let k = 0; k < per; k++) { const n = w(stsz, 3 + s++); data.push(b.subarray(at, at + n).toString('hex')); at += n; } }
    return { n: w(stsz, 2), durs, data, keys: stss && Array.from({ length: w(stss, 1) }, (_, i) => w(stss, 2 + i)), edits: !!find(t, 'edts'), codec: b.subarray(find(st, 'stsd').at + 8, find(st, 'stsd').end).toString() }; }) };
}
const sum = a => a.reduce((x, y) => x + y, 0);

test('three pieces become one ordinary MP4 with every picture and sound, its length and its key pictures', async () => {
  const f = tmp(Buffer.concat([START, piece(0), piece(1), piece(2)])); assert.equal(await inPieces(f), true);
  const r = await finish(f), p = play(f); assert.equal(r.pieces, 3); assert.deepEqual(p.top, ['ftyp', 'mdat', 'moov']); assert.equal(await inPieces(f), false);
  const [v, a] = p.tracks; assert.equal(p.ms, 3008); assert.deepEqual([v.codec, a.codec], ['codec v', 'codec a']);
  assert.equal(v.n, 90); assert.deepEqual(v.keys, [1, 31, 61]); assert.equal(sum(v.durs), 3 * V); assert.equal(a.n, 141); assert.equal(a.keys, undefined); assert.equal(sum(a.durs), 141 * 1024);
  for (let n = 0; n < 3; n++) { for (let i = 0; i < 30; i++) assert.equal(v.data[n * 30 + i], Buffer.alloc(20 + i, (n * 31 + i) & 255).toString('hex')); for (let i = 0; i < 47; i++) assert.equal(a.data[n * 47 + i], Buffer.alloc(9, (n * 7 + i + 100) & 255).toString('hex')); }
});
test('stopped in the middle of a piece: everything before it is there', async () => {
  const whole = Buffer.concat([START, piece(0), piece(1), piece(2)]);
  for (const less of [1, 200, piece(2).length - 5]) { const f = tmp(whole.subarray(0, whole.length - less)), r = await finish(f), p = play(f); assert.equal(r.pieces, 2, `${less} bytes short`); assert.equal(p.tracks[0].n, 60); assert.deepEqual(p.top, ['ftyp', 'mdat', 'moov']); }
});
test('a piece that was lost: the sound and picture after it keep their times', async () => {
  const f = tmp(Buffer.concat([START, piece(0), piece(2)])); await finish(f); const [v, a] = play(f).tracks;
  assert.equal(sum(v.durs), 3 * V); assert.equal(sum(v.durs.slice(0, 30)), 2 * V); assert.equal(sum(a.durs.slice(0, 47)), 2 * 47 * 1024);
});
test('sound that begins later than the picture stays later', async () => {
  const f = tmp(Buffer.concat([START, piece(0, { audioAt: A / 2 })])); await finish(f); const [v, a] = play(f).tracks; assert.equal(v.edits, false); assert.equal(a.edits, true);
});
test('anything else is left exactly as it was', async () => {
  const done = tmp(Buffer.concat([START, piece(0)])); await finish(done);
  const bad = piece(1); bad.writeUInt32BE(0x7fffffff, bad.indexOf('trun') + 12);   // a piece that points outside its data
  for (const [what, b] of [['finished already', fs.readFileSync(done)], ['empty', Buffer.alloc(0)], ['nothing recorded', START], ['not an MP4', Buffer.from('x'.repeat(5000))], ['a damaged piece', Buffer.concat([START, piece(0), bad])]]) {
    const f = tmp(b); await assert.rejects(finish(f), undefined, what); assert.ok(fs.readFileSync(f).equals(b), what + ': not changed'); }
});
