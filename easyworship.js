// Reads EasyWorship 6/7/8 files (read-only): schedules (.ewsx), exported presentations (.ewp/.ewpx,
// which are the same kind of zip) and the song / presentation library databases (Songs.db, SongWords.db,
// PresentationLayouts.db). Media that the files point to is looked up in EasyWorship's Resources folders.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

let SQL = null;
async function sqlite() {
  if (!SQL) {
    const init = require('sql.js');
    const dir = path.dirname(require.resolve('sql.js'));
    SQL = await init({ locateFile: f => path.join(dir, f) });
  }
  return SQL;
}

/* ---------- zip ---------- */
function unzip(buf) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not a zip file');
  const n = buf.readUInt16LE(e + 10); let p = buf.readUInt32LE(e + 16); const out = {};
  for (let i = 0; i < n && buf.readUInt32LE(p) === 0x02014b50; i++) {
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nlen = buf.readUInt16LE(p + 28),
      xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nlen).toString('utf8'); p += 46 + nlen + xlen + clen;
    const start = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
    const data = buf.subarray(start, start + csize);
    out[name] = () => method === 0 ? data : method === 8 ? zlib.inflateRawSync(data) : null;
  }
  return out;
}

/* ---------- RTF → paragraphs ---------- */
const CP1252 = { 128: '€', 130: '‚', 131: 'ƒ', 132: '„', 133: '…', 134: '†', 135: '‡', 136: 'ˆ', 137: '‰', 138: 'Š', 139: '‹', 140: 'Œ', 142: 'Ž',
  145: '‘', 146: '’', 147: '“', 148: '”', 149: '•', 150: '–', 151: '—', 152: '˜', 153: '™', 154: 'š', 155: '›', 156: 'œ', 158: 'ž', 159: 'Ÿ' };
const SKIP_DEST = new Set(['fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'header', 'footer', 'headerl', 'headerr', 'footerl', 'footerr',
  'listtable', 'listoverridetable', 'rsidtbl', 'generator', 'xmlnstbl', 'themedata', 'colorschememapping', 'latentstyles', 'datastore',
  'pnseclvl', 'pntxta', 'pntxtb', 'object', 'fldinst', 'filetbl', 'revtbl', 'mmathPr', 'nonshppict', 'shp']);
const WORD_CHAR = { emdash: '—', endash: '–', lquote: '‘', rquote: '’', ldblquote: '“', rdblquote: '”', bullet: '•', tab: '\t', line: '\n', enspace: ' ', emspace: ' ' };
function rtfParas(rtf) {
  rtf = String(rtf || '');
  if (!rtf.startsWith('{\\rtf')) return rtf.replace(/\r/g, '').split('\n').map(text => ({ text, hidden: false }));
  const paras = []; const stack = []; let cur = '', hidden = false, skip = false, uc = 1, skipN = 0, groupStart = false;
  const put = s => { if (skip) return; if (skipN > 0) { skipN--; return; } cur += s; };
  const endPara = () => { paras.push({ text: cur, hidden }); cur = ''; hidden = false; };
  for (let i = 0; i < rtf.length;) {
    const c = rtf[i];
    if (c === '{') { stack.push({ skip, uc }); groupStart = true; i++; continue; }
    if (c === '}') { const s = stack.pop() || { skip: false, uc: 1 }; skip = s.skip; uc = s.uc; groupStart = false; i++; continue; }
    if (c === '\\') {
      const nx = rtf[i + 1];
      if (nx === '*') { skip = true; i += 2; continue; }
      if (nx === "'") { const h = parseInt(rtf.substr(i + 2, 2), 16); put(CP1252[h] || String.fromCharCode(h)); i += 4; groupStart = false; continue; }
      if (nx === '\\' || nx === '{' || nx === '}') { put(nx); i += 2; groupStart = false; continue; }
      if (nx === '~') { put('\u00a0'); i += 2; continue; }
      if (nx === '\r' || nx === '\n') { if (!skip) endPara(); i += 2; continue; }
      const m = /^([a-zA-Z]+)(-?\d+)? ?/.exec(rtf.slice(i + 1, i + 48));
      if (!m) { i += 2; continue; }
      i += 1 + m[0].length; const w = m[1], p = m[2] != null ? +m[2] : null;
      if (groupStart && SKIP_DEST.has(w)) skip = true;
      groupStart = false;
      if (skip) continue;
      if (w === 'par' || w === 'sect') endPara();
      else if (w === 'pard') hidden = false;
      else if (w === 'sdparawysiwghidden') hidden = true;
      else if (w === 'u') { skipN = 0; cur += String.fromCharCode(p < 0 ? p + 65536 : p); skipN = uc; }
      else if (w === 'uc') uc = p || 0;
      else if (WORD_CHAR[w]) cur += WORD_CHAR[w];
      continue;
    }
    if (c === '\r' || c === '\n') { i++; continue; }
    put(c); groupStart = false; i++;
  }
  if (cur.trim()) endPara();
  return paras.map(x => ({ text: x.text.replace(/[ \t]+$/g, '').replace(/^[ \t]+/, ''), hidden: x.hidden }));
}
const parasText = ps => ps.filter(x => !x.hidden).map(x => x.text.trim()).filter(Boolean).join('\n');

