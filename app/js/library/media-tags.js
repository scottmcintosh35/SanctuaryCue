"use strict";
/* --- media tags, and putting back a file that went missing --- */
function mediaTags(){ const n = new Map(); for (const m of db.media) for (const t of m.tags || []) n.set(t, (n.get(t) || 0) + 1); return [...n].sort((a, b) => a[0].localeCompare(b[0])); }
const cleanTags = s => [...new Set(String(s || '').split(',').map(t => t.trim().replace(/\s+/g, ' ')).filter(Boolean).map(t => t.slice(0, 30)))];
function editMediaInfo(id){
  const m = mediaItem(id); if (!m) return; const all = mediaTags().map(x => x[0]);
  const md = modal(m.type === 'video' ? 'Video' : 'Picture', `
    <label>Name</label><input id="miN" style="width:100%" value="${esc(m.name)}">
    <label style="margin-top:10px;display:block">Tags <span class="muted">(separate with commas, e.g. Christmas, countdown, worship)</span></label>
    <input id="miT" style="width:100%" value="${esc((m.tags || []).join(', '))}" placeholder="e.g. Christmas, Easter, worship, announcements">
    ${all.length ? `<p class="muted" style="margin:6px 0 0;font-size:12px">Click to add: ${all.map(t => `<a href="#" data-addt="${esc(t)}" class="tagchip" style="text-decoration:none;color:inherit">${esc(t)}</a>`).join('')}</p>` : ''}
    ${m.designId && db.designs.some(d => d.id === m.designId) ? '<div class="row" style="margin-top:14px"><button class="sm acc" id="miStudio">🎨 Edit in the Studio</button><span class="muted" style="font-size:12px">Saving there updates this picture everywhere it\'s used.</span></div>' : ''}
    <div class="row" style="margin-top:14px"><button class="sm" id="miRep">⇄ Replace file…</button><span class="muted" style="font-size:12px">Picks a new file for this ${m.type === 'video' ? 'video' : 'picture'}. Every schedule, theme and slide that uses it gets the new one.</span></div>`,
    () => { const n = $('#miN').value.trim(); if (n) m.name = n; const t = cleanTags($('#miT').value); if (t.length) m.tags = t; else delete m.tags; save(); renderMedia(); renderService(); }, 'Save');
  md.querySelectorAll('[data-addt]').forEach(a => a.onclick = e => { e.preventDefault(); const t = cleanTags($('#miT').value); if (!t.includes(a.dataset.addt)) t.push(a.dataset.addt); $('#miT').value = t.join(', '); });
  $('#miRep').onclick = async () => { if (await replaceMediaFile('media', id)) md.classList.remove('open'); };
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

