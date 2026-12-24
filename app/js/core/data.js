"use strict";
/* ------------------------------------------------------------------ */
/* CONTROL (operator) view — data                                      */
/* ------------------------------------------------------------------ */
// Pictures, videos, audio and imported Bibles (IndexedDB). Every transaction settles: an aborted one (the disk full,
// the database closed under it) is an error, not a promise that never ends. A failed or closed connection is opened
// again on the next use instead of failing for the rest of the session.
const idb = {
  _db: null, lastError: '',
  open(){
    if (this._db) return this._db;
    const p = this._db = new Promise((res, rej) => { const r = indexedDB.open('sanctuary', 2);
      const drop = () => { if (this._db === p) this._db = null; };
      r.onupgradeneeded = () => { const d = r.result; for (const n of ['media', 'bibles']) if (!d.objectStoreNames.contains(n)) d.createObjectStore(n); };
      r.onsuccess = () => { const d = r.result; d.onversionchange = () => { d.close(); drop(); }; d.onclose = drop; res(d); };
      r.onerror = () => { drop(); rej(idbError(r.error, 'open')); };
      r.onblocked = () => host?.log?.('warn', 'media storage: waiting for another SanctuaryCue window to let go of it'); });
    return p; },
  async tx(mode, fn, store = 'media', again = true){ const db = await this.open(); return new Promise((res, rej) => {
    let t; try { t = db.transaction(store, mode); }
    catch (e) { this._db = null;   // the connection was closed under us: open it again once
      if (again && e && e.name === 'InvalidStateError') return this.tx(mode, fn, store, false).then(res, rej);
      return rej(idbError(e, mode)); }
    const r = fn(t.objectStore(store)), fail = () => { const e = idbError(t.error || (r && r.error), mode); this.lastError = e.message; rej(e); };
    t.oncomplete = () => res(r && r.result); t.onerror = fail; t.onabort = fail; }); },
  // every put is remembered for the next backup (1.36): a picture, drawing, audio file or Bible stored again under the
  // same id (edited, replaced) is sent again even though the backup folder already has a file of that name
  put(k, v, store){ return this.tx('readwrite', s => s.put(v, k), store).then(r => { bkMarkChanged(store === 'bibles' ? `bibles/${k}.json` : `media/${k}`); if (store !== 'bibles' && typeof miForget === 'function') miForget(k); return r; }); },
  get(k, store){ return this.tx('readonly', s => s.get(k), store); },
  del(k, store){ return this.tx('readwrite', s => s.delete(k), store); },
  // several files, all or none (1.39.2: importing a file); [{id, blob}]
  putAll(list){ return !list.length ? Promise.resolve() : this.tx('readwrite', s => { let r; for (const x of list) r = s.put(x.blob, x.id); return r; }).then(() => list.forEach(x => bkMarkChanged(`media/${x.id}`))); },
  delAll(ids){ return !ids.length ? Promise.resolve() : this.tx('readwrite', s => { let r; for (const k of ids) r = s.delete(k); return r; }); }
};
const BK_CHANGED = 'sanctuary-backup-changed';
function bkMarkChanged(key){ try { const m = JSON.parse(localStorage.getItem(BK_CHANGED) || '{}'); m[key] = (m[key] || 0) + 1; localStorage.setItem(BK_CHANGED, JSON.stringify(m)); } catch {} }
function idbError(e, mode){
  const name = e && e.name, full = name === 'QuotaExceededError';
  const err = new Error(full ? 'the disk is full: the picture, video or audio file could not be stored' : `media storage could not be ${mode === 'readonly' ? 'read' : mode === 'open' ? 'opened' : 'written'} (${name || 'error'}${e && e.message ? ': ' + e.message : ''})`);
  err.code = name || 'error'; host?.log?.('warn', 'media storage: ' + err.message); return err;
}

const GRADIENTS = [['Midnight','linear-gradient(135deg,#0f2027,#203a43,#2c5364)'],['Ember','linear-gradient(135deg,#2b0a0a,#7a1f0f,#c0561e)'],
  ['Violet dusk','linear-gradient(135deg,#1d1135,#4b2a7a,#9a4f9e)'],['Forest','linear-gradient(135deg,#0b1f14,#1f4d33,#4f7d4a)'],
  ['Ocean','linear-gradient(135deg,#02343f,#0a6c7a,#2fb5b5)'],['Sunrise','linear-gradient(135deg,#3b1d3f,#c0564a,#f2a65a)'],['Charcoal','linear-gradient(180deg,#232526,#414345)']];