/* ---------- media files that EasyWorship points to ---------- */
const MEDIA_EXT = /\.(jpe?g|png|gif|bmp|webp|tiff?|mp4|m4v|mov|wmv|avi|mkv|webm|mpe?g|mp3|wav|m4a|aac|wma|ogg|flac)$/i;
function ewResourceDirs(extra) {
  const dirs = [];
  const roots = [path.join(process.env.PUBLIC || 'C:\\Users\\Public', 'Documents', 'Softouch', 'Easyworship')];
  for (const r of roots) { try { for (const prof of fs.readdirSync(r)) dirs.push(path.join(r, prof, 'Resources')); } catch {} }
  if (extra) dirs.unshift(extra);
  return dirs;
}
function resolveMedia(ref, extraDir) {
  if (!ref || !MEDIA_EXT.test(ref)) return null;
  const m = /^<(\w+)>(.*)$/.exec(ref);
  const cands = [];
  if (m) {
    const sub = { images: 'Images', videos: 'Videos', audio: 'Audio', sharedmedia: 'SharedMedia' }[m[1].toLowerCase()] || m[1];
    for (const d of ewResourceDirs(extraDir)) { cands.push(path.join(d, sub, m[2])); cands.push(path.join(d, m[2])); }
  } else {
    cands.push(ref);
    for (const d of ewResourceDirs(extraDir)) for (const s of ['Images', 'Videos', 'Audio', 'SharedMedia']) cands.push(path.join(d, s, path.basename(ref)));
  }
  for (const c of cands) { try { const st = fs.statSync(c); if (st.isFile() && st.size < 2e9) return c; } catch {} }
  return null;
}
const mediaKind = f => /\.(mp3|wav|m4a|aac|wma|ogg|flac)$/i.test(f) ? 'audio' : /\.(jpe?g|png|gif|bmp|webp|tiff?)$/i.test(f) ? 'image' : 'video';

/* ---------- reading the presentation tables (schedules, exported presentations, library) ---------- */
function rows(db, sql, params) {
  const st = db.prepare(sql); const out = [];
  try { if (params) st.bind(params); while (st.step()) out.push(st.getAsObject()); } finally { st.free(); }
  return out;
}
const hasTable = (db, t) => rows(db, "select name from sqlite_master where type='table' and name=?", [t]).length > 0;

