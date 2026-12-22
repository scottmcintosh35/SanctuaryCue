"use strict";
/* --- Bibles from XML files (Zefania, OpenSong and numbered-book formats), stored on this computer --- */
async function unzipEntries(file){
  const buf = new Uint8Array(await file.arrayBuffer()), dv = new DataView(buf.buffer);
  let e = buf.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not a zip file');
  const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const out = [];
  for (let i = 0; i < n && dv.getUint32(p, true) === 0x02014b50; i++) {
    const method = dv.getUint16(p + 10, true), cdCrc = dv.getUint32(p + 16, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nlen)); p += 46 + nlen + xlen + clen;
    const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
    if (start + csize > buf.length) throw new Error('the zip file is damaged (cut short?)');
    out.push({name, method, crc: cdCrc, data: buf.subarray(start, start + csize)});
  }
  return out;
}
// Unpacked size limit: a damaged or deliberately oversized file stops here instead of filling the memory.
async function inflateEntry(en, max = 2 * 1024 ** 3){
  if (en.method === 0) { if (en.data.length > max) throw new Error(`${en.name} is too large`); return en.data; }
  if (en.method !== 8) throw new Error('unsupported zip compression');
  const parts = []; let n = 0; const rd = new Blob([en.data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  for (;;) { const {done, value} = await rd.read(); if (done) break; n += value.length;
    if (n > max) { rd.cancel().catch(() => {}); throw new Error(`${en.name} unpacks to more than ${Math.round(max / 1048576)} MB`); } parts.push(value); }
  const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
}
function decodeXml(bytes){
  let b = bytes; if (b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF) b = b.subarray(3);
  const enc = (new TextDecoder('latin1').decode(b.subarray(0, 200)).match(/encoding=["']([\w.-]+)["']/i) || [])[1] || 'utf-8';
  try { return new TextDecoder(enc).decode(b); } catch { return new TextDecoder('utf-8').decode(b); }
}
const BIBLE_ABBR = [[/new king james/i, 'NKJV'], [/new international reader/i, 'NIRV'], [/new international version|\bniv\b/i, 'NIV'], [/new living/i, 'NLT'],
  [/english standard/i, 'ESV'], [/new american standard/i, 'NASB'], [/amplified/i, 'AMP'], [/the message|\bmsg\b/i, 'MSG'], [/christian standard/i, 'CSB'],
  [/new revised standard/i, 'NRSV'], [/new century/i, 'NCV'], [/good news/i, 'GNT'], [/world english/i, 'WEB'], [/king james|\bkjv\b/i, 'KJV']];
function parseBibleXml(text, fname){
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('not a valid XML file');
  doc.querySelectorAll('NOTE, note, CAPTION, caption').forEach(x => x.remove());
  const root = doc.documentElement, books = [], clean = el => el.textContent.replace(/\s+/g, ' ').trim();
  const kids = (el, tag) => [...el.children].filter(c => c.tagName === tag);
  const chapters = (bk, cTag, vTag, cAttr, vAttr) => { const chs = [];
    kids(bk, cTag).forEach((c, ci) => { const vs = []; kids(c, vTag).forEach((v, vi) => { vs[(parseInt(v.getAttribute(vAttr)) || vi + 1) - 1] = clean(v); }); chs[(parseInt(c.getAttribute(cAttr)) || ci + 1) - 1] = vs; });
    return chs; };
  let name = '', copyright = '';
  if (root.tagName === 'XMLBIBLE') {                                        // Zefania
    name = root.getAttribute('biblename') || doc.querySelector('INFORMATION > title')?.textContent || '';
    kids(root, 'BIBLEBOOK').forEach((bk, i) => { books[(parseInt(bk.getAttribute('bnumber')) || i + 1) - 1] = chapters(bk, 'CHAPTER', 'VERS', 'cnumber', 'vnumber'); });
  } else if (root.tagName.toLowerCase() === 'bible' && root.querySelector('book')) {   // numbered books (testament / book / chapter / verse)
    name = root.getAttribute('translation') || ''; copyright = root.getAttribute('status') || '';
    [...root.querySelectorAll('book')].forEach((bk, i) => { books[(parseInt(bk.getAttribute('number')) || i + 1) - 1] = chapters(bk, 'chapter', 'verse', 'number', 'number'); });
  } else if (root.tagName.toLowerCase() === 'bible' && kids(root, 'b').length) {        // OpenSong
    kids(root, 'b').forEach((bk, i) => { const bi = BOOKS.indexOf(matchBooks(bk.getAttribute('n') || '')[0]); books[bi >= 0 && !books[bi] ? bi : i] = chapters(bk, 'c', 'v', 'n', 'n'); });
  } else throw new Error('not a Bible format SanctuaryCue knows (Zefania, OpenSong)');
  const verses = books.reduce((t, b) => t + (b || []).reduce((u, c) => u + (c || []).filter(Boolean).length, 0), 0);
  if (verses < 100) throw new Error('no verses found');
  const stem = fname.replace(/^.*[\\/]/, '').replace(/\.xml$/i, '');
  const mm = (name || '').match(/^(.*?)\.?\s*(Copyright\b.*)$/i); if (mm) { name = mm[1]; copyright ||= mm[2]; }
  name = (name || stem).replace(/[®™�]/g, '').replace(/\s+/g, ' ').trim();
  const abbr = (BIBLE_ABBR.find(([re]) => re.test(name) || re.test(stem)) || [])[1] || stem.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 10) || 'BIBLE';
  return {abbr, name, copyright, verses, books};
}
async function importBibleBytes(bytes, fname){
  const b = parseBibleXml(decodeXml(bytes), fname);
  const old = db.bibles.find(x => x.abbr === b.abbr); const id = old ? old.id : uid();
  await idb.put(id, {books: b.books}, 'bibles'); bibleCache.delete(id);
  const meta = {id, abbr: b.abbr, name: b.name, copyright: b.copyright, verses: b.verses};
  if (old) Object.assign(old, meta); else db.bibles.push(meta);
  db.bibles.sort((x, y) => x.abbr.localeCompare(y.abbr)); save();
  return meta;
}
/* Imports run one after another, so two at once can't add the same Bible twice. */
let importChain = Promise.resolve();
function importFiles(files){ const run = importChain.then(() => importFilesNow([...files])); importChain = run.catch(() => {}); return run; }