const DEFAULT_THEMES = [
  {id:'classic', name:'Classic', font:'Georgia, "Times New Roman", serif', size:96, color:'#ffffff', align:'center', valign:'middle', upper:false, shadow:true, bold:false, box:false, pad:120},
  {id:'modern', name:'Modern Bold', font:'"Segoe UI", Arial, sans-serif', size:100, color:'#ffffff', align:'center', valign:'middle', upper:true, shadow:true, bold:true, box:false, pad:120},
  {id:'lower', name:'Lower Third (livestream)', font:'"Segoe UI", Arial, sans-serif', size:60, color:'#ffffff', align:'center', valign:'bottom', upper:false, shadow:false, bold:true, box:true, pad:50},
  {id:'scripture', name:'Scripture', font:'Georgia, "Times New Roman", serif', size:76, color:'#fbf3e0', align:'left', valign:'middle', upper:false, shadow:true, bold:false, box:false, pad:140},
  {id:'midnight', name:'Midnight', font:'"Segoe UI", Arial, sans-serif', size:96, color:'#ffffff', align:'center', valign:'middle', upper:false, shadow:true, bold:true, box:false, pad:120, bg:{kind:'color', color:GRADIENTS[0][1]}},
  {id:'ember', name:'Ember', font:'Georgia, "Times New Roman", serif', size:96, color:'#fff4e6', align:'center', valign:'middle', upper:false, shadow:true, bold:false, box:false, pad:120, bg:{kind:'color', color:GRADIENTS[1][1]}},
  {id:'violet', name:'Violet Dusk', font:'"Segoe UI", Arial, sans-serif', size:100, color:'#ffffff', align:'center', valign:'middle', upper:true, shadow:true, bold:true, box:false, pad:120, bg:{kind:'color', color:GRADIENTS[2][1]}},
  {id:'ocean', name:'Ocean', font:'"Trebuchet MS", sans-serif', size:96, color:'#ffffff', align:'center', valign:'middle', upper:false, shadow:true, bold:true, box:false, pad:120, bg:{kind:'color', color:GRADIENTS[4][1]}}
];
const SAMPLE_SONGS = [
  {id:'amazing', title:'Amazing Grace', author:'John Newton', copyright:'Public domain', ccli:'', themeId:'', lines:'',
   arrangements:[{id:'ag-short', name:'Short (1, 2, 4)', order:['Verse 1','Verse 2','Verse 4']}], text:
`[Verse 1]
Amazing grace! How sweet the sound
That saved a wretch like me!
I once was lost, but now am found;
Was blind, but now I see.

[Verse 2]
'Twas grace that taught my heart to fear,
And grace my fears relieved;
How precious did that grace appear
The hour I first believed.

[Verse 3]
Through many dangers, toils and snares,
I have already come;
'Tis grace hath brought me safe thus far,
And grace will lead me home.

[Verse 4]
When we've been there ten thousand years,
Bright shining as the sun,
We've no less days to sing God's praise
Than when we'd first begun.`},
  {id:'doxology', title:'Doxology', author:'Thomas Ken', copyright:'Public domain', ccli:'', themeId:'', lines:'', arrangements:[], text:
`[Chorus]
Praise God, from whom all blessings flow;
Praise Him, all creatures here below;
Praise Him above, ye heavenly host;
Praise Father, Son, and Holy Ghost.`}
];
const SAMPLE_PRES = [{id:'welcome', title:'Welcome & Announcements', themeId:'midnight', text:
`[Welcome]
Welcome to Our Church
We're glad you're here

[Announcements]
Men's Breakfast
Saturday · 8 am

[Announcements]
Youth Group
Wednesdays · 7 pm`}];
const DEFAULT_TEMPLATES = ['Nursery: parent of #{number}, please come to the nursery', 'Vehicle {plate}: your lights are on', 'Welcome! Our service begins shortly', 'Please silence your phones'];