function readPresentations(db, onlyIds) {
  const res = {};
  for (const t of ['resource_text', 'resource_image', 'resource_video', 'resource_audio', 'resource_powerpoint', 'resource_web'])
    res[t] = hasTable(db, t) ? new Map(rows(db, `select * from ${t}`).map(r => [r.resource_id, r])) : new Map();
  const slideProps = new Map();
  if (hasTable(db, 'slide_property_group') && hasTable(db, 'slide_property'))
    for (const r of rows(db, 'select g.link_id as sid, g.group_name as g, p."key" as k, p.value as v from slide_property p join slide_property_group g on p.group_id = g.rowid')) {
      const o = slideProps.get(r.sid) || {}; (o[r.g] ||= {})[r.k] = r.v; slideProps.set(r.sid, o); }
  const pres = rows(db, 'select rowid as id, presentation_type as type, title, author, copyright, reference_number as ref, looping, group_level as lvl, order_index as ord from presentation');
  const out = [];
  for (const p of pres) {
    if (onlyIds && !onlyIds.has(p.id)) continue;
    const slides = rows(db, 'select rowid as id, title, order_index as ord from slide where presentation_id = ? order by order_index', [p.id]).map(s => {
      const els = rows(db, 'select element_type as et, element_style_type as st, order_index as ord, background_resource_id as bg, foreground_resource_id as fg from element where slide_id = ? order by order_index', [s.id]);
      const texts = [], media = [];
      for (const e of els) for (const rid of [e.bg, e.fg]) {
        if (!rid) continue;
        const t = res.resource_text.get(rid); if (t) texts.push({ style: e.st, paras: rtfParas(t.rtf) });
        for (const k of ['resource_image', 'resource_video', 'resource_audio']) { const r = res[k].get(rid); if (r && r.original_filename) media.push({ ref: r.original_filename, el: e.et, kind: k.slice(9) }); }
        const pp = res.resource_powerpoint.get(rid); if (pp) media.push({ ref: pp.original_filename, kind: 'powerpoint' });
        const w = res.resource_web.get(rid); if (w) media.push({ ref: w.url, kind: 'web' });
      }
      const props = slideProps.get(s.id) || {};
      const adv = props.SlideAdvance && +props.SlideAdvance.Delay > 0 && props.SlideAdvance.Action !== '0' ? +props.SlideAdvance.Delay / 1000 : 0;
      const tr = props.TransitionIn && +props.TransitionIn.Duration || 0;
      return { title: s.title || '', texts, media, adv, tr };
    });
    out.push({ ...p, slides });
  }
  return out;
}

