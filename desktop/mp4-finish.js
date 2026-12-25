/* Recordings are MP4 files in pieces ("fragmented"): each piece is complete, so after a crash or a power cut everything up
   to the last second plays. But Windows and some editing programs don't show how long such a file is. When a recording ends,
   finish() makes it an ordinary MP4 in place: one index (moov) for all the pieces is put at the end, and then the 16 bytes
   where the first index began are changed, so that everything before the new index counts as picture and sound data.
   Nothing is copied, so it takes no time and hardly any space. If anything is not as expected the file is left as it was. */
const fs = require('fs');

const box = (type, ...parts) => { const b = Buffer.concat(parts), h = Buffer.alloc(8); h.writeUInt32BE(b.length + 8, 0); h.write(type, 4, 'latin1'); return Buffer.concat([h, b]); };
const u32 = (...n) => { const b = Buffer.alloc(n.length * 4); n.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); return b; };
function* boxes(b, from = 0, to = b.length) {
  for (let i = from; i < to;) {
    const size = i + 8 <= to ? b.readUInt32BE(i) : 0; if (size < 8 || i + size > to) throw new Error('unexpected box size');
    yield { type: b.toString('latin1', i + 4, i + 8), all: b.subarray(i, i + size), body: b.subarray(i + 8, i + size) }; i += size;
  }
}
const child = (b, type) => { for (const x of boxes(b)) if (x.type === type) return x; throw new Error('no ' + type); };
// mvhd, tkhd and mdhd: the duration is at another place, and 4 or 8 bytes long, by version
function withDuration(x, units) {
  const b = Buffer.from(x.all), v1 = b[8] === 1, at = { mvhd: v1 ? 32 : 24, tkhd: v1 ? 36 : 28, mdhd: v1 ? 32 : 24 }[x.type];
  if (v1) b.writeBigUInt64BE(BigInt(units), at); else b.writeUInt32BE(units, at); return b;
}
const timescale = x => x.body.readUInt32BE(x.body[0] === 1 ? 20 : 12);

// One piece's index (moof): what it says about each track's samples. `at` is where the moof begins in the file.
function readMoof(b, at, tracks) {
  let end = 0;
  for (const traf of boxes(b)) { if (traf.type !== 'traf') continue;
    const tfhd = child(traf.body, 'tfhd').body, hf = tfhd.readUInt32BE(0) & 0xffffff, t = tracks.get(tfhd.readUInt32BE(4)); if (!t) throw new Error('unknown track');
    let p = 8, base = at, dur = t.dur, size = t.size, flags = t.flags;
    if (hf & 1) { base = Number(tfhd.readBigUInt64BE(p)); p += 8; } if (hf & 2) p += 4;
    if (hf & 8) { dur = tfhd.readUInt32BE(p); p += 4; } if (hf & 16) { size = tfhd.readUInt32BE(p); p += 4; } if (hf & 32) flags = tfhd.readUInt32BE(p);
    const tfdt = child(traf.body, 'tfdt').body, time = tfdt[0] === 1 ? Number(tfdt.readBigUInt64BE(4)) : tfdt.readUInt32BE(4);
    if (t.first === null) t.first = t.next = time;
    // a piece is missing before this one: the sample before it lasts longer, so sound and picture stay together
    if (time > t.next && t.durs.length) { t.durs[t.durs.length - 1] += time - t.next; t.next = time; }
    let pos = null;
    for (const x of boxes(traf.body)) { if (x.type !== 'trun') continue;
      const r = x.body, f = r.readUInt32BE(0) & 0xffffff, n = r.readUInt32BE(4); let q = 8, firstFlags = null;
      if (f & 1) { pos = base + r.readInt32BE(q); q += 4; } else if (pos === null) throw new Error('no data offset');
      if (f & 4) { firstFlags = r.readUInt32BE(q); q += 4; }
      if (!n) continue; t.chunks.push([pos, n]);
      for (let i = 0; i < n; i++) {
        let d = dur, s = size, g = i || firstFlags === null ? flags : firstFlags, c = 0;
        if (f & 0x100) { d = r.readUInt32BE(q); q += 4; } if (f & 0x200) { s = r.readUInt32BE(q); q += 4; }
        if (f & 0x400) { g = r.readUInt32BE(q); q += 4; } if (f & 0x800) { c = r.readInt32BE(q); q += 4; }
        t.durs.push(d); t.sizes.push(s); t.cts.push(c); if (c) t.shifted = true; if (!(g & 0x10000)) t.keys.push(t.sizes.length); else t.allKeys = false;
        t.next += d; pos += s;
      }
      end = Math.max(end, pos);
    } }
  return end;
}
const runs = list => { const out = []; let n = 0, last; for (const x of list) { if (n && x === last) n++; else { if (n) out.push(n, last); n = 1; last = x; } } if (n) out.push(n, last); return out; };
function table(t, stsd) {
  const stts = runs(t.durs), stsc = []; let was = 0; t.chunks.forEach(([, n], i) => { if (n !== was) { stsc.push(i + 1, n, 1); was = n; } });
  const co = Buffer.alloc(t.chunks.length * 8); t.chunks.forEach(([p], i) => co.writeBigUInt64BE(BigInt(p), i * 8));
  const parts = [stsd.all, box('stts', u32(0, stts.length / 2), many(stts))];
  if (t.shifted) { const c = runs(t.cts); parts.push(box('ctts', u32(0x01000000, c.length / 2), many(c))); }
  if (!t.allKeys) parts.push(box('stss', u32(0, t.keys.length), many(t.keys)));
  parts.push(box('stsc', u32(0, stsc.length / 3), many(stsc)), box('stsz', u32(0, 0, t.sizes.length), many(t.sizes)), box('co64', u32(0, t.chunks.length), co));
  return box('stbl', ...parts);
}
function many(list) { const b = Buffer.alloc(list.length * 4); for (let i = 0; i < list.length; i++) b.writeInt32BE(list[i] | 0, i * 4); return b; }