function freshDB(){
  const svc = {id:uid(), name:'Sunday Service', items:[
    {id:uid(), type:'header', title:'Pre-service'},
    {id:uid(), type:'text', title:'Welcome', text:'Welcome!\nWe\'re glad you\'re here.\n\nService begins shortly'},
    {id:uid(), type:'header', title:'Worship'},
    {id:uid(), type:'song', songId:'amazing'},
    {id:uid(), type:'song', songId:'doxology'}]};
  return {songs: structuredClone(SAMPLE_SONGS), services:[svc], currentServiceId: svc.id, themes: structuredClone(DEFAULT_THEMES), media: [], ccliLog: [], presentations: structuredClone(SAMPLE_PRES),
    settings: {churchName:'Our Church', logoMediaId:'', defaultThemeId:'classic', linesPerSlide:0, transition:400, fadeMs:400, ccliLicense:'', showCcli:false,
      msgTemplates: DEFAULT_TEMPLATES, streamKey:'#00b140', streamThemeId:'lower', streamFull:false, reviewMode:false, themesV2:true, libHeight:340,
      screens: {output: {display:'auto', aspect:'16:9'},
        alt: {enabled:false, display:'auto', aspect:'16:9', themeId:'', showBg:true, showAlerts:true, showLogo:true, showTimer:true},
        foldback: {enabled:false, display:'auto', layout:'current-next', scale:100, clock:true, timer:true, labels:true},
        foldback2: {enabled:false, display:'auto', layout:'current', scale:100, clock:true, timer:true, labels:true}}}};
}
function migrate(d){
  const f = freshDB();
  d.songs ||= []; d.services = d.services?.length ? d.services : f.services; d.themes = d.themes?.length ? d.themes : DEFAULT_THEMES;
  const hadV2 = !!(d.settings && d.settings.themesV2);
  d.media ||= []; d.designs ||= []; d.cameras ||= []; d.layouts ||= []; d.scenes ||= []; d.audio ||= []; d.youtube ||= []; d.bibles ||= []; d.ccliLog ||= []; d.svcTemplates ||= [];
  if (!d.songUse) { d.songUse = {}; for (const x of d.ccliLog) if (x.songId && x.date) { const l = d.songUse[x.songId] ||= []; if (!l.includes(x.date)) l.push(x.date); } Object.values(d.songUse).forEach(l => l.sort()); } d.presentations ||= structuredClone(SAMPLE_PRES); d.presentations = d.presentations.map(p => p && p.kind === 'visual' ? pdCleanEntry(p) : p); /* 1.39: visual presentations' entries checked */ d.settings = {...f.settings, ...(d.settings || {})};
  const sc0 = f.settings.screens, sc = d.settings.screens || {};
  if (!d.settings.camBoxV1) { d.settings.camBoxV1 = true;   // the Live cameras box (1.28) starts hidden until the first camera is added
    if (!d.cameras.length) { const p = d.settings.panels ||= {}; p.hidden ||= []; if (!p.hidden.includes('cam')) p.hidden.push('cam'); } }
  d.settings.screens = {output: {...sc0.output, ...sc.output}, alt: {...sc0.alt, ...sc.alt}, foldback: {...sc0.foldback, ...sc.foldback}, foldback2: {...sc0.foldback2, ...sc.foldback2}};
  if (!hadV2) { for (const t of DEFAULT_THEMES) if (t.bg && !d.themes.some(x => x.id === t.id)) d.themes.push(structuredClone(t)); d.settings.themesV2 = true; }
  mlClean(d);   // 1.46: folders, collections, the recycle bin
  d.people = peopleClean(d.people); d.recur = recurClean(d.recur); for (const s of [...d.services, ...d.svcTemplates]) planCleanService(s);   // 1.43: planning
  // 1.41: the livestream's graphics, speakers, timed lower thirds, output presets, and the OBS rules, checked
  { const st = d.settings; { const v = volClean(st.vol, {old: !!(st.volOn || st.volStart || st.volPin)}); if (v) st.vol = v; else delete st.vol; }   // 1.45: the volunteer screen
    if (st.mix !== undefined) st.mix = mixClean(st.mix); d.mixPresets = mixCleanPresets(d.mixPresets);   // 1.42: the sound mixer
    st.sg = sgClean(st.sg); d.sgSpeakers = sgCleanSpeakers(d.sgSpeakers); d.sgPresets = sgCleanPresets(d.sgPresets); d.pdParts = pdCleanParts(d.pdParts);
    if (st.obs !== undefined) { const o = obsClean(st.obs); if (o) st.obs = o; else delete st.obs; }
    for (const s of d.services) if (s && s.ltCues !== undefined) { s.ltCues = ltCuesClean(s.ltCues); if (!s.ltCues.length) delete s.ltCues; }
    if (!st.sgBoxV1) { st.sgBoxV1 = true; if (!(st.obs && st.obs.on) && !st.streamFull) { const p = st.panels ||= {}; p.hidden ||= []; if (!p.hidden.includes('strm')) p.hidden.push('strm'); } } }   // the Livestream box starts hidden for churches that don't stream
  d.outputs = outNormalize(d.outputs);   // 1.37: the four screens as built-in outputs, and the church's own outputs, checked
  // 1.38: the church's screen layouts, checked (an unusable one is dropped, not guessed at); a built-in screen's layout
  // is its layoutId ('' = drawn as before)
  d.screenLayouts = slNormalize(d.screenLayouts);
  for (const k of ['output', 'alt', 'foldback', 'foldback2']) { const sc = d.settings.screens[k]; sc.layoutId = typeof sc.layoutId === 'string' && OUT_LAYOUT_RE.test(sc.layoutId) ? sc.layoutId : ''; }
  d.songs.forEach(s => { s.arrangements ||= []; s.lines ??= ''; s.copyright ??= ''; });
  if (!d.services.find(s => s.id === d.currentServiceId)) d.currentServiceId = d.services[0].id;
  d.dbv = Math.max(DB_VERSION, +d.dbv || 0);
  return d;
}
let db, DB_DAMAGED = '';
/* How the library is stored. Whole, as JSON, in 'sanctuary-db'. In a big one (BIG_LIB characters) that is not done at every
   change: it held up cameras, slides and the messages between windows (1.46: the mixer and branding; 1.46.1: everything).
   What changed since the library was last stored whole is written beside it instead, in 'sanctuary-db-aside': one value,
   so a crash leaves either all of a change or none of it. Once that is larger than ASIDE_PIECE it is closed as a numbered
   piece ('sanctuary-db-aside-1', -2 …) and what changes from then on starts a new one, so a save after eight hours writes
   no more than one after a minute. Each names the library it belongs to (storedMark) and how many pieces come before it, and
   is used with nothing else. When the pieces grow large they are made one again (a layout changed fifty times is in them
   fifty times). The library is stored whole again, and the changes with it cleared, when they grow large, when SanctuaryCue
   closes, and when nothing is on (libTidy): so what an older version, or a copy of the file, finds is up to date. During a
   service they may grow larger (ASIDE_LIVE): a library stored whole is sent to every open window, and in the 8-hour test
   that held the console up for 0.75 s. */