const SECTION = /^(verse|chorus|pre-?chorus|bridge|tag|intro|outro|ending|refrain|interlude|instrumental|vamp|misc|turnaround)(\s*\d+)?\s*:?$/i;
function songFromSlides(p) {
  const sections = new Map(), order = []; const loose = [];
  for (const s of p.slides) {
    const lyr = s.texts.filter(t => t.style === 4); const src = lyr.length ? lyr : s.texts.filter(t => t.style !== 8 && t.style !== 5);
    const ps = src.flatMap(t => t.paras);
    let label = (ps.find(x => x.hidden) || {}).text || '';
    let lines = ps.filter(x => !x.hidden).map(x => x.text.trim()).filter(Boolean);
    if (!label && lines.length > 1 && SECTION.test(lines[0])) { label = lines[0].replace(/:$/, ''); lines = lines.slice(1); }
    if (!lines.length) continue;
    const body = lines.join('\n'); label = label.trim();
    if (!label) { loose.push(body); continue; }
    let key = label, n = 2;
    while (sections.has(key) && sections.get(key) !== body) key = `${label} (${n++})`;
    sections.set(key, body); order.push(key);
  }
  const text = [...[...sections].map(([l, b]) => `[${l}]\n${b}`), ...loose].join('\n\n');
  const uniq = [...sections.keys()];
  const reordered = order.length !== uniq.length || order.some((l, i) => l !== uniq[i]);
  return { kind: 'song', title: p.title || 'Untitled song', author: p.author || '', copyright: p.copyright || '', ccli: /^\d+$/.test(p.ref || '') ? p.ref : '', text,
    order: reordered && !loose.length ? order : null };
}
function presFromSlides(p, files, extraDir) {
  const slides = p.slides.map(s => s.texts.filter(t => t.style !== 8).map(t => parasText(t.paras)).filter(Boolean).join('\n'));
  const advs = p.slides.map(s => s.adv).filter(Boolean);
  const auto = advs.length * 2 >= p.slides.length && advs.length ? advs.sort((a, b) => advs.filter(v => v === b).length - advs.filter(v => v === a).length)[0] : 0;
  const trs = p.slides.map(s => s.tr).filter(Boolean);
  let bg = null;
  for (const s of p.slides) { const m = s.media.find(x => x.kind === 'image' || x.kind === 'video'); if (m) { bg = addFile(files, m.ref, extraDir); break; } }
  return { kind: 'pres', title: p.title || 'Untitled presentation', slides, auto, loop: !!p.looping, transitionMs: trs.length ? Math.round(trs.reduce((a, b) => a + b, 0) / trs.length) : 0, bg };
}
function addFile(files, ref, extraDir) {
  if (files[ref] !== undefined) return files[ref] ? ref : null;
  const f = resolveMedia(ref, extraDir);
  files[ref] = f ? { path: f, name: path.basename(f), kind: mediaKind(f) } : null;
  return f ? ref : null;
}
function scriptureFromSlides(p) {
  const m = /^(.*?)\s*\(([^()]+)\)\s*$/.exec(p.title || '') || [null, p.title || '', ''];
  const refText = m[1].trim(), tr = m[2].trim();
  const rm = /^(.+?)\s+(\d+)(?::(\d+))?/.exec(refText);
  const book = rm ? rm[1] : refText; let ch = rm ? +rm[2] : 0; let lastV = 0;
  const verses = [];
  for (const s of p.slides) for (const t of s.texts) {
    const ps = t.paras.filter(x => !x.hidden).map(x => x.text.trim()).filter(Boolean);
    const body = ps.filter(x => x.replace(/\s+/g, ' ') !== (p.title || '').replace(/\s+/g, ' ') && x !== refText).join(' ');
    if (!body) continue;
    const parts = body.split(/(?:^|\s)(\d{1,3})\u00a0/);
    if (parts.length < 3) { verses.push({ ref: refText, text: body.trim() }); continue; }
    if (parts[0].trim()) verses.push({ ref: refText, text: parts[0].trim() });
    for (let i = 1; i < parts.length; i += 2) {
      const v = +parts[i]; if (v < lastV && rm) ch++; lastV = v;
      verses.push({ ref: rm ? `${book} ${ch}:${v}` : refText, text: parts[i + 1].trim() });
    }
  }
  return { kind: 'scripture', title: p.title, ref: refText, translation: tr || 'EW', verses };
}

// presentation_type values seen in EasyWorship 6-8: 1 video, 2 image, 4 audio, 6 song, 7 scripture, 8 presentation
function itemFromPresentation(p, files, extraDir) {
  const allMedia = p.slides.flatMap(s => s.media);
  if (p.type === 6) return songFromSlides(p);
  if (p.type === 7) return scriptureFromSlides(p);
  if (p.type === 1 || p.type === 2 || p.type === 4) {
    const m = allMedia.find(x => x.kind === ({ 1: 'video', 2: 'image', 4: 'audio' })[p.type]) || allMedia.find(x => x.kind !== 'web' && x.kind !== 'powerpoint');
    if (m && addFile(files, m.ref, extraDir)) return { kind: 'media', title: p.title, file: m.ref };
    return { kind: 'missing', title: p.title, why: `${m ? path.basename(m.ref.replace(/^<\w+>/, '')) : 'the media file'} isn’t on this computer` };
  }
  const ppt = allMedia.find(x => x.kind === 'powerpoint');
  if (ppt) return { kind: 'missing', title: p.title, why: `PowerPoint file ${path.basename(ppt.ref.replace(/^<\w+>/, ''))}: import the PowerPoint file itself` };
  const anyText = p.slides.some(s => s.texts.some(t => parasText(t.paras)));
  if (p.type === 8 || anyText) return presFromSlides(p, files, extraDir);
  const web = allMedia.find(x => x.kind === 'web');
  return { kind: 'missing', title: p.title, why: web ? `web page ${web.ref}` : 'this kind of EasyWorship item can’t be brought across' };
}

