"use strict";
/* --- Visual presentations (1.39): where decks are kept. -------------------------------------------------------------
   The library (localStorage, about 10 MB in all) keeps a small entry per visual presentation in db.presentations
   ({id, title, kind: 'visual', rev, slides, canvas, tags, folder, fav, usedAt, created, modified}). The decks are in
   their own IndexedDB database, 'sanctuary-decks', store 'decks' (a database of their own, so going back to an
   earlier SanctuaryCue still opens the media database it knows):
     <id>          the published deck: what the screens show
     <id>:draft    {deck, saved}: the draft, saved as the designer goes (and found again after a crash)
     <id>:v:<rev>  earlier published decks, the last PD_LIMITS.versions kept
     <id>:gone     {at}: the presentation was removed from the library; its records go 30 days later
     ~gen, ~set:…  which library these decks belong to, and the decks from before a restore (1.39.2, see below)
   Every write goes through one queue (pdQueue), so an autosave, a publish and a discard never overlap, and is written
   to the disk before it counts as done.
   Publishing is one transaction (the new published deck and its version record); only once it has been written are
   the entry and the in-memory copy (PD_PUB) changed. A published deck newer than its entry (the app stopped in
   between) is adopted at the next start. Console only. --- */
const PD_PUB = new Map();   // id → published deck (cleaned), for slidesFor()
const PD_LIVE = new Map();  // id → {rev, slides}: pdLiveSlides of the published deck, made again when it changes
let PD_READY = null;        // a promise: every visual presentation's published deck loaded
const pdDb = {
  _db: null,
  open(){
    if (this._db) return this._db;
    const p = this._db = new Promise((res, rej) => { const r = indexedDB.open('sanctuary-decks', 1);
      const drop = () => { if (this._db === p) this._db = null; };
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('decks')) r.result.createObjectStore('decks'); };
      r.onsuccess = () => { const d = r.result; d.onversionchange = () => { d.close(); drop(); }; d.onclose = drop; res(d); };
      r.onerror = () => { drop(); rej(r.error || new Error('presentation storage could not be opened')); }; });
    return p; },
  // fn(store) may issue several requests; resolves with the last request's result once the transaction is written
  async tx(mode, fn, again = true){ const d = await this.open(); return new Promise((res, rej) => {
    let t; try { t = d.transaction('decks', mode, mode === 'readwrite' ? {durability: 'strict'} : undefined); }
    catch (e) { this._db = null; if (again && e && e.name === 'InvalidStateError') return this.tx(mode, fn, false).then(res, rej); return rej(e); }
    let last; const r = fn(t.objectStore('decks'), x => (last = x)); if (r && 'result' in r) last = r;
    t.oncomplete = () => res(last && last.result); t.onerror = t.onabort = () => rej(t.error || new Error('presentation storage: ' + mode + ' failed')); }); },
  get(k){ return this.tx('readonly', s => s.get(k)); },
  // several records at one moment
  many(keys){ const out = []; return this.tx('readonly', s => { keys.forEach((k, i) => { const r = s.get(k); r.onsuccess = () => { out[i] = r.result; }; }); }).then(() => out); },
  put(k, v){ return this.tx('readwrite', s => s.put(v, k)).then(r => { pdChanged(); return r; }); },
  del(k){ return this.tx('readwrite', s => s.delete(k)); },
  keys(prefix){ return this.tx('readonly', s => s.getAllKeys(prefix ? IDBKeyRange.bound(prefix, prefix + '\uffff') : undefined)); },
};
// Decks changed: the next backup (also the one when closing) has something to save. (They travel inside the library file.)
const pdChanged = () => { try { localStorage.setItem('sanctuary-backup-dirty', '1'); } catch {} };
let PD_Q = Promise.resolve();
const pdQueue = fn => { const r = PD_Q.then(fn); PD_Q = r.catch(() => {}); return r; };   // one at a time, in the order asked
const pdEntries = () => db.presentations.filter(p => p && p.kind === 'visual');
const pdEntry = id => db.presentations.find(p => p.id === id && p.kind === 'visual') || null;
// The live slides of a visual presentation (slidesFor): from the published deck, made again only when it changes.
function pdSlidesFor(p){
  const d = PD_PUB.get(p.id); if (!d) return [];
  const logo = pdLogoId(), c = PD_LIVE.get(p.id); if (c && c.rev === d.rev && c.deck === d && c.logo === logo) return c.slides;
  const slides = pdLiveSlides(d);
  // the Church logo element shows the brand kit's logo (the screens have no library to look it up in)
  if (logo) for (const s of slides) for (const e of s.vis.elements) if (e.type === 'logo') e.mediaId = logo;
  PD_LIVE.set(p.id, {rev: d.rev, deck: d, slides, logo}); return slides;
}
const pdLogoId = () => (typeof brand === 'function' && brand().logoMediaId) || db.settings.logoMediaId || '';
// At start: every published deck into memory; a deck newer than its entry is adopted; old removed records go.
let PD_STARTED = false, PD_TIDY = null;   // PD_TIDY: that clean-up; an import or a restore waits for it, so it never takes what they add
function pdLoadAll(){
  if (PD_READY) return PD_READY;
  return PD_READY = (async () => {
    if (!PD_STARTED) { try { await pdReconcile(); } catch (e) { host?.log?.('error', 'presentations: an interrupted restore could not be checked: ' + (e && e.message || e)); } }
    let changed = false;
    for (const p of pdEntries()) {
      try { const d = await pdReadPub(p); if (!d) { p.broken = true; continue; }
        PD_PUB.set(p.id, d); delete p.broken;
        if (d.rev !== p.rev) { Object.assign(p, pdEntryFields(d)); changed = true; } }
      catch (e) { p.broken = true; host?.log?.('error', 'presentation could not be loaded: ' + (e && e.message || e)); }
    }
    if (!PD_STARTED) { PD_STARTED = true; PD_TIDY = pdTidy().catch(e => host?.log?.('warn', 'presentations: old records not removed: ' + (e && e.message || e))); }
    if (changed) saveNoUndo();
    return PD_PUB.size;
  })();
}
// A published deck from storage. If its record is missing or damaged, the version record written with it (the same
// deck) is used instead. null: neither can be used. A failed read is an error, not a missing deck.
async function pdReadPub(p){
  const [raw, ver] = await pdDb.many([p.id, `${p.id}:v:${p.rev || 0}`]);
  const whole = !pdRecordProblem(raw), d = whole ? pdClean(raw) : !pdRecordProblem(ver) ? pdClean(ver) : pdClean(raw);
  if (!d) return null; if (!whole) host?.log?.('warn', `presentation “${p.title}”: its published record was ${pdRecordProblem(raw)}${pdRecordProblem(ver) ? '' : '; the copy kept with its versions is used'}`);
  d.id = p.id; return d;
}
const pdEntryFields = d => ({rev: d.rev, slides: d.slides.length, canvas: {...d.canvas}, title: d.title, modified: d.modified});
// Only at start, when nothing can be undone any more: the decks from before a restore, records nothing in the library
// refers to (marked as removed, so they stay another 30 days), and those removed long ago.
async function pdTidy(){
  if (REHEARSAL) return;   // it only reads
  const keys = (await pdDb.keys()).map(String);
  await pdQueue(() => pdDb.tx('readwrite', s => { for (const k of keys) if (k.startsWith('~set:')) s.delete(k); }));
  if (DB_DAMAGED) return;   // an unreadable library refers to nothing: that is no reason to let anything go
  const live = new Set(db.presentations.map(p => p.id)), gone = new Set(keys.filter(k => k.endsWith(':gone')).map(k => k.slice(0, -5)));
  const orphans = [...new Set(keys.filter(k => k[0] !== '~').map(k => k.split(':')[0]))].filter(id => !live.has(id) && !gone.has(id));
  if (orphans.length) await pdQueue(() => pdDb.tx('readwrite', s => { for (const id of orphans) s.put({at: Date.now()}, id + ':gone'); }));
  await pdPurgeGone(); await mediaTrashEmpty();
}
async function pdPurgeGone(now = Date.now()){
  const keys = await pdDb.keys(), live = new Set(db.presentations.map(p => p.id));
  for (const k of keys.filter(k => String(k).endsWith(':gone'))) {
    const id = String(k).slice(0, -5), g = await pdDb.get(k);
    if (live.has(id)) { await pdDb.del(k); continue; }   // brought back (undo): keep it
    if (g && now - (+g.at || 0) > 30 * 86400e3) await pdDb.tx('readwrite', s => { for (const x of keys) if (String(x) === id || String(x).startsWith(id + ':')) s.delete(x); });
  }
}
// The draft (if any) or a copy of the published deck: what the designer opens. After any write still waiting.
function pdOpenDeck(id){ return pdQueue(async () => {
  const p = pdEntry(id); if (!p) return null;
  const dr = await pdDb.get(id + ':draft'), pub = PD_PUB.get(id) || await pdReadPub(p);
  const draft = dr && pdClean(dr.deck);
  if (draft) { draft.id = id; return {deck: draft, draft: true, saved: +dr.saved || 0, pubRev: pub ? pub.rev : 0}; }
  return pub ? {deck: structuredClone(pub), draft: false, saved: 0, pubRev: pub.rev, badDraft: !!dr} : null; }); }