const ASIDE_KEY = 'sanctuary-db-aside', ASIDE_BAD = 'sanctuary-db-aside-unread', BIG_LIB = 1e6, ASIDE_MAX = 1.5e6, ASIDE_LIVE = 6e6, ASIDE_PIECE = 48e3;
const ASIDE = {mix: d => d.settings, sg: d => d.settings, songUse: d => d, ccliLog: d => d};   // 1.46.0's form, read once after an update
let storedMark = '', storedSnap = null, asideOn = false;   // storedSnap: the library as 'sanctuary-db' has it (a big one only)
let asideP = {n: 0, chars: 0, snap: null};   // the closed pieces: how many, how long together, and the library with them taken in (null: storedSnap);
                                             // next: when to see again whether they can be made one
const somethingOn = () => (typeof anyScreenOpen === 'function' && anyScreenOpen()) || (typeof recNow !== 'undefined' && !!recNow.on);
const asideKey = i => ASIDE_KEY + '-' + i;
// from the last to the first, so what is left after a crash never has a gap
function asideDrop(from = 1){ let n = from - 1; while (localStorage.getItem(asideKey(n + 1)) !== null) n++; for (; n >= from; n--) localStorage.removeItem(asideKey(n)); }
const libMark = j => { let h = 2166136261, g = 5381; for (let i = 0; i < j.length; i++) { const c = j.charCodeAt(i); h = Math.imul(h ^ c, 16777619); g = Math.imul(g, 33) + c | 0; } return j.length + ':' + (h >>> 0) + ':' + (g >>> 0); };
function libMark146(j){ let h = 2166136261; for (let i = 0, step = Math.max(1, Math.floor(j.length / 65536)); i < j.length; i += step) h = Math.imul(h ^ j.charCodeAt(i), 16777619); return j.length + ':' + (h >>> 0); }
function asideRead(d, raw){
  if (!d || !d.settings) return d; storedMark = ''; storedSnap = null; asideOn = false; asideP = {n: 0, chars: 0, snap: null}; const t = localStorage.getItem(ASIDE_KEY); if (raw.length < BIG_LIB && !t && localStorage.getItem(asideKey(1)) === null) return d;
  storedMark = libMark(raw); storedSnap = lpSnap(d); const pieces = []; for (let i = 1, p; (p = localStorage.getItem(asideKey(i))) !== null; i++) pieces.push(p);
  if (!t && !pieces.length) return d;
  try { const a = t ? JSON.parse(t) : null, mine = a && typeof a === 'object' && a.v === 2 && a.of === storedMark && a.delta ? a : null;
    if (mine && mine.all) asideDrop();   // stopped while the pieces were made one: this has all of them
    else for (const p of pieces) { const x = JSON.parse(p); if (x.of !== storedMark || x.n !== asideP.n) { asideDrop(asideP.n + 1); break; }   // of another library
      d = lpApply(d, x.delta); asideP.n++; asideP.chars += p.length; asideOn = true; }
    if (asideP.n) asideP.snap = lpSnap(d, storedSnap);
    if (mine) { const n = mine.n || 0; if (n > asideP.n) throw new Error('a piece of the changes is missing'); if (n === asideP.n) { d = lpApply(d, mine.delta); asideOn = true; } }   // fewer: it was closed as a piece just before a crash
    else if (a && !asideP.n && a.of === libMark146(raw) && a.set && typeof a.set === 'object') { for (const k in ASIDE) if (Object.hasOwn(a.set, k)) ASIDE[k](d)[k] = a.set[k]; asideOn = true; } }
  catch (e) { // can't happen to values that were written whole; kept, and said, rather than lost without a word
    d = JSON.parse(raw); asideOn = false; asideP = {n: 0, chars: 0, snap: null}; try { localStorage.setItem(ASIDE_BAD, pieces.length ? JSON.stringify([...pieces, t]) : t); asideDrop(); } catch {} if (typeof host !== 'undefined' && host) host.log?.('error', 'the latest changes to the library could not be read: ' + (e && e.message || e)); }
  return d; }