/* A schedule (.ewsx) or exported presentation (.ewp / .ewpx): a zip holding main.db */
async function readEwZip(bytes, name, extraDir) {
  const S = await sqlite();
  const buf = Buffer.from(bytes);
  let dbBytes;
  if (buf.subarray(0, 15).toString('latin1') === 'SQLite format 3') dbBytes = buf;
  else {
    const z = unzip(buf);
    const key = Object.keys(z).find(k => /(^|\/)main\.db$/i.test(k)) || Object.keys(z).find(k => /\.db$/i.test(k) && !/thumb/i.test(k));
    if (!key) throw new Error('no EasyWorship data inside this file');
    dbBytes = z[key]();
  }
  const db = new S.Database(dbBytes);
  try {
    if (!hasTable(db, 'presentation') || !hasTable(db, 'slide')) throw new Error('this doesn’t look like an EasyWorship schedule or presentation');
    const files = {};
    const list = readPresentations(db).filter(p => !p.lvl).sort((a, b) => (a.ord || 0) - (b.ord || 0));
    const items = list.map(p => { try { return itemFromPresentation(p, files, extraDir); } catch (e) { return { kind: 'missing', title: p.title, why: e.message }; } });
    return { name: String(name || '').replace(/\.[^.]+$/, ''), items, files: loadFiles(files) };
  } finally { db.close(); }
}
function loadFiles(files) {
  const out = {};
  for (const [ref, f] of Object.entries(files)) if (f) { try { out[ref] = { name: f.name, kind: f.kind, bytes: fs.readFileSync(f.path) }; } catch {} }
  return out;
}

/* The EasyWorship library on this computer (or a copied Databases\Data folder) */
function defaultLibraryDir() {
  const r = path.join(process.env.PUBLIC || 'C:\\Users\\Public', 'Documents', 'Softouch', 'Easyworship');
  try {
    for (const prof of ['Default', ...fs.readdirSync(r)]) for (const v of ['v6.1', 'v6.0', '']) {
      const d = path.join(r, prof, v, 'Databases', 'Data'); if (fs.existsSync(path.join(d, 'Songs.db'))) return d; }
  } catch {}
  return null;
}
async function readLibrary(dir) {
  const S = await sqlite();
  const open = f => { const p = path.join(dir, f); return fs.existsSync(p) ? new S.Database(fs.readFileSync(p)) : null; };
  const songs = [], presentations = [];
  const sdb = open('Songs.db'), wdb = open('SongWords.db');
  try {
    if (sdb && wdb) {
      const words = new Map(rows(wdb, 'select song_id, words from word').map(r => [r.song_id, r.words]));
      for (const s of rows(sdb, 'select rowid as id, title, author, copyright, reference_number as ref from song')) {
        const ps = rtfParas(words.get(s.id) || '');
        const text = ps.map(x => x.hidden ? `[${x.text.trim()}]` : x.text.trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
        if (!s.title) continue;
        songs.push({ title: s.title, author: s.author || '', copyright: s.copyright || '', ccli: /^\d+$/.test(s.ref || '') ? s.ref : '', text });
      }
    }
  } finally { sdb && sdb.close(); wdb && wdb.close(); }
  const ldb = open('PresentationLayouts.db');
  const files = {};
  try {
    if (ldb && hasTable(ldb, 'presentation')) {
      const ids = new Set(rows(ldb, 'select rowid as id from presentation where presentation_type = 8').map(r => r.id));
      for (const p of readPresentations(ldb, ids)) presentations.push(presFromSlides(p, files, path.resolve(dir, '..', '..', '..', 'Resources')));
    }
  } finally { ldb && ldb.close(); }
  if (!songs.length && !presentations.length) throw new Error('no EasyWorship songs or presentations found in that folder');
  return { songs, presentations, files: loadFiles(files), dir };
}

module.exports = { readEwZip, readLibrary, defaultLibraryDir, rtfParas };