// (the deck is checked and copied when asked, so later edits never reach a write that is waiting)
async function pdSaveDraft(id, deck){ const d = pdClean(deck); if (!d) throw new Error('the draft could not be checked'); d.id = id;
  await pdQueue(() => pdDb.put(id + ':draft', {deck: d, saved: Date.now(), base: (PD_PUB.get(id) || {}).rev || 0})); return d; }
async function pdDiscardDraft(id){ await pdQueue(() => pdDb.del(id + ':draft')); pdChanged(); }
// Publish: the deck becomes what the screens show. Returns the published deck. hooks: pdOnPublished (live.js).
// keepDraft: publishing something else than the draft (a new name, a newer version from a file) leaves the draft alone.
const pdPublish = (id, deck, o = {}) => pdPublishAll([{...o, id, deck}]).then(r => r[0]);
// Several at once, all or none (a schedule file). entry: for one not in the library yet (the caller adds it after).
// minRev: the version number a file gives it, so that opening the same file again finds it is here already.
async function pdPublishAll(list){
  const jobs = list.map(x => { const d = pdClean(x.deck); if (!d) throw new Error('the presentation could not be checked'); d.id = x.id; d.modified = new Date().toISOString(); return {...x, d}; });
  return pdQueue(async () => {
    for (const j of jobs) {
      const p = pdEntry(j.id) || j.entry; if (!p) throw new Error('that presentation is no longer in the library');
      j.first = !PD_PUB.has(j.id);
      const old = (await pdDb.keys(j.id + ':v:')).map(k => +String(k).split(':v:')[1]).filter(Number.isFinite);
      j.d.rev = Math.max(Math.max((PD_PUB.get(j.id) || {}).rev || 0, p.rev || 0, ...old) + 1, j.minRev || 0);
      j.drop = pdPrune([...old, j.d.rev], PD_LIMITS.versions);
    }
    await pdDb.tx('readwrite', s => { for (const {id, d, drop, keepDraft} of jobs) { s.put(d, id); s.put(d, id + ':v:' + d.rev); s.delete(id + ':gone'); if (!keepDraft) s.delete(id + ':draft'); for (const r of drop) s.delete(id + ':v:' + r); } });
    pdChanged();
    for (const {id, d} of jobs) { PD_PUB.set(id, d); PD_LIVE.delete(id); const p = pdEntry(id); if (p) { Object.assign(p, pdEntryFields(d)); delete p.broken; } }
    // the library's Ctrl+Z covers a new presentation, not a published version (Earlier versions does that)
    if (jobs.some(j => j.first && pdEntry(j.id))) save(); else saveNoUndo();
    for (const j of jobs) pdOnPublished(j.id);
    return jobs.map(j => j.d);
  });
}
// A presentation published while it is live: the screens move to the new version of the slide showing, found by its
// id (it may have moved). A live slide that was deleted stays on the screens, unchanged, until the operator moves on.
function pdOnPublished(id){
  PD_LIVE.delete(id);
  if (typeof live === 'undefined' || !live.itemId) return;
  const it = findItem(live.itemId); if (!it || it.type !== 'presentation' || it.presId !== id) return;
  const cur = live.slides[live.index], slides = slidesFor(it), i = cur && cur.id ? slides.findIndex(s => s.id === cur.id) : -1;
  if (i < 0) {   // where the operator goes from it: the first slide after it that is still there
    const ids = new Set(slides.map(s => s.id)), after = live.slides.slice(live.index + 1).find(s => ids.has(s.id));
    live.pdStale = {itemId: it.id, next: after ? slides.findIndex(s => s.id === after.id) : slides.length}; renderSlides(); return; }
  live.pdStale = null; live.slides = slides; live.index = i; broadcast(); renderSlides();
}
// Next / previous from a live slide that has since been deleted (step()): from where it was.
function pdStalePos(dir){
  const st = live.pdStale; if (!st || st.itemId !== live.itemId) return null;
  const it = findItem(st.itemId); if (!it) return null;
  const n = slidesFor(it).length, i = dir > 0 ? st.next : st.next - 1;
  if (i >= 0 && i < n) return {itemId: it.id, index: i};
  return n ? nextPos(it.id, dir > 0 ? n - 1 : 0, dir) : null;
}
async function pdVersions(id){
  const keys = await pdDb.keys(id + ':v:'), out = [];
  for (const k of keys) { const d = await pdDb.get(k); if (d) out.push({rev: d.rev, modified: d.modified, slides: (d.slides || []).length}); }
  return out.sort((a, b) => b.rev - a.rev);
}
// an earlier version becomes the draft (it is published only by Apply)
async function pdRestoreVersion(id, rev){ const d = pdClean(await pdDb.get(id + ':v:' + rev)); if (!d) throw new Error('that version could not be read'); return pdSaveDraft(id, d); }
// A new visual presentation from a deck: its entry and its first published version.
async function pdCreate(deck, more = {}){
  const id = uid(), now = new Date().toISOString();
  const p = {id, title: deck.title || 'Presentation', kind: 'visual', themeId: '', text: '', rev: 0, slides: 0, canvas: {...deck.canvas},
    tags: [], folder: '', fav: false, usedAt: 0, created: now, modified: now, ...more};
  db.presentations.push(p);
  try { await pdPublish(id, {...deck, id}); }
  catch (e) { db.presentations = db.presentations.filter(x => x !== p); save(); throw e; }
  return p;
}
// Removed from the library: the entry goes now (the library's undo can bring it back); the records 30 days later.
async function pdRemove(id){ db.presentations = db.presentations.filter(p => p.id !== id); save(); PD_LIVE.delete(id);
  try { await pdQueue(() => pdDb.put(id + ':gone', {at: Date.now()})); } catch {} }   // (one without the mark gets it at the next start)
