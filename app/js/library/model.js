"use strict";
/* ------------------------------------------------------------------ */
/* The media library's rules (1.46). Pure: no page, no storage, so the  */
/* tests run it on its own. Loaded before core/data.js, whose migrate() */
/* uses the clean functions.                                            */
/*   An entry of db.media / db.audio: {id, name, type, tags, folder,    */
/*   cat, fav, added, used}. Folders are paths ("Christmas/2026");      */
/*   db.mediaFolders keeps empty ones. db.mediaCols are collections:    */
/*   {id, name, ids}. db.mediaBin holds what was deleted: {id, kind,    */
/*   item, at}; its file stays in storage until it goes for good.       */
/* ------------------------------------------------------------------ */
const ML_MAX = {folder: 120, depth: 4, folders: 500, cols: 200, colIds: 5000, bin: 5000, cat: 40, name: 80, tag: 30, tags: 50};
const ML_CATS = ['Background', 'Loop', 'Countdown', 'Announcement', 'Sermon', 'Song video', 'Logo', 'Title', 'Music', 'Sound effect'];
const ML_BIN_DAYS = [7, 14, 30, 60, 90, 0];   // 0: until somebody deletes it
const ML_ID = /^[\w-]{1,80}$/;
const mlLine = (s, n) => (typeof s === 'string' || typeof s === 'number' ? String(s) : '').replace(/[\p{Cc}\u2028\u2029]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const mlTime = v => (Number.isFinite(+v) && +v > 0 && +v < 1e14 ? Math.round(+v) : 0);
// A folder as a clean path: "Christmas / 2026/" → "Christmas/2026". '' is no folder.
function mlFolder(s){ return (typeof s === 'string' ? s : '').split(/[\\/]+/).map(x => mlLine(x, 50).replace(/^\.+$/, '')).filter(Boolean).slice(0, ML_MAX.depth).join('/').slice(0, ML_MAX.folder).replace(/\/$/, ''); }
const mlTags = t => [...new Set((Array.isArray(t) ? t : []).map(x => mlLine(x, ML_MAX.tag)).filter(Boolean))].slice(0, ML_MAX.tags);
// The library fields of one entry, checked in place. What it had besides them stays.
function mlCleanEntry(m){
  if (!m || typeof m !== 'object') return m;
  const put = (k, v) => { if (v) m[k] = v; else delete m[k]; };
  if (m.folder !== undefined) put('folder', mlFolder(m.folder)); if (m.cat !== undefined) put('cat', mlLine(m.cat, ML_MAX.cat)); if (m.fav !== undefined) put('fav', m.fav === true);
  if (m.licence !== undefined) put('licence', mlLine(m.licence, 200));
  if (m.used !== undefined) put('used', mlTime(m.used)); if (m.added !== undefined) put('added', mlTime(m.added));
  if (m.tags !== undefined) { const t = mlTags(m.tags); put('tags', t.length ? t : 0); }
  return m;
}
const mlCleanFolders = l => [...new Set((Array.isArray(l) ? l : []).map(mlFolder).filter(Boolean))].slice(0, ML_MAX.folders);
function mlCleanCols(l){
  const seen = new Set(), out = [];
  for (const c of Array.isArray(l) ? l : []) { if (!c || typeof c !== 'object' || !ML_ID.test(c.id) || seen.has(c.id) || out.length >= ML_MAX.cols) continue; const name = mlLine(c.name, ML_MAX.name); if (!name) continue;
    seen.add(c.id); out.push({id: c.id, name, ids: [...new Set((Array.isArray(c.ids) ? c.ids : []).filter(x => typeof x === 'string' && ML_ID.test(x)))].slice(0, ML_MAX.colIds)}); }
  return out;
}
function mlCleanBin(l){
  const seen = new Set(), out = [];
  for (const b of Array.isArray(l) ? l : []) { if (!b || typeof b !== 'object' || !b.item || typeof b.item !== 'object' || !ML_ID.test(b.id) || seen.has(b.id) || out.length >= ML_MAX.bin) continue;
    seen.add(b.id); out.push({id: b.id, kind: b.kind === 'audio' ? 'audio' : 'media', item: mlCleanEntry({...b.item, id: b.id, name: mlLine(b.item.name, 300) || 'File'}), at: mlTime(b.at) || 1}); }
  return out;
}
// The whole library's part, for migrate(). Something can't be in the library and in the bin at once: the library wins.
function mlClean(d){
  for (const m of [...(d.media || []), ...(d.audio || [])]) mlCleanEntry(m);
  d.mediaFolders = mlCleanFolders(d.mediaFolders); d.mediaCols = mlCleanCols(d.mediaCols);
  const have = new Set([...(d.media || []), ...(d.audio || [])].map(m => m && m.id)); d.mediaBin = mlCleanBin(d.mediaBin).filter(b => !have.has(b.id));
  if (d.settings) { const n = d.settings.binDays; d.settings.binDays = ML_BIN_DAYS.includes(n) ? n : 30; }
  return d;
}
// Every folder in use or kept, with its parents, and how many entries are in it (those of its subfolders too).
function mlFolderTree(entries, kept = []){
  const n = new Map(), add = (f, k) => { const p = f.split('/'); for (let i = 1; i <= p.length; i++) { const q = p.slice(0, i).join('/'); n.set(q, (n.get(q) || 0) + k); } };
  for (const f of kept) add(f, 0); for (const m of entries) if (m.folder) add(m.folder, 1);
  return [...n].map(([path, count]) => ({path, count, depth: path.split('/').length - 1, name: path.split('/').pop()})).sort((a, b) => a.path.localeCompare(b.path, undefined, {numeric: true}));
}
const mlInFolder = (m, f) => !!m.folder && (m.folder === f || m.folder.startsWith(f + '/'));

/* ---- searching: the same in every section of the library ----
   Every word must be found somewhere, in any order; "words in quotes" stay together; -word leaves out. Some words
   ask about something else: tag:christmas, folder:easter, type:video, cat:loop, is:favourite (unused, new, missing,
   broken), size>20mb, longer>3:00. Anything that isn't one of these is an ordinary word. */
const ML_IS = {fav: 'fav', favorite: 'fav', favourite: 'fav', starred: 'fav', unused: 'unused', recent: 'recent', new: 'new', missing: 'missing', broken: 'bad', bad: 'bad'};
function mlQuery(q){
  const out = {words: [], not: [], tag: [], folder: [], type: [], cat: [], is: [], size: null, dur: null, plain: true};
  for (const m of String(q || '').toLowerCase().matchAll(/(-?)(?:(tag|folder|type|cat|category|is):)?(?:"([^"]*)"?|(\S+))/g)) {
    const [, neg, key, quoted, bare] = m, v = (quoted ?? bare ?? '').trim(); if (!v) continue;
    if (key) { const k = key === 'category' ? 'cat' : key, w = k === 'is' ? ML_IS[v] : v; if (w && !neg) { out[k].push(w); out.plain = false; continue; } }
    const c = !neg && quoted === undefined && /^(size|longer|shorter|length)([<>])(.+)$/.exec(v);
    if (c) { const n = c[1] === 'size' ? mlBytes(c[3]) : mlSecs(c[3]); if (n !== null) { if (c[1] === 'size') out.size = [c[2], n]; else out.dur = [c[1] === 'shorter' ? '<' : c[1] === 'longer' ? '>' : c[2], n]; out.plain = false; continue; } }
    if (neg) { out.not.push(v); out.plain = false; } else out.words.push(key ? `${key}:${v}` : v);
  }
  return out;
}
const mlBytes = s => { const m = /^(\d+(?:\.\d+)?)\s*(kb|mb|gb|k|m|g)?$/.exec(s); return m ? +m[1] * ({k: 1024, m: 1048576, g: 1073741824}[(m[2] || 'm')[0]]) : null; };
const mlSecs = s => { const p = /^(?:(\d+):)?(\d+)(s|m)?$/.exec(s); return p ? (p[1] !== undefined ? +p[1] * 60 + +p[2] : +p[2] * (p[3] === 's' ? 1 : 60)) : null; };
// fields: the texts to look in. true when every word is in one of them, and no word to leave out is.
function mlWords(q, fields){
  if (!q.words.length && !q.not.length) return true; const t = fields.map(x => String(x || '').toLowerCase());
  return q.words.every(w => t.some(x => x.includes(w))) && !q.not.some(w => t.some(x => x.includes(w)));
}
// An entry against a search. x: what is known of its file {size, dur, bad, missing, unused}; now: the time
function mlMatch(q, m, x = {}, now = Date.now()){
  const has = (l, v) => l.some(t => String(t).toLowerCase().includes(v));
  if (q.tag.length && !q.tag.every(v => has(m.tags || [], v))) return false;
  if (q.folder.length && !q.folder.every(v => String(m.folder || '').toLowerCase().includes(v))) return false;
  if (q.cat.length && !q.cat.every(v => String(m.cat || '').toLowerCase().includes(v))) return false;
  if (q.type.length && !q.type.some(v => (v.startsWith('pic') || v.startsWith('im') ? 'image' : v.startsWith('vid') ? 'video' : v.startsWith('au') || v.startsWith('so') || v.startsWith('mu') ? 'audio' : v) === (m.type || 'audio'))) return false;
  for (const k of q.is) { if (k === 'fav' && !m.fav) return false; if (k === 'recent' && !(m.used > now - 30 * 864e5)) return false; if (k === 'new' && !(m.added > now - 30 * 864e5)) return false;
    if (k === 'unused' && !x.unused) return false; if (k === 'missing' && !x.missing) return false; if (k === 'bad' && !x.bad) return false; }
  if (q.size) { if (!x.size || (q.size[0] === '>' ? x.size <= q.size[1] : x.size >= q.size[1])) return false; }
  if (q.dur) { const d = x.dur || m.dur; if (!d || (q.dur[0] === '>' ? d <= q.dur[1] : d >= q.dur[1])) return false; }
  return mlWords(q, [m.name, m.file, m.folder, m.cat, ...(m.tags || [])]);
}
const ML_SORTS = [['', 'As added'], ['new', 'Newest first'], ['name', 'Name'], ['used', 'Last used'], ['size', 'Largest first'], ['dur', 'Longest first'], ['folder', 'Folder']];
function mlSort(list, by, info = () => ({})){
  const name = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, {numeric: true, sensitivity: 'base'}), at = new Map(list.map((m, i) => [m, i])), l = [...list];
  const num = f => (a, b) => (f(b) || 0) - (f(a) || 0) || at.get(a) - at.get(b);
  if (by === 'name') return l.sort(name); if (by === 'new') return l.sort((a, b) => (b.added || 0) - (a.added || 0) || at.get(b) - at.get(a)); if (by === 'used') return l.sort(num(m => m.used));
  if (by === 'size') return l.sort(num(m => (info(m.id) || {}).size)); if (by === 'dur') return l.sort(num(m => (info(m.id) || {}).dur || m.dur));
  if (by === 'folder') return l.sort((a, b) => String(a.folder || '\uffff').localeCompare(String(b.folder || '\uffff'), undefined, {numeric: true}) || name(a, b));
  return l;
}