function buildMoov(moov, tracks) {
  const mvhd = child(moov, 'mvhd'), scale = timescale(mvhd), used = [...tracks.values()].filter(t => t.sizes.length), start = Math.min(...used.map(t => t.first / t.scale));
  let longest = 0; const traks = [];
  for (const t of used) {
    const late = Math.round((t.first / t.scale - start) * scale), units = t.next - t.first, len = Math.round(units / t.scale * scale); longest = Math.max(longest, late + len);
    const mdia = child(t.trak, 'mdia').body, minf = child(mdia, 'minf').body, inner = [];
    for (const x of boxes(minf)) inner.push(x.type === 'stbl' ? table(t, child(x.body, 'stsd')) : x.all);
    const media = []; for (const x of boxes(mdia)) media.push(x.type === 'mdhd' ? withDuration(x, units) : x.type === 'minf' ? box('minf', ...inner) : x.all);
    const out = [withDuration(child(t.trak, 'tkhd'), late + len)]; if (late) out.push(box('edts', box('elst', u32(0, 2, late, -1, 0x10000, len, 0, 0x10000))));
    traks.push(box('trak', ...out, box('mdia', ...media)));
  }
  return { moov: box('moov', withDuration(mvhd, longest), ...traks), secs: longest / scale };
}

/** Makes a recording an ordinary MP4. Resolves to {secs, pieces}; rejects, with the file as it was, if it can't. */
async function finish(file) {
  const fh = await fs.promises.open(file, 'r+');
  try {
    const size = (await fh.stat()).size, read = async (at, n) => { const b = Buffer.alloc(n), { bytesRead } = await fh.read(b, 0, n, at); if (bytesRead !== n) throw new Error('the file ends too early'); return b; };
    let at = 0, moov = null, moovAt = 0, pieces = 0, waiting = null; const tracks = new Map();
    while (at + 16 <= size) {
      const h = await read(at, 16), type = h.toString('latin1', 4, 8); let n = h.readUInt32BE(0); if (n === 1) n = Number(h.readBigUInt64BE(8));
      if (n < 8 || !/^[a-z0-9 ]{4}$/i.test(type)) throw new Error('not a recording in pieces');
      if (at + n > size) break;   // the last piece is not whole (the disk was full, or a crash): left out
      if (type === 'moov') { if (moov) throw new Error('it has two indexes'); moovAt = at; moov = (await read(at, n)).subarray(8);
        const mvex = child(moov, 'mvex').body, def = new Map(); for (const x of boxes(mvex)) if (x.type === 'trex') def.set(x.body.readUInt32BE(4), x.body);
        for (const x of boxes(moov)) if (x.type === 'trak') { const tk = child(x.body, 'tkhd').body, id = tk.readUInt32BE(tk[0] === 1 ? 20 : 12), d = def.get(id); if (!d) throw new Error('no defaults for a track');
          tracks.set(id, { trak: x.body, scale: timescale(child(child(x.body, 'mdia').body, 'mdhd')), dur: d.readUInt32BE(12), size: d.readUInt32BE(16), flags: d.readUInt32BE(20), first: null, next: 0, durs: [], sizes: [], cts: [], keys: [], chunks: [], allKeys: true, shifted: false }); } }
      else if (type === 'moof') { if (!moov) throw new Error('no index at the start'); waiting = { at, body: (await read(at, n)).subarray(8) }; }
      else if (type === 'mdat' && waiting) { const end = readMoof(waiting.body, waiting.at, tracks); if (end > at + n) throw new Error('a piece points outside its data'); waiting = null; pieces++; }
      at += n;
    }
    if (!pieces) throw new Error('nothing was recorded');
    const made = buildMoov(moov, tracks);
    try { await fh.write(made.moov, 0, made.moov.length, size); await fh.datasync(); } catch (err) { await fh.truncate(size).catch(() => {}); throw err; }
    // from here on it is an ordinary MP4: the old index and all pieces are the inside of one 'mdat'
    const head = Buffer.alloc(16); head.writeUInt32BE(1, 0); head.write('mdat', 4, 'latin1'); head.writeBigUInt64BE(BigInt(size - moovAt), 8);
    await fh.write(head, 0, 16, moovAt); await fh.datasync();
    return { secs: made.secs, pieces };
  } finally { await fh.close(); }
}
/** Is it a recording that was not finished: ftyp, then the index, then a piece? */
async function inPieces(file) {
  const fh = await fs.promises.open(file, 'r');
  try { const seen = []; let at = 0; const h = Buffer.alloc(8);
    while (seen.length < 3 && (await fh.read(h, 0, 8, at)).bytesRead === 8) { seen.push(h.toString('latin1', 4, 8)); const n = h.readUInt32BE(0); if (n < 8) break; at += n; }
    return seen.join() === 'ftyp,moov,moof';
  } finally { await fh.close(); }
}
module.exports = { finish, inPieces };
