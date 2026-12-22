"use strict";
/* --- What is known of each media file (1.46): its size, kind, picture size, length, small picture and content hash ---
   All of it can be worked out again from the file, so it is not in the library (which has about 10 MB of room) nor in
   backups. It has a database of its own, 'sanctuary-media-info', so an earlier SanctuaryCue still opens the media
   database it knows. The library shows the small pictures instead of the files themselves: a page of large photos and
   videos would otherwise fill the memory of the graphics chip. One file is looked at at a time. --- */
const MI_VERSION = 1, MI_W = 320;
const MI = {map: new Map(), ready: null, q: [], busy: false, urls: new Map(), on: new Set()};   // map: id → {v, size, mime, w, h, dur, bad, hash, thumb}
const miDb = {
  _db: null,
  open(){ return this._db ||= new Promise((res, rej) => { const r = indexedDB.open('sanctuary-media-info', 1); r.onupgradeneeded = () => r.result.createObjectStore('info');
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); this._db = null; }; res(r.result); }; r.onerror = () => { this._db = null; rej(r.error); }; }); },
  async tx(mode, fn){ const d = await this.open(); return new Promise((res, rej) => { const t = d.transaction('info', mode), r = fn(t.objectStore('info')); t.oncomplete = () => res(r && r.result); t.onerror = t.onabort = () => rej(t.error); }); }
};
const mediaInfo = id => MI.map.get(id) || {};
function miLoad(){ return MI.ready ||= miDb.tx('readonly', s => { const c = s.openCursor(); c.onsuccess = () => { const k = c.result; if (!k) return; if (k.value && k.value.v === MI_VERSION && !MI.map.has(k.key)) MI.map.set(k.key, k.value); k.continue(); }; }).catch(() => {}); }
const miKeep = (id, r) => { MI.map.set(id, r); return miDb.tx('readwrite', s => s.put(r, id)).catch(() => {}); };   // (a rehearsal only reads)
function miForget(ids){ for (const id of [].concat(ids)) { MI.map.delete(id); const u = MI.urls.get(id); if (u) { URL.revokeObjectURL(u); MI.urls.delete(id); } if (MI_PICS[id]) { URL.revokeObjectURL(MI_PICS[id]); delete MI_PICS[id]; } } return miDb.tx('readwrite', s => { for (const id of [].concat(ids)) s.delete(id); }).catch(() => {}); }
// The small picture's address. Those of a page of the library are let go when it is drawn again (miUrlsDrop).
function miThumb(id){ const r = MI.map.get(id); if (!r || !r.thumb) return ''; let u = MI.urls.get(id); if (!u) MI.urls.set(id, u = URL.createObjectURL(r.thumb)); return u; }
// The same for places outside the library's own pages (the schedule, slides, choosers): the address stays while it is shown.
const MI_PICS = {};
async function mediaPic(id){
  if (!id) return ''; if (MI_PICS[id]) return urlTouch(MI_PICS, id); const m = mediaItem(id), r = await miWant(id, m ? m.type : 'image', false); if (!r || !r.thumb) return '';
  if (!MI_PICS[id]) { MI_PICS[id] = URL.createObjectURL(r.thumb); urlTrim(MI_PICS, 300); } return MI_PICS[id];
}
function miUrlsDrop(){ for (const u of MI.urls.values()) URL.revokeObjectURL(u); MI.urls.clear(); }
const miSmall = (src, w, h) => { const k = Math.min(1, MI_W / Math.max(1, w)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return new Promise(res => c.toBlob(b => { c.width = c.height = 0; res(b); }, 'image/webp', .82)); };
async function miRead(id, type){
  const b = await idb.get(id); if (!b) return {missing: true};
  const old = MI.map.get(id); if (old && !old.missing && old.size === b.size && old.mime === (b.type || '') && (old.thumb || old.bad || type === 'audio')) return old;
  const r = {v: MI_VERSION, size: b.size, mime: b.type || '', w: 0, h: 0, dur: 0, bad: ''}, u = URL.createObjectURL(b);
  try {
    if (type === 'image') { const im = new Image(); im.src = u; try { await im.decode(); r.w = im.naturalWidth || 1920; r.h = im.naturalHeight || 1080; r.thumb = await miSmall(im, r.w, r.h); } catch { r.bad = 'the picture can’t be read'; } im.src = ''; }
    else await new Promise(done => { const v = document.createElement(type === 'audio' ? 'audio' : 'video'); let fin = false;
      const end = () => { if (fin) return; fin = true; clearTimeout(t); v.onloadeddata = v.onloadedmetadata = v.onseeked = v.onerror = null; v.removeAttribute('src'); v.load(); done(); }, t = setTimeout(() => { r.slow = true; end(); }, 10000);
      v.muted = true; v.preload = type === 'audio' ? 'metadata' : 'auto'; v.onerror = () => { r.bad = 'this kind of file can’t be played'; end(); };
      if (type === 'audio') v.onloadedmetadata = () => { r.dur = isFinite(v.duration) ? v.duration : 0; end(); };
      else v.onloadeddata = async () => { r.w = v.videoWidth; r.h = v.videoHeight; r.dur = isFinite(v.duration) ? Math.round(v.duration * 10) / 10 : 0;
        if (!r.w) { r.bad = 'it has sound but no picture that can be shown (often HEVC/H.265: export it as H.264 MP4)'; return end(); }
        const snap = async () => { v.onseeked = null; try { r.thumb = await miSmall(v, r.w, r.h); } catch {} end(); }; if (r.dur > .4) { v.onseeked = snap; v.currentTime = Math.min(1, r.dur / 3); } else snap(); };
      v.src = u; });
  } finally { URL.revokeObjectURL(u); }
  if (r.slow) { delete r.slow; return r; }   // too slow to say: asked again next time
  if (old && old.hash && old.size === r.size) r.hash = old.hash; await miKeep(id, r); return r;
}
// Ask for one: at once when known, otherwise after those asked before it. Those asked for last (in sight) come first.
function miWant(id, type, front = true){
  const r = MI.map.get(id); if (r && !r.missing && (r.thumb || r.bad || (type === 'audio' && r.size))) return Promise.resolve(r);
  const have = MI.q.find(x => x.id === id); if (have) return have.p; const x = {id, type}; x.p = new Promise(res => { x.res = res; }); if (front) MI.q.unshift(x); else MI.q.push(x); miRun(); return x.p;
}
async function miRun(){
  if (MI.busy) return; MI.busy = true; try { await miLoad();
    while (MI.q.length) { const x = MI.q.shift(); let r = {}; try { r = await miRead(x.id, x.type); } catch { r = {}; } if (r.missing) MI.map.set(x.id, r); x.res(r); await new Promise(f => setTimeout(f, 0)); } } finally { MI.busy = false; }
}
// Everything's facts (for the clean-up window). step(done, all); stop by returning false from it.
async function miAll(step = () => true){
  await miLoad(); const list = [...db.media.map(m => [m.id, m.type]), ...db.audio.map(a => [a.id, 'audio'])]; let n = 0;
  for (const [id, type] of list) { await miWant(id, type, false); if (step(++n, list.length) === false) return false; } return true;
}
// The content hashes that are needed to say which files are the same: only of files that have the same size.
async function miHashes(files, step = () => true){
  const by = new Map(); for (const f of files) if (f.size) (by.get(f.size) || by.set(f.size, []).get(f.size)).push(f); const todo = [...by.values()].filter(g => g.length > 1).flat(); let n = 0;
  for (const f of todo) { const r = MI.map.get(f.id); if (r && !r.hash && !r.missing) { const b = await idb.get(f.id); if (b && b.size === r.size) { r.hash = await mlHash(b); await miKeep(f.id, r); } } if (step(++n, todo.length) === false) return false; } return true;
}
// Is a file that is being added here already? The entry (in the library or in the bin) with exactly the same contents, or null.
async function mediaTwin(blob, kind){
  const list = [...(kind === 'audio' ? db.audio : db.media).map(m => ({id: m.id})), ...db.mediaBin.filter(b => b.kind === kind).map(b => ({id: b.id, bin: true}))]; if (!list.length || !blob.size) return null; await miLoad();
  for (const x of list) { let r = MI.map.get(x.id); if (!r || !r.size) { const b = await idb.get(x.id); if (!b) continue; r = {size: b.size}; } if (r.size !== blob.size) continue; if (await sameBlob(await idb.get(x.id), blob)) return x; }
  return null;
}