/* ---- the bin ---- */
const mlBinLeft = (b, days, now = Date.now()) => (days ? Math.max(0, Math.ceil((b.at + days * 864e5 - now) / 864e5)) : Infinity);
// Those whose time is over and that nothing needs. `needed(id)`: does anything still use it?
const mlBinDue = (bin, days, needed, now = Date.now()) => (days ? bin.filter(b => b.at + days * 864e5 <= now && !needed(b.id)) : []);

/* ---- duplicates ---- files: [{id, size, hash, added, name}] with the same contents. Groups of two or more, the one to keep first:
   what is used, then a favourite, then the one that was here first. */
function mlDupGroups(files, used = () => 0){
  const by = new Map(); for (const f of files) if (f.hash && f.size) { const k = f.size + ':' + f.hash; (by.get(k) || by.set(k, []).get(k)).push(f); }
  return [...by.values()].filter(g => g.length > 1).map(g => g.sort((a, b) => used(b.id) - used(a.id) || (b.fav ? 1 : 0) - (a.fav ? 1 : 0) || (a.added || 0) - (b.added || 0)));
}
// The content hash of a file, piece by piece, so a long video never has to be in memory whole: SHA-256 of a file up to
// 8 MB; of a larger one, SHA-256 over the SHA-256 of each 8 MB.
const ML_PIECE = 8 * 1048576;
async function mlHash(blob, go = () => true){
  const sha = async b => new Uint8Array(await crypto.subtle.digest('SHA-256', b)), hex = u => [...u].map(x => x.toString(16).padStart(2, '0')).join('');
  if (blob.size <= ML_PIECE) return hex(await sha(await blob.arrayBuffer()));
  const parts = []; for (let i = 0; i < blob.size; i += ML_PIECE) { if (!go()) return ''; parts.push(...await sha(await blob.slice(i, i + ML_PIECE).arrayBuffer())); }
  return hex(await sha(new Uint8Array(parts)));
}
// A file name nobody can use to write somewhere else, with the ending its contents have.
const ML_EXT = {'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'image/avif': 'avif', 'image/bmp': 'bmp', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov', 'video/x-matroska': 'mkv', 'video/ogg': 'ogv',
  'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/flac': 'flac', 'audio/x-flac': 'flac', 'audio/ogg': 'ogg', 'audio/opus': 'opus', 'audio/webm': 'weba'};