// The changes since the library was stored whole. False: they are too many, or can't be written; then the whole library is.
function asideWrite(s){ if (!storedMark || !storedSnap || SAVE_ERROR) return false;
  const most = Math.min(ASIDE_MAX, storedSnap.length / 3), put = (key, delta, all) => localStorage.setItem(key, `{"v":2,"of":${JSON.stringify(storedMark)},"n":${asideP.n}${all ? ',"all":1' : ''},"delta":${delta}}`);
  let x = lpDelta(s, asideP.snap || storedSnap);
  try {
    if (asideP.chars + x.length > (somethingOn() && asideP.next || most)) { const all = asideP.n ? lpDelta(s, storedSnap) : x;
      if (asideP.n && all.length <= most * .75) { x = all; asideP = {n: 0, chars: 0, snap: null}; put(ASIDE_KEY, x || '{"set":[],"gone":[]}', true); asideDrop(); }
      else { const far = Math.min(ASIDE_LIVE, storedSnap.length); if (!somethingOn() || asideP.chars + x.length > far) return false; asideP.next = Math.min(far, (asideP.chars + x.length) * 1.5); } }
    if (x.length > ASIDE_PIECE) { put(asideKey(asideP.n + 1), x); localStorage.removeItem(ASIDE_KEY); asideP = {n: asideP.n + 1, chars: asideP.chars + x.length, snap: s, next: asideP.next}; }
    else if (x) put(ASIDE_KEY, x); else if (asideOn) localStorage.removeItem(ASIDE_KEY);
    asideOn = !!x || asideP.n > 0; return true; }
  catch { return false; } }   // the whole library is stored then, and clears them all
// The screens, the Stream window, the foldback and the Production window get all they show from the console: they don't
// read the library (1.46.1; each kept a copy of all of it, private notes too, and was sent every change to it).
const HAS_LIB = typeof VIEW === 'undefined' || VIEW === 'control';
// A stored library that can't be read is kept, as it was, under its own name before the app starts with a fresh one,
// so nothing is lost by the next save (Settings tells the person, and the diagnostic log has the reason).
{ const raw = HAS_LIB ? localStorage.getItem('sanctuary-db') : null;
  try { db = migrate(asideRead(JSON.parse(raw), raw) || freshDB()); }
  catch (err) { db = migrate(freshDB()); storedMark = ''; storedSnap = null; asideOn = false; asideP = {n: 0, chars: 0, snap: null}; if (raw) { DB_DAMAGED = String(err && err.message || err);
    try { localStorage.setItem('sanctuary-db-damaged-' + new Date().toISOString().slice(0, 19).replace(/:/g, '-'), raw); } catch {} } } }
if (HAS_LIB) setTimeout(() => { if (UNDO.cur === null) UNDO.cur = lpSnap(db, storedSnap); });
/* Undo / redo: a copy of the library is kept before each change (changes within a second count as one). The copies are
   LpSnap (library-parts.js): what didn't change is shared between them; JSON.parse(copy) gives the library. */
// The designed presentations' decks are not in it: publishing is not undone here (the designer's Earlier versions does
// that), and undoing a restore brings their decks back too (1.39.2; presentations/store.js pdReplaceLibrary, undoRedo).
const UNDO = {past: [], future: [], cur: null, t: 0, max: 40, maxChars: 60e6, busy: false};
function saveNoUndo(){ const a = UNDO.applying; UNDO.applying = true; try { save(); } finally { UNDO.applying = a; } }
// Only these parts of the library changed (its top-level names; 'mix' and 'sg' are settings): the rest isn't looked at,
// and it is stored at once.
function savePart(...ks){ save.only = ks.map(k => k === 'mix' || k === 'sg' ? 'settings' : k); try { save(); } finally { save.only = null; } }
function save(){ const s = lpSnap(db, UNDO.cur, save.only); if (save.only) save.unseen = true; else save.unseen = false;
  if (UNDO.cur !== null && s !== UNDO.cur && !UNDO.applying) { if (Date.now() - UNDO.t > 1000) UNDO.past.push(UNDO.cur); UNDO.future = []; UNDO.t = Date.now(); }
  // up to 40 steps; fewer when they hold a lot between them (whole libraries, after a restore), but at least 10
  { let held = 0; for (const x of UNDO.past) held += x.own; while (UNDO.past.length > UNDO.max || (UNDO.past.length > 10 && held > UNDO.maxChars)) held -= UNDO.past.shift().own; }
  UNDO.cur = s; renderUndoBtns(); saveWrite(s); pushRemote(); if (VIEW === 'control') localStorage.setItem('sanctuary-backup-dirty', '1');
  if (host && host.flushStorage) { clearTimeout(save._f); save._f = setTimeout(() => host.flushStorage(), 1500); } }   // write to disk soon, not whenever Chromium gets round to it

