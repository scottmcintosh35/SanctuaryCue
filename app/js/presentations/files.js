"use strict";
/* ------------------------------------------------------------------ */
/* Presentation files (.sancuepres) and pictures/PDF of the slides (1.39) */
/* ------------------------------------------------------------------ */
/* A .sancuepres file is a plain stored zip (zipStore, as schedule files): presentation.json (the published deck,
   its tags, the media it uses) and media/<id> for each picture or video. Only the published version is saved: a
   draft stays on this computer. Opening one adds a new presentation (never replaces one) and only the media that
   is not here yet: a file with the id of a different one here gets a new id (planImportMedia). Pictures and PDFs are drawn by the same renderer as the screens, then saved by the main process
   from a hidden window with scripts off (desktop/files.js 'pd-render'). */
const PD_FILE_FORMAT = 'sanctuarycue-presentation', PD_FILE_VERSION = 1;

// every picture and video a deck needs, the church logo included when a logo element uses it
function pdFileMedia(deck){
  const ids = new Set(pdMediaIds(deck)), logo = pdLogoId();
  if (logo && [...deck.masters, ...deck.slides].some(x => x.elements.some(e => e.type === 'logo' && !e.mediaId))) ids.add(logo);
  return [...ids];
}
async function pdBuildFile(id){
  const deck = PD_PUB.get(id), p = pdEntry(id); if (!deck || !p) throw new Error('that presentation is not ready yet');
  const files = [], blobs = {}, missing = [], media = [];
  for (const mid of pdFileMedia(deck)) {
    const blob = await idb.get(mid), m = mediaItem(mid);
    if (!blob) { missing.push(m ? m.name : 'a picture or video'); continue; }
    files.push({name: 'media/' + mid, data: new Uint8Array(await blob.arrayBuffer())}); blobs[mid] = blob.type || '';
    if (m) media.push(m);
  }
  const man = {format: PD_FILE_FORMAT, version: PD_FILE_VERSION, saved: new Date().toISOString(), title: p.title, tags: p.tags || [], deck, media, blobs};
  files.unshift({name: 'presentation.json', data: new TextEncoder().encode(JSON.stringify(man))});
  return {zip: zipStore(files), missing, name: (p.title || 'Presentation').replace(/[\\/:*?"<>|]/g, '_') + '.sancuepres'};
}
async function pdExportFile(id){
  let r; try { r = await pdBuildFile(id); } catch (e) { return toast('Not saved: ' + (e && e.message || e)); }
  const mb = (r.zip.length / 1048576).toFixed(r.zip.length > 1048576 ? 0 : 1);
  if (host && host.saveFile) { const where = await host.saveFile(r.name, r.zip, 'presentation'); if (!where) return; toast(`Saved ${where.replace(/^.*[\\/]/, '')} (${mb} MB)`); }
  else { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([r.zip], {type: 'application/octet-stream'})); a.download = r.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
  if (r.missing.length) modal('Saved, but some media was missing', `<p>These weren’t found on this computer, so they aren’t in the file:</p><ul>${r.missing.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`);
}
// the problems with a file's presentation.json, in words (none: [])
function pdFileProblems(m){
  if (!m || typeof m !== 'object' || m.format !== PD_FILE_FORMAT) return ['it is not a SanctuaryCue presentation file'];
  if (typeof m.version === 'number' && m.version > PD_FILE_VERSION) return ['it was saved by a newer version of SanctuaryCue'];
  if (!m.deck || typeof m.deck !== 'object' || !Array.isArray(m.deck.slides) || !m.deck.slides.length || pdRecordProblem(m.deck)) return ['the presentation in it could not be read'];
  if (m.media !== undefined && !Array.isArray(m.media)) return ['its list of media is damaged'];
  return [];
}
/* --- media in an imported file (.sancuepres, .sancue), against what is here (1.39.2) ---
   Everything is read and checked first; nothing is written. The same id with the same contents: the file here is used.
   The same id with other contents: the one here stays as it is, and the imported one gets a new id (or that of the same
   picture already here), put in place of the old one everywhere in the import. */
async function sameBlob(a, b){
  if (!a || !b || a.size !== b.size) return false;
  for (let i = 0; i < a.size; i += 4194304) { const [x, y] = (await Promise.all([a, b].map(z => z.slice(i, i + 4194304).arrayBuffer()))).map(z => new Uint8Array(z)); for (let k = 0; k < x.length; k++) if (x[k] !== y[k]) return false; }
  return true;
}
// Returns {put: [{id, blob}] to store, map: Map(id in the file → id here), renamed: Set(new ids), conflicts: [id in the file], have: Set(ids in the file)}
async function planImportMedia(ents, re, types, want = () => true){
  const plan = {put: [], map: new Map(), renamed: new Set(), conflicts: [], have: new Set()}; let pool = null;
  for (const e of ents) { const id = (re.exec(e.name) || []).pop(); if (!id || !want(id) || plan.have.has(id)) continue; plan.have.add(id);
    const bytes = await inflateEntry(e); if (crc32(bytes) !== e.crc) throw new Error(`the file is damaged (a picture, video or audio file in it, ${id}, is not whole); nothing was imported`);
    const type = types && typeof types[id] === 'string' ? types[id] : '', blob = new Blob([bytes], {type}), here = await idb.get(id);
    if (!here) { plan.put.push({id, blob}); continue; }
    if (await sameBlob(here, blob)) continue;
    plan.conflicts.push(id);
    pool ||= [...new Set([...db.media.map(m => m.id), ...db.audio.map(a => a.id), ...mediaIdsIn(db.presentations), ...[...PD_PUB.values()].flatMap(pdMediaIds)])];
    let same = ''; for (const x of pool) if (x !== id && await sameBlob(await idb.get(x), blob)) { same = x; break; }
    const nid = same || uid() + uid().slice(0, 4); plan.map.set(id, nid); if (!same) { plan.put.push({id: nid, blob}); plan.renamed.add(nid); } }
  return plan;
}
// The library's entries for them: those of the file that are not here yet, with their ids here.
function planMediaItems(list, plan, here){
  const out = [], seen = new Set(here.map(x => x.id)), names = new Set(here.map(x => x.name));
  for (const x of Array.isArray(list) ? list : []) { if (!x || typeof x.id !== 'string' || !/^[\w-]+$/.test(x.id) || typeof x.name !== 'string') continue;
    const id = plan.map.get(x.id) || x.id; if (seen.has(id)) continue; seen.add(id); const y = {...x, id};
    if (id !== x.id) { delete y.designId; if (names.has(y.name)) y.name += ' (from the file)'; }   // another picture than the Studio design here makes
    out.push(y); }
  return out;
}
const planNotes = (plan, list) => plan.conflicts.map(id => { const x = (Array.isArray(list) ? list : []).find(y => y && y.id === id);
  return `${x && typeof x.name === 'string' ? `“${x.name}”` : 'A slide picture'} in the file is not the same as the one with its number here: yours was kept, and the file’s was ${plan.renamed.has(plan.map.get(id)) ? 'added beside it' : 'already here'}`; });
// notes: what the person should know is added to it, in words
async function pdImportFile(f, notes = []){
  await pdLoadAll(); await PD_TIDY;
  const ents = await unzipEntries(f instanceof Blob ? f : new Blob([f.bytes])), man0 = ents.find(e => e.name === 'presentation.json');
  if (!man0) throw new Error('not a SanctuaryCue presentation file');
  let m; try { m = cleanJSON(JSON.parse(new TextDecoder().decode(await inflateEntry(man0, IMPORT_MAX.json)))); }
  catch (e) { throw new Error(/more than/.test(e.message) ? e.message : 'not a SanctuaryCue presentation file'); }
  const probs = pdFileProblems(m); if (probs.length) throw new Error(probs.join('; '));
  const list = Array.isArray(m.media) ? m.media : [], src = pdClean(m.deck), need = new Set(pdMediaIds(src));
  const plan = await planImportMedia(ents, /^media\/([\w-]+)$/, m.blobs, id => need.has(id) || list.some(x => x && x.id === id));
  const deck = pdClean(mediaRemap(structuredClone(src), plan.map)), items = [];
  for (const x of planMediaItems(list, plan, db.media)) if (plan.put.some(p => p.id === x.id) || await idb.get(x.id)) items.push(x);
  let gone = 0; for (const id of need) if (!plan.have.has(id) && !await idb.get(id)) gone++;
  const title = slLine(String(m.title || deck.title || 'Presentation'), PD_LIMITS.name) || 'Presentation';
  deck.title = db.presentations.some(p => p.title === title) ? `${title} (opened ${new Date().toLocaleDateString()})` : title;
  // all of it checked: now it is written, and taken away again if the presentation can't be
  const ids = plan.put.map(x => x.id), added = new Set(items.map(x => x.id)); mediaTrash(ids);   // (stopped half way: the next start removes what nothing uses)
  let p; try { await idb.putAll(plan.put); db.media.push(...items); mlClean(db); p = await pdCreate(deck, {tags: pdTags(Array.isArray(m.tags) ? m.tags : [])}); }
  catch (e) { db.media = db.media.filter(x => !added.has(x.id)); saveNoUndo(); await idb.delAll(ids).catch(() => {}); throw e; }
  notes.push(...planNotes(plan, list)); if (gone) notes.push(`“${title}”: ${gone} picture${gone === 1 ? ' or video is' : 's or videos are'} not in the file and not here`);
  save(); renderAll();
  return p;
}

/* ---------- pictures and PDF ---------- */
// The style the slides need, read from the page's own presentations.css (no network, no scripts in the export).
function pdExportCSS(){
  for (const s of document.styleSheets) if (/presentations\.css$/.test(s.href || '')) { try { return [...s.cssRules].map(r => r.cssText).join('\n'); } catch { return ''; } }
  return '';
}
// one frame of a video, as a PNG (the video itself can't play in an export)
async function pdVideoFrame(src){
  const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = src;
  try {
    await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = () => rej(new Error('video')); setTimeout(() => rej(new Error('video')), 8000); });
    if (v.duration > 0.2) { v.currentTime = Math.min(0.5, v.duration / 2); await new Promise(res => { v.onseeked = res; setTimeout(res, 3000); }); }
    const c = document.createElement('canvas'); c.width = v.videoWidth || 16; c.height = v.videoHeight || 9; c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    return await new Promise(res => c.toBlob(res, 'image/png'));
  } catch { return null; } finally { v.removeAttribute('src'); v.load(); }
}
// Each slide drawn as the screens draw it, as plain HTML with its pictures beside it as files.
async function pdExportPages(deck, slideIds){
  const W = deck.canvas.w, H = deck.canvas.h, files = new Map(), byUrl = new Map(), pages = [];
  const ext = t => ({'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif', 'image/webp': '.webp', 'image/svg+xml': '.svg'})[t] || '.img';
  const mediaURL = async id => { const u = await opMediaURL(id); if (u) byUrl.set(u, id); return u; };
  const box = document.createElement('div'); box.style.cssText = `position:fixed;left:-${W + 100}px;top:0;width:${W}px;height:${H}px;pointer-events:none;contain:strict`;
  document.body.appendChild(box);
  try {
    for (const sid of slideIds) {
      const s = deck.slides.find(x => x.id === sid); if (!s) continue;
      const v = createDeckView(box, {mediaURL, logoId: pdLogoId()}); v.render(pdResolve(deck, s), s.id);
      // wait for the pictures and videos to arrive and the words to be fitted
      for (let i = 0, last = -1, same = 0; i < 60 && same < 4; i++) { await new Promise(r => setTimeout(r, 50));
        const n = box.querySelectorAll('img,video').length; same = n === last ? same + 1 : 0; last = n; }
      await Promise.all([...box.querySelectorAll('img')].map(i => i.decode().catch(() => {})));
      await Promise.all([...box.querySelectorAll('video')].map(vd => vd.readyState >= 2 ? 0 : new Promise(r => { vd.addEventListener('loadeddata', r, {once: true}); setTimeout(r, 5000); })));
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const copy = v.el.cloneNode(true);
      for (const img of copy.querySelectorAll('img')) { const id = byUrl.get(img.getAttribute('src')); if (!id) { img.remove(); continue; }
        if (!files.has(id)) { const b = await idb.get(id); if (b) files.set(id, {name: 'm-' + id + ext(b.type), data: new Uint8Array(await b.arrayBuffer())}); }
        if (files.get(id)) img.setAttribute('src', files.get(id).name); else img.remove(); }
      for (const vd of copy.querySelectorAll('video')) { const src = vd.getAttribute('src'), id = byUrl.get(src), key = 'frame-' + id;
        if (id && !files.has(key)) { const fr = await pdVideoFrame(src); if (fr) files.set(key, {name: 'm-' + id + '-frame.png', data: new Uint8Array(await fr.arrayBuffer())}); }
        const img = document.createElement('img'); img.setAttribute('style', vd.getAttribute('style') || ''); img.className = vd.className;
        if (id && files.get(key)) { img.setAttribute('src', files.get(key).name); vd.replaceWith(img); } else vd.remove(); }
      copy.querySelectorAll('script,iframe,object,embed,link,meta').forEach(n => n.remove());
      copy.style.cssText = `position:relative;width:${W}px;height:${H}px;overflow:hidden`;
      pages.push(copy.outerHTML);
      v.destroy(); box.innerHTML = '';
    }
  } finally { box.remove(); }
  return {pages, files: [...files.values()], css: pdExportCSS()};
}
// kind: png | jpeg | pdf; which: 'all' (the slides that are not hidden) or a slide id
async function pdExportPictures(id, kind, which = 'all'){
  const deck = PD_PUB.get(id), p = pdEntry(id); if (!deck || !p) return toast('That presentation is not ready yet');
  if (!host || !host.pdRender) return toast('Saving pictures needs the SanctuaryCue app');
  const ids = which === 'all' ? deck.slides.filter(s => !s.hidden).map(s => s.id) : [which];
  if (!ids.length) return toast('Every slide is hidden: nothing to save');
  toast(`Drawing ${ids.length} slide${ids.length === 1 ? '' : 's'}…`);
  const r = await pdExportPages(deck, ids);
  const res = await host.pdRender(r.pages, r.files, {w: deck.canvas.w, h: deck.canvas.h, kind, name: (p.title || 'Presentation').replace(/[\\/:*?"<>|]/g, '_'), css: r.css});
  if (!res || res.canceled) return;
  if (res.error) return toast('Not saved: ' + res.error);
  toast(kind === 'pdf' ? `Saved ${String(res.path || '').replace(/^.*[\\/]/, '')}` : `Saved ${res.count} picture${res.count === 1 ? '' : 's'}`);
  return res;
}
function pdExportUI(id, slideId){
  const p = pdEntry(id); if (!p) return;
  const draft = pdOpen() && PD.id === id && PD.draft;
  const m = modal('Export ' + p.title, `${draft ? '<p class="muted"><b>Your draft isn’t published:</b> what is saved is the published version (the one on the screens).</p>' : ''}
    <div class="ldBtnGrid" style="grid-template-columns:1fr">
      <button data-x="file">📦 Presentation file (.sancuepres): to open on another computer</button>
      <button data-x="pdf">📄 PDF, one slide a page</button>
      <button data-x="png">🖼 Pictures (PNG), one for each slide</button><button data-x="jpeg">🖼 Pictures (JPEG), one for each slide</button>
      ${slideId ? '<button data-x="one">🖼 This slide as a picture (PNG)</button>' : ''}</div>
    <p class="muted">Hidden slides are left out. A video is saved as one picture from it. Speaker notes are never in the pictures or the PDF.</p>`);
  m.querySelectorAll('[data-x]').forEach(b => b.onclick = () => { $('#modal').classList.remove('open'); const x = b.dataset.x;
    if (x === 'file') return pdExportFile(id);
    if (x === 'one') return pdExportPictures(id, 'png', slideId);
    pdExportPictures(id, x); });
}
