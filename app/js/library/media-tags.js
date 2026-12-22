"use strict";
/* --- media tags, and putting back a file that went missing --- */
function mediaTags(list = db.media){ const n = new Map(); for (const m of list) for (const t of m.tags || []) n.set(t, (n.get(t) || 0) + 1); return [...n].sort((a, b) => a[0].localeCompare(b[0])); }
const cleanTags = s => [...new Set(String(s || '').split(',').map(t => t.trim().replace(/\s+/g, ' ')).filter(Boolean).map(t => t.slice(0, 30)))];
const mediaCats = () => [...new Set([...ML_CATS, ...mediaEntries().map(m => m.cat).filter(Boolean)])];
function editMediaInfo(id){
  const kind = mediaItem(id) ? 'media' : 'audio', m = mediaAny(id); if (!m) return; const all = mediaTags(mediaEntries()).map(x => x[0]), cols = db.mediaCols;
  const md = modal(kind === 'audio' ? 'Audio' : m.type === 'video' ? 'Video' : 'Picture', `
    <label>Name</label><input id="miN" style="width:100%" value="${esc(m.name)}">
    <div class="grid2" style="margin-top:10px"><div><label for="miF">Folder</label><input id="miF" list="miFL" style="width:100%" value="${esc(m.folder || '')}" placeholder="e.g. Christmas/2026"><datalist id="miFL">${mlFolderTree(mediaEntries(), db.mediaFolders).map(x => `<option value="${esc(x.path)}">`).join('')}</datalist></div>
      <div><label for="miC">Category</label><input id="miC" list="miCL" style="width:100%" value="${esc(m.cat || '')}" placeholder="e.g. Background"><datalist id="miCL">${mediaCats().map(x => `<option value="${esc(x)}">`).join('')}</datalist></div></div>
    <label style="margin-top:10px;display:block">Tags <span class="muted">(separate with commas, e.g. Christmas, countdown, worship)</span></label>
    <input id="miT" style="width:100%" value="${esc((m.tags || []).join(', '))}" placeholder="e.g. Christmas, Easter, worship, announcements">
    ${all.length ? `<p class="muted" style="margin:6px 0 0;font-size:12px">Click to add: ${all.map(t => `<a href="#" data-addt="${esc(t)}" class="tagchip" style="text-decoration:none;color:inherit">${esc(t)}</a>`).join('')}</p>` : ''}
    <label class="chk" style="margin-top:10px"><input type="checkbox" id="miFav" ${m.fav ? 'checked' : ''}> ★ Favourite</label>
    ${cols.length ? `<div style="margin-top:8px"><label>Collections</label><div class="row" style="flex-wrap:wrap;gap:4px 14px">${cols.map(c => `<label class="chk"><input type="checkbox" data-mico="${c.id}" ${c.ids.includes(id) ? 'checked' : ''}> ${esc(c.name)}</label>`).join('')}</div></div>` : ''}
    <label for="miL" style="margin-top:10px;display:block">Where it is from, and its licence <span class="muted">(goes with it when you export it)</span></label><input id="miL" style="width:100%" value="${esc(m.licence || '')}" placeholder="e.g. Photo by our church · public domain · licence number">
    ${m.designId && db.designs.some(d => d.id === m.designId) ? '<div class="row" style="margin-top:14px"><button class="sm acc" id="miStudio">🎨 Edit in the Studio</button><span class="muted" style="font-size:12px">Saving there updates this picture everywhere it\'s used.</span></div>' : ''}
    <div class="row" style="margin-top:14px"><button class="sm" id="miRep">⇄ Replace file…</button><span class="muted" style="font-size:12px">Picks a new file for this ${kind === 'audio' ? 'audio' : m.type === 'video' ? 'video' : 'picture'}. Everything that uses it gets the new one.</span></div>
    <p class="muted" id="miInfo" style="font-size:12px"></p>`,
    () => { const n = $('#miN').value.trim(); if (n) m.name = n; Object.assign(m, {tags: cleanTags($('#miT').value), folder: $('#miF').value, cat: $('#miC').value, fav: $('#miFav').checked, licence: $('#miL').value}); mlCleanEntry(m);
      md.querySelectorAll('[data-mico]').forEach(x => { const c = db.mediaCols.find(y => y.id === x.dataset.mico); if (c) c.ids = x.checked ? [...new Set([...c.ids, id])] : c.ids.filter(y => y !== id); }); save(); renderMedia(); renderService(); renderAudioBar(); }, 'Save');
  miWant(id, kind === 'audio' ? 'audio' : m.type).then(() => { const e = $('#miInfo', md); if (e) e.textContent = [mediaFacts(m), (mediaInfo(id).mime || '').split(';')[0], m.file, m.added && 'added ' + new Date(m.added).toLocaleDateString()].filter(Boolean).join(' · '); });
  md.querySelectorAll('[data-addt]').forEach(a => a.onclick = e => { e.preventDefault(); const t = cleanTags($('#miT').value); if (!t.includes(a.dataset.addt)) t.push(a.dataset.addt); $('#miT').value = t.join(', '); });
  $('#miRep').onclick = async () => { if (await replaceMediaFile(kind, id)) md.classList.remove('open'); };
  if ($('#miStudio')) $('#miStudio').onclick = () => { md.classList.remove('open'); openStudio(m.designId); };
}
function replaceMediaFile(kind, id){
  const it = kind === 'audio' ? audioItem(id) : mediaItem(id); if (!it) return Promise.resolve(false);
  return new Promise(res => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = kind === 'audio' ? 'audio/*,.aif,.aiff,.wma,.flac,.opus' : 'image/*,video/*';
    inp.onchange = async () => {
      const f = inp.files[0]; if (!f) return res(false);
      try {
        if (kind === 'audio') {
          if (AP.id === id) { stopAudio(); AP.el.removeAttribute('src'); AP.el.load(); AP.id = null; }
          await importAudio(f, id);
        } else {
          if (!/^(image|video)\//.test(f.type)) throw new Error('that isn’t a picture or a video');
          await idb.put(id, f); it.type = f.type.startsWith('video') ? 'video' : 'image';
        }
        if (opMediaCache[id]) { URL.revokeObjectURL(opMediaCache[id]); delete opMediaCache[id]; }
        send({type: 'forget', id}); save(); renderLeft(); renderService(); renderSlides(); renderCue(); preflightBadge();
        host && host.log && host.log('info', `replaced the file for ${kind} “${it.name}” with ${f.name}`);
        toast(`“${it.name}” now uses ${f.name}`); res(true);
      } catch (e) { toast('Could not use that file: ' + (e.message || e)); res(false); }
    };
    inp.oncancel = () => res(false);
    inp.click();
  });
}