/* Several saves in quick succession (typing, dragging) write to disk once. Anything waiting is written straight away when the window closes. */
let SAVE_PENDING = null, SAVE_ERROR = '', savedAt = 0;
function saveWrite(s){ savedAt = Date.now(); if (s.length < BIG_LIB) { SAVE_PENDING = null; storeWhole(s); return; }
  if (save.only && SAVE_PENDING === null && asideWrite(s)) return;
  SAVE_PENDING = s; clearTimeout(saveWrite._t); saveWrite._t = setTimeout(saveFlush, 250); }
function saveFlush(){ clearTimeout(saveWrite._t); if (SAVE_PENDING === null) return; const s = SAVE_PENDING; SAVE_PENDING = null; if (s.length < BIG_LIB || !asideWrite(s)) storeWhole(s); }
function storeWhole(s){ if (!storeLibrary(String(s))) return false; storedSnap = s.length < BIG_LIB ? null : s; return true; }
// The library whole again, with the changes beside it taken in (a look at all of it first, if a save only looked at parts).
function saveWhole(){ const waits = SAVE_PENDING !== null; clearTimeout(saveWrite._t); SAVE_PENDING = null;
  if (save.unseen) { save.unseen = false; const s = lpSnap(db, UNDO.cur); if (s !== UNDO.cur) { UNDO.cur = s; return storeWhole(s); } }
  return !(asideOn || waits) || storeWhole(UNDO.cur); }
// ... when nothing is on: no screen open, nothing recorded, nothing changed for half a minute.
function libTidy(){ if (!asideOn || !HAS_LIB || REHEARSAL || Date.now() - savedAt < 30000 || somethingOn() || document.querySelector('.modal.open')) return false; return saveWhole(); }
if (HAS_LIB) setInterval(libTidy, 60000);
// The one place the library is written. If it can't be (storage full), the stored library stays as it was (the
// browser writes all of it or none), the operator is told once, and it is tried again in 30 s and at every change.
function storeLibrary(j){
  try { localStorage.setItem('sanctuary-db', j); storedMark = j.length < BIG_LIB ? '' : libMark(j); storedSnap = null; if (asideOn || asideP.n) { asideDrop(); localStorage.removeItem(ASIDE_KEY); asideOn = false; } asideP = {n: 0, chars: 0, snap: null};
    if (SAVE_ERROR) { SAVE_ERROR = ''; host?.log?.('info', 'library saved again'); if (VIEW === 'control') toast('Your library is being saved again'); }
    return true; }
  catch (e) { const first = !SAVE_ERROR;
    SAVE_ERROR = e && e.name === 'QuotaExceededError' ? `the library (${(j.length / 1048576).toFixed(1)} MB) is too big for SanctuaryCue's storage` : String(e && e.message || e);
    if (first) { host?.log?.('error', 'library could not be saved: ' + SAVE_ERROR);
      if (VIEW === 'control') modal('⚠ Changes are not being saved', `<p>SanctuaryCue could not save your library: ${esc(SAVE_ERROR)}.</p><p>What you see is still here until you close SanctuaryCue, and your last saved library is safe. <b>Make a backup now</b> (🛟 Backups → Back up now), then remove things you no longer need (old schedules, unused songs or presentations) and it will save again by itself.</p>`); }
    clearTimeout(storeLibrary._t); storeLibrary._t = setTimeout(() => { if (SAVE_ERROR && SAVE_PENDING === null) { saveNoUndo(); saveFlush(); } }, 30000);
    return false; }
}
window.addEventListener('pagehide', saveFlush); window.addEventListener('beforeunload', saveFlush);
const live = {itemId:null, index:-1, slides:[], bg:{kind:'none'}, cams:{}, outputOff:false, clearText:false, clearBg:false, logo:false, bug:false, black:false, message:'', stageMsg:'',
  notesOn:false, notesPage:0, notesPages:0, ticker:null,
  timer:{label:'Countdown', remaining:300, endAt:null, running:false, showOnOutput:false}};
const ui = {tab:'songs', songView:'all', selItemId:null, preview:null, cue:null, songQ:'', mediaQ:'', mediaF:'all', presQ:'', presF:'',
  bible:{tr2: db.settings.bibleTr2 || '', ref:'', tr: db.settings.bibleTr && (!db.settings.bibleTr.startsWith('local:') || db.bibles.some(x => 'local:' + x.id === db.settings.bibleTr)) ? db.settings.bibleTr : 'kjv',
    verses:[], sel:new Set(), reference:'', lastKey:''}};