// Copy of a visual presentation (its published deck), as a new one.
async function pdDuplicate(id){ const p = pdEntry(id), d = PD_PUB.get(id); if (!p || !d) return null;
  return pdCreate({...structuredClone(d), title: d.title + ' (copy)'}, {tags: [...(p.tags || [])], folder: p.folder || ''}); }
/* Backups (backups.js): each visual presentation's published deck and draft travel inside the backup's library file
   (_backup.decks), so the backup folder's layout and checks are unchanged. Versions stay on this computer.
   Returns {decks, problems}: nothing is left out silently (1.39.2). A record that can't be read is read again, then
   the copy in memory (what the screens show) is used; what is still missing, damaged or unread is a problem, and the
   backup says so and is not counted as a good one. */
async function pdBackupPayload(again = 3){
  if (PD_READY) await PD_READY.catch(() => {});
  await pdQueue(() => {});   // a publish or a new presentation still being written: after it
  const decks = {}, problems = [], gen = db.deckGen;
  for (const p of pdEntries()) {
    const bad = (why, draft) => problems.push({id: p.id, title: p.title, why, ...(draft ? {draft: true} : {})});
    let rec = null; for (let i = 0; i < 2 && !rec; i++) try { rec = await pdDb.many([p.id, p.id + ':draft', `${p.id}:v:${p.rev || 0}`]); } catch (e) { host?.log?.('error', `backup: presentation “${p.title}” could not be read: ${e && e.message || e}`); }
    const why = rec ? pdRecordProblem(rec[0]) : 'unread', mem = PD_PUB.get(p.id);
    const pub = !why ? rec[0] : mem || (rec && !pdRecordProblem(rec[2]) ? rec[2] : null);
    if (!pub) { bad(why); continue; }
    decks[p.id] = {pub, draft: null};
    if (!rec) { bad('unread', true); continue; }   // the published deck is saved from memory; whether there is a draft isn't known
    if (why) { host?.log?.('warn', `presentation “${p.title}”: its published record was ${why}; written again from ${mem ? 'memory' : 'its versions'}`);
      try { await pdQueue(() => pdDb.tx('readwrite', s => s.put({...pub, id: p.id}, p.id))); } catch { bad('unread'); } }
    if (rec[1]) { if (pdRecordProblem(rec[1].deck)) bad('damaged', true); else decks[p.id].draft = rec[1]; }
  }
  // one made, or a backup restored, while this ran: once more, so that every entry in the library file has its deck
  if (again > 1 && (gen !== db.deckGen || pdEntries().some(p => !decks[p.id] && !problems.some(x => x.id === p.id)))) return pdBackupPayload(again - 1);
  return {decks, problems};
}
/* --- Replacing the library together with its decks (1.39.2): restoring a backup, importing a library, and undoing it.
   The library is in localStorage and the decks in IndexedDB, so no single transaction covers both. Instead:
     · the library carries db.deckGen, a name for the set of decks it goes with; storage remembers the set it holds (~gen);
     · a restore writes the new decks, keeps every record they replace as ~set:<the set before>, and changes ~gen, in one
       transaction; only then is the library replaced and stored. If that fails, the set before is put back;
     · undo and redo across a restore swap the sets the same way before the library changes;
     · at start, a library that goes with another set than storage holds (SanctuaryCue stopped in between) gets its own
       set back. So the two are always from the same side of a restore. --- */
