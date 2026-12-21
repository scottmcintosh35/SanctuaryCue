"use strict";
/* ------------------------------------------------------------------ */
/* Presentation files (.sancuepres) and pictures/PDF of the slides (1.39) */
/* ------------------------------------------------------------------ */
/* A .sancuepres file is a plain stored zip (zipStore, as schedule files): presentation.json (the published deck,
   its tags, the media it uses) and media/<id> for each picture or video. Only the published version is saved: a
   draft stays on this computer. Opening one adds a new presentation (never replaces one) and only the media that
   is not here yet. Pictures and PDFs are drawn by the same renderer as the screens, then saved by the main process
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
  if (!m.deck || typeof m.deck !== 'object' || !Array.isArray(m.deck.slides) || !m.deck.slides.length || !pdClean(m.deck)) return ['the presentation in it could not be read'];
  if (m.media !== undefined && !Array.isArray(m.media)) return ['its list of media is damaged'];
  return [];
}
async function pdImportFile(f){
  const ents = await unzipEntries(f instanceof Blob ? f : new Blob([f.bytes])), man0 = ents.find(e => e.name === 'presentation.json');
  if (!man0) throw new Error('not a SanctuaryCue presentation file');
  let m; try { m = cleanJSON(JSON.parse(new TextDecoder().decode(await inflateEntry(man0, IMPORT_MAX.json)))); }
  catch (e) { throw new Error(/more than/.test(e.message) ? e.message : 'not a SanctuaryCue presentation file'); }
  const probs = pdFileProblems(m); if (probs.length) throw new Error(probs.join('; '));
  const deck = pdClean(m.deck), need = new Set(pdMediaIds(deck)), types = m.blobs && typeof m.blobs === 'object' ? m.blobs : {};
  for (const e of ents) { const mm = /^media\/([\w-]+)$/.exec(e.name); if (!mm || !need.has(mm[1]) && !(m.media || []).some(x => x && x.id === mm[1])) continue;
    if (await idb.get(mm[1])) continue;
    await idb.put(mm[1], new Blob([await inflateEntry(e)], {type: typeof types[mm[1]] === 'string' ? types[mm[1]] : ''})); }
  for (const x of m.media || []) if (x && typeof x.id === 'string' && typeof x.name === 'string' && !mediaItem(x.id) && await idb.get(x.id)) db.media.push(x);
  const title = slLine(String(m.title || deck.title || 'Presentation'), PD_LIMITS.name) || 'Presentation';
  deck.title = db.presentations.some(p => p.title === title) ? `${title} (opened ${new Date().toLocaleDateString()})` : title;
  const p = await pdCreate(deck, {tags: pdTags(Array.isArray(m.tags) ? m.tags : [])});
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