const svc = () => db.services.find(s => s.id === db.currentServiceId) || db.services[0];
const song = id => db.songs.find(s => s.id === id);
const theme = id => db.themes.find(t => t.id === id) || db.themes.find(t => t.id === db.settings.defaultThemeId) || db.themes[0];
const mediaItem = id => db.media.find(m => m.id === id);
const audioPlaying = () => !!(AP.el && !AP.el.paused);
const pres = id => db.presentations.find(p => p.id === id);
/* The song / presentation / text item that owns an item's words, formatting and timing. */
function docOf(it){ if (!it) return null; if (it.type === 'song') return song(it.songId) || null; if (it.type === 'presentation') return pres(it.presId) || null; return it.type === 'text' ? it : null; }
function itemTheme(it){ const base = theme(it ? itemThemeId(it) : ''), d = docOf(it), f = d?.fmt; const t = f && Object.keys(f).length ? {...base, ...f} : base; return d && d.hideText ? {...t, hideText: true} : t; }
const themeBg = it => { if (!it || it.type === 'media' || it.type === 'playlist') return null; const d = docOf(it);
  if (d && d.bg && d.bg.kind) return d.bg.kind === 'none' ? null : d.bg;
  const b = theme(itemThemeId(it)).bg; return b && b.kind && b.kind !== 'none' ? b : null; };
function itemTransition(it){ const t = docOf(it)?.transition; if (t && t.mode === 'cut') return 0; if (t && t.mode) return +t.ms || 400; return +db.settings.transition || 0; }
const itemTrMode = it => { const m = docOf(it)?.transition?.mode; return m && m !== 'cut' && m !== 'fade' ? m : ''; };
const TRANSITIONS = [['', 'Default'], ['cut', 'Cut'], ['fade', 'Fade'], ['slide', 'Push'], ['rise', 'Rise'], ['zoom', 'Zoom'], ['blur', 'Blur'], ['wipe', 'Wipe']];
function findItem(id){ if (ui.preview && ui.preview.id === id) return ui.preview; return svc()?.items.find(i => i.id === id); }

/* Split lyrics into slides. Blank line = new stanza; [Label] or "Verse 1" names a section;
   a line of --- forces a split; maxLines > 0 reflows each stanza into chunks of that many lines. */
function parseSong(text, maxLines){
  const out = []; let label = '';
  for (const block of String(text||'').replace(/\r/g,'').split(/\n\s*\n/)) {
    let lines = block.split('\n').map(s => s.trim()).filter(Boolean); if (!lines.length) continue;
    const m = (!isChordTok(lines[0]) && lines[0].match(/^\[(.+)\]$/)) || (SECTION_RE.test(lines[0]) ? [0, lines[0].replace(/:$/, '')] : null);
    if (m) { label = m[1].trim(); lines = lines.slice(1); }
    const chunks = [[]];
    for (const l of lines) { if (/^-{3,}$/.test(l)) chunks.push([]); else chunks[chunks.length-1].push(l); }
    for (const c of chunks) { if (!c.length) continue;
      const n = maxLines > 0 ? maxLines : c.length;
      for (let i = 0; i < c.length; i += n) out.push({label, text: c.slice(i, i+n).join('\n')}); }
  }
  return out;
}
function songGroups(s){ return [...new Set(parseSong(s.text, 0).map(x => x.label).filter(Boolean))]; }
function itemTitle(it){
  if (!it) return '';
  if (it.type === 'song') { const s = song(it.songId); if (!s) return '(missing song)'; const a = (s.arrangements||[]).find(a => a.id === it.arrangementId); return s.title + (a ? ` (${a.name})` : ''); }
  if (it.type === 'presentation') return pres(it.presId)?.title || '(missing presentation)';
  if (it.type === 'media') return mediaItem(it.mediaId)?.name || (db.mediaBin.some(b => b.id === it.mediaId) ? `${db.mediaBin.find(b => b.id === it.mediaId).item.name} (in the recycle bin)` : '(missing media)');
  if (it.type === 'audio') return audioItem(it.audioId)?.name || '(missing audio)';
  if (it.type === 'youtube') return ytItem(it.ytId)?.title || '(missing video)';
  if (it.type === 'countdown') return it.mode === 'time' ? 'Countdown to ' + clock12(it.time) : fmtTime((+it.mins || 0) * 60000) + ' countdown';
  return it.title || it.ref || 'Untitled';
}
function itemThemeId(it){ if (it.themeId) return it.themeId; if (it.type === 'song') return song(it.songId)?.themeId || ''; if (it.type === 'scripture') return scriptureThemeId(); if (it.type === 'presentation') return pres(it.presId)?.themeId || ''; return ''; }
function songInfoText(it){ const s = it && song(it.songId); if (!s) return ''; const semis = +it.transpose || 0;
  const k = s.key ? (semis ? `Key ${transposeKey(s.key, semis)} (written in ${s.key})` : `Key ${s.key}`) : (semis ? `${semis > 0 ? '+' : ''}${semis} semitones` : '');
  return [k, s.tempo ? s.tempo + ' BPM' : '', s.timeSig || ''].filter(Boolean).join(' · '); }