function mlFileName(name, mime, taken = new Set()){
  let base = mlLine(name, 150).replace(/[\\/:*?"<>|]/g, '_').replace(/[. ]+$/, '') || 'File', ext = (/\.([a-z0-9]{2,5})$/i.exec(base) || [])[1]; const want = ML_EXT[String(mime || '').split(';')[0].toLowerCase()];
  if (ext) base = base.slice(0, -ext.length - 1); if (!ext || (want && want !== ext.toLowerCase() && !(want === 'jpg' && /^jpe?g$/i.test(ext)))) ext = want || ext || 'bin';
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(base)) base = '_' + base; if (base.startsWith('.')) base = '_' + base.slice(1);
  let out = `${base}.${ext}`; for (let i = 2; taken.has(out.toLowerCase()); i++) out = `${base} (${i}).${ext}`; taken.add(out.toLowerCase()); return out;
}
const mlSize = n => (!n ? '' : n >= 1073741824 ? (n / 1073741824).toFixed(1) + ' GB' : n >= 1048576 ? (n / 1048576).toFixed(n >= 104857600 ? 0 : 1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');

/* ---- a media file to take along (.sancuemedia) ---- the problems with its list, in words (none: []) */
const ML_FILE = 'sanctuarycue-media', ML_FILE_VERSION = 1;
function mlFileProblems(m){
  if (!m || typeof m !== 'object' || Array.isArray(m) || m.format !== ML_FILE) return ['it is not a SanctuaryCue media file'];
  if (typeof m.version === 'number' && m.version > ML_FILE_VERSION) return ['it was saved by a newer version of SanctuaryCue'];
  const out = []; for (const k of ['media', 'audio', 'cols']) if (m[k] !== undefined && !Array.isArray(m[k])) out.push(`its list of ${k} is damaged`);
  if (m.blobs !== undefined && (!m.blobs || typeof m.blobs !== 'object' || Array.isArray(m.blobs))) out.push('its list of files is damaged');
  if (!out.length && ![...(m.media || []), ...(m.audio || [])].length) out.push('it has no pictures, videos or audio in it');
  return out;
}
// An entry from a file: only the fields an entry has, all checked. null: not one that can be used
function mlFileEntry(x, kind){
  if (!x || typeof x !== 'object' || typeof x.id !== 'string' || !ML_ID.test(x.id)) return null;
  const o = {id: x.id, name: mlLine(x.name, 300) || 'File'};
  if (kind === 'media') { if (x.type !== 'image' && x.type !== 'video') return null; o.type = x.type; } else { o.file = mlLine(x.file, 300); if (Number.isFinite(+x.dur) && +x.dur > 0) o.dur = +x.dur; }
  return mlCleanEntry({...o, licence: x.licence, tags: x.tags, folder: x.folder, cat: x.cat, fav: x.fav === true});
}
/* ---- songs that come in ---- which are here already, and which have the title of one here but other words.
   → {add, same: [song here], clash: [{new, here}]} */
const slNorm = t => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();
function songsPlan(list, here){
  const out = {add: [], same: [], clash: []}, by = new Map(), ids = new Map(here.map(s => [s.id, s])); for (const s of here) { const k = slNorm(s.title); (by.get(k) || by.set(k, []).get(k)).push(s); }
  const who = (a, b) => !a.author || !b.author || slNorm(a.author) === slNorm(b.author) || (a.ccli && a.ccli === b.ccli);
  for (const s of list) { if (!s || typeof s !== 'object') continue; const near = [ids.get(s.id), ...(by.get(slNorm(s.title)) || [])].filter(Boolean), same = near.find(x => slNorm(x.text) === slNorm(s.text)); if (same) { out.same.push(same); continue; }
    const like = near.find(x => x.id === s.id || (slNorm(s.title) && who(x, s))); if (like) out.clash.push({new: s, here: like}); else { out.add.push(s); const k = slNorm(s.title); (by.get(k) || by.set(k, []).get(k)).push(s); } }
  return out;
}
/* ---- putting a library right ---- links that lead nowhere are taken off, so that what they were on shows as it does
   without them; ids used twice get a new one. What a person made (words, items, slides) is never removed.
   newId(): a new id. Changes d; returns what was done, in words. */
function libraryRepair(d, newId){
  const said = [], n = {theme: 0, media: 0, list: 0, dup: 0, twin: 0, scene: 0}, have = k => new Set((d[k] || []).map(x => x && x.id)), themes = have('themes'), media = new Set([...have('media'), ...(d.mediaBin || []).map(b => b.id)]), st = d.settings || {};
  for (const k of ['songs', 'services', 'themes', 'media', 'audio', 'presentations', 'youtube', 'layouts', 'scenes', 'svcTemplates', 'screenLayouts']) { const seen = new Map(), l = d[k]; if (!Array.isArray(l)) continue;
    d[k] = l.filter(x => { if (!x || typeof x !== 'object') return false; const o = seen.get(x.id); if (!o) { seen.set(x.id, x); return true; } if (['media', 'audio', 'youtube'].includes(k) || (k === 'presentations' && x.kind === 'visual') || JSON.stringify(o) === JSON.stringify(x)) { n.twin++; return false; } x.id = newId(); n.dup++; return true; }); }
  const theme = (o, k = 'themeId') => { if (o && typeof o[k] === 'string' && o[k] && !themes.has(o[k])) { o[k] = ''; n.theme++; } }, bg = o => { if (o && o.bgMediaId && !media.has(o.bgMediaId)) { delete o.bgMediaId; n.media++; } };
  for (const s of [...(d.services || []), ...(d.svcTemplates || [])]) for (const i of s.items || []) { theme(i); bg(i); if (Array.isArray(i.mediaIds)) { const l = i.mediaIds.filter(x => media.has(x)); n.list += i.mediaIds.length - l.length; i.mediaIds = l; } }
  for (const s of d.songs || []) { theme(s); bg(s); } for (const p of d.presentations || []) theme(p); for (const o of d.outputs || []) theme(o); for (const s of Object.values(st.screens || {})) theme(s);
  if (st.defaultThemeId && !themes.has(st.defaultThemeId) && d.themes && d.themes[0]) { st.defaultThemeId = d.themes[0].id; n.theme++; } for (const k of ['scriptureThemeId', 'streamThemeId']) theme(st, k);
  if (st.logoMediaId && !media.has(st.logoMediaId)) { st.logoMediaId = ''; n.media++; } if (st.sg) for (const x of [st.sg.brand, ...Object.values(st.sg.screens || {})]) if (x && x.mediaId && !media.has(x.mediaId)) { x.mediaId = ''; n.media++; }
  for (const c of d.mediaCols || []) { const l = c.ids.filter(x => media.has(x) || (d.audio || []).some(a => a.id === x)); n.list += c.ids.length - l.length; c.ids = l; }
  const p = (k, one, many) => k && said.push(k === 1 ? one : `${k} ${many}`); p(n.theme, 'a theme that isn’t there: the usual one is used', 'themes that aren’t there: the usual one is used'); p(n.media, 'a background or logo that isn’t there: taken off', 'backgrounds or logos that aren’t there: taken off'); p(n.list, 'an entry of a playlist or collection whose file isn’t there: taken out', 'entries of playlists or collections whose files aren’t there: taken out');
  p(n.twin, 'an entry that was there twice: one is kept', 'entries that were there twice: one of each is kept'); p(n.dup, 'two different things with one id: one has a new id', 'things that shared an id: each has its own now'); return said;
}
