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
    let t; try { t = d.transaction('decks', mode); }
    catch (e) { this._db = null; if (again && e && e.name === 'InvalidStateError') return this.tx(mode, fn, false).then(res, rej); return rej(e); }
    let last; const r = fn(t.objectStore('decks'), x => (last = x)); if (r && 'result' in r) last = r;
    t.oncomplete = () => res(last && last.result); t.onerror = t.onabort = () => rej(t.error || new Error('presentation storage: ' + mode + ' failed')); }); },
  get(k){ return this.tx('readonly', s => s.get(k)); },
  put(k, v){ return this.tx('readwrite', s => s.put(v, k)).then(r => { bkMarkChanged(`decks/${k}.json`); return r; }); },
  del(k){ return this.tx('readwrite', s => s.delete(k)); },
  keys(prefix){ return this.tx('readonly', s => s.getAllKeys(prefix ? IDBKeyRange.bound(prefix, prefix + '\uffff') : undefined)); },
};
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
function pdLoadAll(){
  if (PD_READY) return PD_READY;
  return PD_READY = (async () => {
    let changed = false;
    for (const p of pdEntries()) {
      try { const d = pdClean(await pdDb.get(p.id)); if (!d) { p.broken = true; continue; }
        d.id = p.id; PD_PUB.set(p.id, d); delete p.broken;
        if (d.rev !== p.rev) { Object.assign(p, pdEntryFields(d)); changed = true; } }
      catch (e) { p.broken = true; host?.log?.('error', 'presentation could not be loaded: ' + (e && e.message || e)); }
    }
    pdPurgeGone().catch(() => {});
    if (changed) save();
    return PD_PUB.size;
  })();
}
const pdEntryFields = d => ({rev: d.rev, slides: d.slides.length, canvas: {...d.canvas}, title: d.title, modified: d.modified});
async function pdPurgeGone(now = Date.now()){
  const keys = await pdDb.keys(), live = new Set(db.presentations.map(p => p.id));
  for (const k of keys.filter(k => String(k).endsWith(':gone'))) {
    const id = String(k).slice(0, -5), g = await pdDb.get(k);
    if (live.has(id)) { await pdDb.del(k); continue; }   // brought back (undo): keep it
    if (g && now - (+g.at || 0) > 30 * 86400e3) await pdDb.tx('readwrite', s => { for (const x of keys) if (String(x) === id || String(x).startsWith(id + ':')) s.delete(x); });
  }
}
// The draft (if any) or a copy of the published deck: what the designer opens.
async function pdOpenDeck(id){
  const p = pdEntry(id); if (!p) return null;
  const dr = await pdDb.get(id + ':draft'), pub = PD_PUB.get(id) || pdClean(await pdDb.get(id));
  const draft = dr && pdClean(dr.deck);
  if (draft) { draft.id = id; return {deck: draft, draft: true, saved: +dr.saved || 0, pubRev: pub ? pub.rev : 0}; }
  return pub ? {deck: structuredClone(pub), draft: false, saved: 0, pubRev: pub.rev} : null;
}
async function pdSaveDraft(id, deck){ const d = pdClean(deck); if (!d) throw new Error('the draft could not be checked'); d.id = id;
  await pdDb.put(id + ':draft', {deck: d, saved: Date.now(), base: (PD_PUB.get(id) || {}).rev || 0}); return d; }
async function pdDiscardDraft(id){ await pdDb.del(id + ':draft'); }
// Publish: the deck becomes what the screens show. Returns the published deck. hooks: pdOnPublished (live.js).
async function pdPublish(id, deck){
  const p = pdEntry(id); if (!p) throw new Error('that presentation is no longer in the library');
  const prev = PD_PUB.get(id), d = pdClean(deck); if (!d) throw new Error('the presentation could not be checked');
  d.id = id; d.rev = Math.max(prev ? prev.rev : 0, p.rev || 0) + 1; d.modified = new Date().toISOString();
  const old = (await pdDb.keys(id + ':v:')).map(k => +String(k).split(':v:')[1]).filter(Number.isFinite);
  const drop = pdPrune([...old, d.rev], PD_LIMITS.versions);
  await pdDb.tx('readwrite', s => { s.put(d, id); s.put(d, id + ':v:' + d.rev); s.delete(id + ':draft'); for (const r of drop) s.delete(id + ':v:' + r); });
  bkMarkChanged(`decks/${id}.json`); bkMarkChanged(`decks/${id}:v:${d.rev}.json`);
  PD_PUB.set(id, d); Object.assign(p, pdEntryFields(d)); save();
  pdOnPublished(id);
  return d;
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
  try { await pdDb.put(id + ':gone', {at: Date.now()}); } catch {} }
// Copy of a visual presentation (its published deck), as a new one.
async function pdDuplicate(id){ const p = pdEntry(id), d = PD_PUB.get(id); if (!p || !d) return null;
  return pdCreate({...structuredClone(d), title: d.title + ' (copy)'}, {tags: [...(p.tags || [])], folder: p.folder || ''}); }
/* Backups (backups.js): each visual presentation's published deck and draft travel inside the backup's library file
   (_backup.decks), so the backup folder's layout, manifest and checks are unchanged. Versions stay on this computer. */
async function pdBackupPayload(){
  const out = {};
  for (const p of pdEntries()) { try { const pub = await pdDb.get(p.id), dr = await pdDb.get(p.id + ':draft'); if (pub) out[p.id] = {pub, draft: dr || null}; } catch {} }
  return out;
}
// After a restore (db already replaced): the backup's decks are put back, and everything is loaded again.
async function pdRestorePayload(decks){
  let n = 0; decks = decks && typeof decks === 'object' && !Array.isArray(decks) ? decks : {};
  for (const p of pdEntries()) { const x = decks[p.id]; if (!x || typeof x !== 'object') continue;
    const pub = pdClean(x.pub); if (!pub) continue; pub.id = p.id;
    const dr = x.draft && typeof x.draft === 'object' ? pdClean(x.draft.deck) : null;
    await pdDb.tx('readwrite', s => { s.put(pub, p.id); s.put(pub, p.id + ':v:' + pub.rev); s.delete(p.id + ':gone');
      if (dr) s.put({deck: {...dr, id: p.id}, saved: +x.draft.saved || Date.now(), base: pub.rev}, p.id + ':draft'); else s.delete(p.id + ':draft'); });
    n++; }
  PD_PUB.clear(); PD_LIVE.clear(); PD_READY = null; await pdLoadAll();
  return n;
}
// After a crash: the slide that was showing, found by its id (it may have moved), else by its place.
function pdRecoverIndex(it, r){ if (r && r.slideId) { const i = slidesFor(it).findIndex(s => s.id === r.slideId); if (i >= 0) return i; } return r ? +r.index || 0 : 0; }
// The console loads every published deck as soon as it has started, and redraws if there were any.
if (typeof VIEW !== 'undefined' && VIEW === 'control') setTimeout(() => pdLoadAll().then(n => { if (n && typeof renderAll === 'function') renderAll(); })
  .catch(e => host?.log?.('error', 'presentations could not be loaded: ' + (e && e.message || e))), 0);
// the designed presentations whose published version uses a picture or video (1.39: asked before media is removed)
function pdMediaUsers(mediaId){ return pdEntries().filter(p => { const d = PD_PUB.get(p.id); return d && pdMediaIds(d).includes(mediaId); }); }