function songCredit(s){
  return [[s.title, s.author].filter(Boolean).join(' - '),
    [s.copyright, s.ccli && 'CCLI Song # ' + s.ccli, db.settings.ccliLicense && 'CCLI License # ' + db.settings.ccliLicense].filter(Boolean).join(' · ')].filter(Boolean).join('\n');
}
const blankEndOn = s => s.blankEnd === 'yes' || (s.blankEnd !== 'no' && !!db.settings.blankEnd);
const creditMode = s => s.credit || (db.settings.showCcli ? 'first' : 'none');
function linesFor(kind, d, override){ const lv = override ?? d.lines; return (lv === undefined || lv === null || lv === '') ? (kind === 'song' ? (+db.settings.linesPerSlide || 0) : 0) : +lv; }
/* Slides of a song ('song'), presentation ('pres') or text item ('text'). */
function docSlides(kind, d, arrangementId, linesOverride, semis){
  let sl = parseSong(d.text, linesFor(kind, d, linesOverride));
  if (kind === 'song' && hasChords(d.text)) sl = sl.map(x => hasChords(x.text) ? {...x, chords: transposeChords(x.text, semis || 0, d.key), text: stripChords(x.text)} : x);
  if (kind !== 'song') return sl.map(x => ({...x, label: x.label || (kind === 'pres' ? 'Slide' : 'Text')}));
  const arr = (d.arrangements || []).find(a => a.id === arrangementId);
  if (arr) { const g = {}; sl.forEach(x => (g[(x.label||'').toLowerCase()] ||= []).push(x)); sl = arr.order.flatMap(l => g[l.toLowerCase()] || []); }
  const cm = creditMode(d);
  if (cm !== 'none' && sl.length) { const c = songCredit(d); sl = sl.map((x, i) => cm === 'all' || i === 0 ? {...x, foot: c} : x); }
  return sl;
}
function slidesFor(it){
  if (!it) return [];
  if (it.type === 'song') { const s = song(it.songId); if (!s) return [];
    const sl = docSlides('song', s, it.arrangementId, it.lines, +it.transpose || 0);
    return sl.length && blankEndOn(s) ? [...sl, {label: 'Blank', text: '', blank: true}] : sl; }
  if (it.type === 'scripture') return it.verses.map(v => it.translation2 && v.text2 ? {label:'Scripture', text: v.text.trim(), text2: v.text2.trim(), tr1: it.translation.toUpperCase(), tr2: it.translation2.toUpperCase(), ref: `${v.ref} (${it.translation.toUpperCase()} · ${it.translation2.toUpperCase()})`}
    : {label:'Scripture', text: v.text.trim(), ref: `${v.ref} (${it.translation.toUpperCase()})`});
  if (it.type === 'text') return docSlides('text', it);
  if (it.type === 'presentation') { const p = pres(it.presId); return p ? (p.kind === 'visual' ? pdSlidesFor(p) : p.pptx ? pptSlides(p) : docSlides('pres', p)) : []; }
  if (it.type === 'media') { const m = mediaItem(it.mediaId); return m ? [{label:'Media', text:'', media: m}] : []; }
  if (it.type === 'playlist') return playlistMedia(it).map(m => ({label: (m.type === 'video' ? '🎞 ' : '') + m.name, text: '', media: it.fit === 'contain' ? {...m, fit: 'contain'} : m}));
  if (it.type === 'youtube') { const y = ytItem(it.ytId); return y ? [{label:'YouTube', text:'', ytTitle: y.title, yt: {vid: y.vid, start: +y.start || 0, end: +y.end || 0}}] : []; }
  if (it.type === 'countdown') return [{label:'Countdown', text: it.text || '', cd: {mode: it.mode, time: it.time, mins: +it.mins || 0, atZero: it.atZero || 'hold', endText: it.endText || ''}}];
  return [];
}
/* Next/previous position, flowing across schedule items. */
function nextPos(itemId, index, dir = 1){
  const it = findItem(itemId); if (!it) return null;
  const ni = index + dir, n = slidesFor(it).length;
  if (ni >= 0 && ni < n) return {itemId, index: ni};
  const items = svc().items.filter(i => i.type !== 'header'); const k = items.findIndex(i => i.id === itemId);
  if (k < 0) return null;
  for (let j = k + dir; j >= 0 && j < items.length; j += dir) { const tn = slidesFor(items[j]).length; if (tn) return {itemId: items[j].id, index: dir > 0 ? 0 : tn - 1}; }
  return null;
}
const slideAt = p => { const it = p && findItem(p.itemId); return it ? slidesFor(it)[p.index] || null : null; };

