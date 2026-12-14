"use strict";
/* --- media playlists: pictures and videos that play by themselves --- */
function playlistMedia(it){
  if (it.tag) return db.media.filter(m => (m.tags || []).includes(it.tag) && (m.type === 'image' || m.type === 'video')).sort((a, b) => a.name.localeCompare(b.name, undefined, {numeric: true}));
  return (it.mediaIds || []).map(mediaItem).filter(m => m && (m.type === 'image' || m.type === 'video')); }
// the length of each video, so a playlist moves on when it ends
async function probeVideoDur(m){
  if (!m || m.type !== 'video' || m.dur) return; const b = await idb.get(m.id); if (!b) return;
  const u = URL.createObjectURL(b);
  try { m.dur = await new Promise(res => { const v = document.createElement('video'); v.preload = 'metadata'; v.muted = true;
    v.onloadedmetadata = () => res(isFinite(v.duration) && v.duration > 0 ? Math.round(v.duration * 10) / 10 : 0); v.onerror = () => res(0); setTimeout(() => res(0), 8000); v.src = u; }) || undefined; }
  finally { URL.revokeObjectURL(u); }
  if (!m.dur) delete m.dur; }
async function probePlaylist(it){ let n = 0; for (const m of playlistMedia(it)) if (m.type === 'video' && !m.dur) { await probeVideoDur(m); if (m.dur) n++; } if (n) save(); }
function editPlaylist(it){
  const isNew = !it, d = it ? structuredClone(it) : {type: 'playlist', title: 'Playlist', mediaIds: [], secs: 8, loop: true};
  const all = db.media.filter(m => m.type === 'image' || m.type === 'video'), tags = mediaTags().map(([t]) => t);
  let src = d.tag ? 'tag' : 'pick', q = '';
  const m = modal(isNew ? 'New playlist' : `Playlist · ${itemTitle(it)}`, `
    <div class="grid3"><div style="grid-column:span 2"><label>Name</label><input id="plName" value="${esc(d.title || '')}" style="width:100%"></div>
      <div><label>Each picture shows for</label><div class="row" style="align-items:center;gap:4px"><input id="plSecs" type="number" min="1" max="600" value="${+d.secs || 8}" style="width:80px"> <span class="muted">seconds</span></div></div></div>
    <div class="row" style="margin:8px 0;gap:14px;align-items:center;flex-wrap:wrap"><label class="chk"><input type="checkbox" id="plLoop" ${d.loop !== false ? 'checked' : ''}> Start again after the last one</label>
      <label class="chk" title="Show the whole picture, with black bars if it doesn't fill the screen"><input type="checkbox" id="plFit" ${d.fit === 'contain' ? 'checked' : ''}> Show whole pictures (don't crop)</label>
      <span class="muted" style="font-size:12px">Videos play to the end, without sound.</span></div>
    <div class="row" style="gap:14px;align-items:center;margin-bottom:6px"><label class="chk"><input type="radio" name="plSrc" value="pick" ${src === 'pick' ? 'checked' : ''}> Pictures and videos I choose</label>
      <label class="chk" ${tags.length ? '' : 'title="Give pictures tags with ✎ in Media first"'}><input type="radio" name="plSrc" value="tag" ${src === 'tag' ? 'checked' : ''} ${tags.length ? '' : 'disabled'}> Everything tagged
        <select id="plTag" ${tags.length ? '' : 'disabled'}>${tags.map(t => `<option ${t === d.tag ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label></div>
    <div id="plBody"></div>`, () => {
      d.title = $('#plName', m).value.trim() || 'Playlist'; d.secs = Math.max(1, Math.min(600, +$('#plSecs', m).value || 8)); d.loop = $('#plLoop', m).checked;
      if ($('#plFit', m).checked) d.fit = 'contain'; else delete d.fit;
      if (src === 'tag') { d.tag = $('#plTag', m).value; delete d.mediaIds; } else { delete d.tag; d.mediaIds = d.mediaIds || []; }
      if (!playlistMedia(d).length) { toast(src === 'tag' ? 'Nothing has that tag yet' : 'Click some pictures or videos to add them'); return false; }
      if (isNew) { addToService(d); probePlaylist(svc().items[svc().items.length - 1]); }
      else { const keep = it.id; for (const k of Object.keys(it)) delete it[k]; Object.assign(it, d, {id: keep}); save(); probePlaylist(it); renderService(); renderSlides();
        if (live.itemId === it.id) { live.slides = slidesFor(it); broadcast(); } }
    }, isNew ? 'Add to the schedule' : 'Save');
  m.querySelector('.card').style.width = 'min(980px, 96vw)';
  const draw = () => {
    const B = $('#plBody', m);
    if (src === 'tag') { const list = playlistMedia({tag: $('#plTag', m).value});
      B.innerHTML = `<p class="muted">${list.length} picture${list.length === 1 ? '' : 's'} and video${list.length === 1 ? '' : 's'}, in name order. Anything you tag later joins the playlist by itself.</p>
        <div class="plgrid">${list.map(x => `<div class="plth" data-th="${x.id}" title="${esc(x.name)}"><span>${esc(x.name)}</span></div>`).join('')}</div>`; }
    else { const ids = d.mediaIds ||= [], shown = all.filter(x => !q || x.name.toLowerCase().includes(q) || (x.tags || []).some(t => t.toLowerCase().includes(q)));
      B.innerHTML = `<div style="display:grid;grid-template-columns:1fr 260px;gap:12px"><div><input id="plQ" placeholder="🔍 Search media or tags" value="${esc(q)}" style="width:100%;margin-bottom:6px">
          <div class="plgrid">${shown.map(x => `<div class="plth ${ids.includes(x.id) ? 'on' : ''}" data-pick="${x.id}" data-th="${x.id}" title="${esc(x.name)}${x.type === 'video' ? ' (video)' : ''}">${ids.includes(x.id) ? `<b>${ids.indexOf(x.id) + 1}</b>` : ''}<span>${x.type === 'video' ? '🎞 ' : ''}${esc(x.name)}</span></div>`).join('') || '<p class="muted">No pictures or videos yet: add some in Media first.</p>'}</div></div>
        <div><div class="side-h" style="margin-top:0">In the playlist (${ids.length})</div><div class="list" style="max-height:44vh;overflow:auto">${ids.map((id, i) => `<div class="it" style="display:flex;gap:4px;align-items:center;padding:3px 6px"><span class="grow" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${i + 1}. ${esc(mediaItem(id)?.name || '?')}</span>
          <button class="sm" data-up="${i}" ${i ? '' : 'disabled'}>↑</button><button class="sm" data-dn="${i}" ${i < ids.length - 1 ? '' : 'disabled'}>↓</button><button class="sm" data-rmv="${i}">✕</button></div>`).join('') || '<p class="muted">Click pictures and videos on the left to add them, in the order they should play.</p>'}</div></div></div>`;
      const qi = $('#plQ', m); qi.oninput = () => { q = qi.value.trim().toLowerCase(); draw(); const n = $('#plQ', m); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
      B.querySelectorAll('[data-pick]').forEach(el => el.onclick = () => { const id = el.dataset.pick, k = ids.indexOf(id); if (k >= 0) ids.splice(k, 1); else ids.push(id); draw(); });
      B.querySelectorAll('[data-up]').forEach(b => b.onclick = () => { const i = +b.dataset.up; [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]]; draw(); });
      B.querySelectorAll('[data-dn]').forEach(b => b.onclick = () => { const i = +b.dataset.dn; [ids[i + 1], ids[i]] = [ids[i], ids[i + 1]]; draw(); });
      B.querySelectorAll('[data-rmv]').forEach(b => b.onclick = () => { ids.splice(+b.dataset.rmv, 1); draw(); }); }
    B.querySelectorAll('[data-th]').forEach(async el => { const x = mediaItem(el.dataset.th), u = x && await opMediaURL(x.id); if (!u) return;
      if (x.type === 'video') el.insertAdjacentHTML('afterbegin', `<video src="${u}#t=1" muted preload="metadata"></video>`); else el.style.backgroundImage = `url("${u}")`; });
  };
  m.querySelectorAll('[name="plSrc"]').forEach(r => r.onchange = () => { src = r.value; draw(); });
  $('#plTag', m).onchange = () => { if (src !== 'tag') { src = 'tag'; m.querySelector('[name="plSrc"][value="tag"]').checked = true; } draw(); };
  draw();
}