// all the records of these presentations, inside a transaction: then(records by key)
function pdCollect(s, ids, then){
  const recs = {}; let left = ids.length * 2; const one = () => { if (!--left) then(recs); };
  if (!left) return then(recs);
  for (const id of ids) { const range = IDBKeyRange.bound(id + ':', id + ':\uffff');
    const g = s.get(id); g.onsuccess = () => { if (g.result !== undefined) recs[id] = g.result; one(); };
    const c = s.openCursor(range); c.onsuccess = () => { const k = c.result; if (k) { recs[k.key] = k.value; k.continue(); } else one(); }; }
}
// the restored decks written, those they replace kept. Resolves with a Map: id → the published deck now stored.
function pdRestoreDecks(good, from, to){
  const now = new Map(), ids = good.map(g => g.id);
  return pdQueue(() => pdDb.tx('readwrite', s => pdCollect(s, ids, recs => {
    s.put({ids, recs, at: Date.now()}, '~set:' + from); s.put({cur: to}, '~gen');
    for (const {id, pub, draft} of good) {
      const revs = Object.keys(recs).filter(k => k.startsWith(id + ':v:')).map(k => +k.slice(id.length + 3)).filter(Number.isFinite);
      // earlier versions on this computer are kept: a restored deck that isn't one of them gets the next number
      const top = Math.max(0, (recs[id] || {}).rev || 0, ...revs), same = [recs[id], recs[`${id}:v:${pub.rev}`]].find(x => x && x.rev === pub.rev && pdSameDeck(x, pub));
      const d = {...pub, rev: same || top < pub.rev ? pub.rev : top + 1};
      s.put(d, id); s.put(d, `${id}:v:${d.rev}`); s.delete(id + ':gone');
      if (draft) s.put({...draft, base: d.rev}, id + ':draft'); else s.delete(id + ':draft');
      for (const r of pdPrune([...revs, d.rev], PD_LIMITS.versions)) if (r !== d.rev) s.delete(`${id}:v:${r}`);
      now.set(id, d);
    }
  }))).then(() => { pdChanged(); return now; });
}
// the decks that go with library `gen`, put back (those there now are kept for going the other way)
function pdSwitchGen(gen){
  const now = new Map(); let fail = '';
  return pdQueue(() => pdDb.tx('readwrite', s => { const g = s.get('~gen'), w = s.get('~set:' + gen);
    w.onsuccess = () => { const cur = (g.result && g.result.cur) || '', set = w.result;
      if (cur === gen) return; if (!set) { fail = 'they are no longer kept'; return; }
      pdCollect(s, set.ids, recs => {
        for (const k of Object.keys(recs)) if (!(k in set.recs)) s.delete(k);
        for (const [k, v] of Object.entries(set.recs)) s.put(v, k);
        s.put({ids: set.ids, recs, at: Date.now()}, '~set:' + cur); s.put({cur: gen}, '~gen');
        for (const id of set.ids) now.set(id, set.recs[id] ? {...pdClean(set.recs[id]), id} : null); }); }; }))
    .then(() => { if (fail) throw new Error(fail); pdChanged(); return now; });
}
async function pdReconcile(){
  if (DB_DAMAGED) return; const lib = db.deckGen || '', cur = ((await pdDb.get('~gen')) || {}).cur || ''; if (lib === cur) return;
  if (await pdDb.get('~set:' + lib)) { await pdSwitchGen(lib); host?.log?.('warn', 'a restore was interrupted: the presentations from before it were put back, to go with the library');
    setTimeout(() => { if (typeof toast === 'function') toast('Restoring a backup was interrupted, so it was taken back: your library and presentations go together as before'); }, 3000); }
  else await pdQueue(() => pdDb.tx('readwrite', s => s.put({cur: lib}, '~gen')));
}
// after the stored decks changed: the ones in memory, and what the library's entries say about them
function pdTake(now){ for (const [id, d] of now) { if (d) PD_PUB.set(id, d); else PD_PUB.delete(id); PD_LIVE.delete(id); } }
function pdSyncEntries(d){ for (const p of d.presentations) if (p && p.kind === 'visual') { const x = PD_PUB.get(p.id); if (x) { Object.assign(p, pdEntryFields(x)); delete p.broken; } } return d; }
// The whole library replaced by `nd` (already checked and migrated), with its decks. An error means nothing changed.
// Returns {problems}: designed presentations that are not back as the backup has them.
async function pdReplaceLibrary(nd, decks){
  await pdLoadAll(); await PD_TIDY;
  const chk = pdCheckDecks(nd.presentations, decks), old = db, from = db.deckGen || '', to = uid() + uid(), undo = {past: [...UNDO.past], future: [...UNDO.future], cur: UNDO.cur, t: UNDO.t};
  if (UNDO.busy) throw new Error('an undo is still being finished; try again');
  UNDO.busy = true;
  try {
    // a presentation whose deck the backup doesn't have, but that is still stored here (removed in the last 30 days)
    const here = new Map(); for (const x of chk.problems) if (!x.draft && !PD_PUB.has(x.id)) { const p = nd.presentations.find(y => y.id === x.id), d = await pdReadPub(p).catch(() => null); if (d) here.set(x.id, d); }
    const now = await pdRestoreDecks(chk.good, from, to);
    const before = new Map([...now.keys(), ...here.keys()].map(id => [id, PD_PUB.get(id) || null]));
    nd.deckGen = to; db = nd; pdTake(now); pdTake(here); pdSyncEntries(db); for (const p of pdEntries()) if (!PD_PUB.has(p.id)) p.broken = true;
    UNDO.t = 0; save(); saveFlush();
    if (SAVE_ERROR) {   // the library didn't fit: back to the one before, with its decks
      const why = SAVE_ERROR; db = old; pdTake(before); Object.assign(UNDO, undo);
      try { await pdSwitchGen(from); } catch (e) { throw new Error(`${why}; the presentations from before go back when SanctuaryCue starts again (${e && e.message || e})`); } finally { UNDO.applying = true; save(); UNDO.applying = false; saveFlush(); }
      throw new Error(why); }
    host?.flushStorage?.();
    return {problems: chk.problems.map(x => ({...x, kept: PD_PUB.has(x.id)}))};
  } finally { UNDO.busy = false; }
}
// After a crash: the slide that was showing, found by its id (it may have moved), else by its place.
function pdRecoverIndex(it, r){ if (r && r.slideId) { const i = slidesFor(it).findIndex(s => s.id === r.slideId); if (i >= 0) return i; } return r ? +r.index || 0 : 0; }
// The console loads every published deck as soon as it has started, and redraws if there were any.
if (typeof VIEW !== 'undefined' && VIEW === 'control') setTimeout(() => pdLoadAll().then(n => { if (n && typeof renderAll === 'function') renderAll(); })
  .catch(e => host?.log?.('error', 'presentations could not be loaded: ' + (e && e.message || e))), 0);
/* --- What uses a picture or video (1.39.2) --- */
// Every deck record in storage: fn(presentation id, kind, record). kind: 'published', 'draft' or 'version'; those kept
// from before a restore too. Also those of removed presentations, which can come back for 30 days.
function pdEachRecord(fn){
  const one = (k, v) => { k = String(k); if (!v || k.endsWith(':gone')) return; const [id, what] = k.split(':'); fn(id, !what ? 'published' : what === 'draft' ? 'draft' : 'version', what === 'draft' ? v.deck : v); };
  return pdDb.tx('readonly', s => { const c = s.openCursor(); c.onsuccess = () => { const k = c.result; if (!k) return;
    if (String(k.key).startsWith('~set:')) { for (const [kk, v] of Object.entries(k.value.recs || {})) one(kk, v); } else if (k.key !== '~gen') one(k.key, k.value); k.continue(); }; });
}
const pdUsesLogo = d => [d.masters, d.slides].some(l => Array.isArray(l) && l.some(x => x && Array.isArray(x.elements) && x.elements.some(e => e && e.type === 'logo' && !e.mediaId)));   // (a damaged record too)
// The designed presentations that need it: published, draft, earlier versions, their masters, templates, and the church
// logo where a slide shows it. [{id, title, where: ['published', 'draft', 'version'], template, removed}]
async function pdMediaUsers(mediaId){
  const by = new Map(), logo = pdLogoId() === mediaId;
  await pdEachRecord((id, kind, d) => { if (!d || !(mediaIdsIn(d).has(mediaId) || (logo && pdUsesLogo(d)))) return;
    const p = pdEntry(id); if (p && kind === 'version' && d.rev === p.rev) return;   // the published version's own record: not an earlier one
    const u = by.get(id) || {id, title: (p && p.title) || d.title || 'Presentation', where: [], template: !!(p && p.template), removed: !p}; if (!u.where.includes(kind)) u.where.push(kind); by.set(id, u); });
  return [...by.values()];
}
const PD_WHERE = {published: 'published', draft: 'its draft', version: 'an earlier version'};
// Everything in SanctuaryCue that uses a picture, video or audio file, in words ([]: nothing does).
async function mediaUses(id){
  const out = [], n = (k, one, many) => k && out.push(k === 1 ? one : `${k} ${many}`), B = db.settings.brand || {}, P = db.settings.prod || {}, has = o => mediaIdsIn(o).has(id);
  for (const u of await pdMediaUsers(id)) out.push(`the designed ${u.template ? 'template' : 'presentation'} “${u.title}” (${u.removed ? 'removed, but it can still be brought back' : u.where.map(w => PD_WHERE[w]).join(', ')})`);
  if (db.settings.logoMediaId === id) out.push('the logo screen');
  if (B.logoMediaId === id) out.push('the brand kit’s logo');
  if (has(db.settings.privacy)) out.push('the stream’s privacy screen');
  { const G = db.settings.sg || {}; if (G.brand && G.brand.mediaId === id) out.push('the livestream’s church branding'); for (const [k, n] of SG_SCREENS) if (has((G.screens || {})[k])) out.push(`the livestream screen “${n}”`);
    for (const p of db.sgPresets || []) if (has(p)) out.push(`the livestream preset “${p.name}”`); }   // 1.41
  for (const p of db.pdParts || []) if (has(p)) out.push(`“${p.name}” in My elements`);   // 1.44
  if (P.fallback && P.fallback.media === id) out.push('the standby picture for cameras');
  for (const t of db.themes) if (has(t)) out.push(`the theme “${t.name}”`);
  for (const p of db.presentations) if (p.kind !== 'visual' && has(p)) out.push(`the presentation “${p.title}”`);
  n((db.screenLayouts || []).filter(has).length, 'a screen layout', 'screen layouts');
  n((db.layouts || []).filter(l => JSON.stringify(l).includes(`"${'media:' + id}"`) || has(l)).length, 'a camera layout', 'camera layouts');
  n((db.designs || []).filter(d => d.mediaId !== id && has(d)).length, 'a Studio design', 'Studio designs');
  n(db.songs.filter(has).length, 'a song’s background', 'songs’ backgrounds');
  n(db.services.filter(s => has(s.items)).length, 'a schedule', 'schedules');
  return out;
}
// Asked before a picture, video or audio file is removed: names what needs it. If that can't be found out, says so.
async function confirmMediaDelete(id, q){
  let uses = null; try { uses = await mediaUses(id); } catch (e) { host?.log?.('error', 'media use could not be checked: ' + (e && e.message || e)); }
  return confirm(q + (!uses ? '\n\n⚠ Whether a designed presentation uses it could not be checked just now.' : uses.length ? `\n\n⚠ It is used in:\n• ${uses.slice(0, 8).join('\n• ')}${uses.length > 8 ? `\n• and ${uses.length - 8} more` : ''}\n\nThere it will be missing, and Ctrl+Z doesn't bring the file back.` : ''));
}
/* A PowerPoint presentation's slide pictures aren't deleted with it (1.39.2: undo couldn't bring them back). They are
   noted, and go at the next start if nothing needs them then: not the library, nor any deck record. */
const MEDIA_TRASH = 'sanctuary-media-trash';
const mediaTrashList = () => { try { const l = JSON.parse(localStorage.getItem(MEDIA_TRASH) || '[]'); return Array.isArray(l) ? l.filter(x => typeof x === 'string') : []; } catch { return []; } };
function mediaTrash(ids){ if (ids.length) try { localStorage.setItem(MEDIA_TRASH, JSON.stringify([...new Set([...mediaTrashList(), ...ids])])); } catch {} }
async function mediaTrashEmpty(){
  const list = mediaTrashList(); if (!list.length || DB_DAMAGED) return 0;
  const lib = mediaIdsIn(db); for (const m of [...db.media, ...db.audio]) lib.add(m.id);
  const decks = new Set(); await pdEachRecord((id, kind, d) => mediaIdsIn(d, decks));   // can't be read: nothing goes
  const left = []; let n = 0;
  for (const id of list) { if (lib.has(id)) continue; if (decks.has(id)) { left.push(id); continue; } try { await idb.del(id); n++; } catch { left.push(id); } }
  localStorage.setItem(MEDIA_TRASH, JSON.stringify(left)); return n;
}
