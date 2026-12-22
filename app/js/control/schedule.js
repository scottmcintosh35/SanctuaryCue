"use strict";
/* --- schedule --- */
function newItemFrom(d){
  if (d.t === 'song' && song(d.id)) return {type:'song', songId: d.id};
  if (d.t === 'media' && mediaItem(d.id)) return {type:'media', mediaId: d.id};
  if (d.t === 'audio' && audioItem(d.id)) return {type:'audio', audioId: d.id};
  if (d.t === 'youtube' && ytItem(d.id)) return {type:'youtube', ytId: d.id};
  if (d.t === 'pres' && pres(d.id)) return {type:'presentation', presId: d.id};
  if (d.t === 'preview' && ui.preview) { const {id, ...rest} = ui.preview; return JSON.parse(JSON.stringify(rest)); }
  return null;
}
/* --- backgrounds dropped onto schedule items --- */
const takesBg = it => !!it && ['song', 'scripture', 'text', 'presentation', 'countdown'].includes(it.type);
const bgDragMedia = () => { const d = ui.drag; const m = d && d.t === 'media' && mediaItem(d.id); return m && (m.type === 'image' || m.type === 'video') ? m : null; };
/* Media over the middle of a lyrics item sets its background; over the top edge it is inserted as a cue. */
function bgDropOn(row, e){
  if (!bgDragMedia()) return false;
  const it = svc().items.find(i => i.id === row.dataset.id); if (!takesBg(it)) return false;
  const r = row.getBoundingClientRect(); return e.clientY - r.top > r.height * 0.3;
}
function setItemBg(it, m){
  if (!it) return;
  if (m) it.bgMediaId = m.id; else delete it.bgMediaId;
  save(); renderService(); if (ui.selItemId === it.id) renderSlides();
  if (live.itemId === it.id) {
    if (m) { live.bg = {kind: m.type, mediaId: m.id}; live.clearBg = false; }
    else { const tb = themeBg(it); if (tb) live.bg = {...tb}; }
    broadcast();
  } else renderCue();
  toast(m ? `“${itemTitle(it)}” now uses ${m.type === 'video' ? 'video' : 'picture'} “${m.name}” as its background` : `Background removed from “${itemTitle(it)}”`);
}
function handleScheduleDrop(dt, beforeId){
  const s = svc(); const nw = dt.getData('text/x-sanctuary'), mv = dt.getData('text/x-sanctuary-move');
  let item = null;
  if (nw) { const n = newItemFrom(JSON.parse(nw)); if (!n) return false; item = {id: uid(), ...n}; }
  else if (mv) { if (mv === beforeId) return true; const from = s.items.findIndex(i => i.id === mv); if (from < 0) return false; [item] = s.items.splice(from, 1); }
  else return false;
  const to = beforeId ? s.items.findIndex(i => i.id === beforeId) : -1;
  if (to < 0) s.items.push(item); else s.items.splice(to, 0, item);
  save(); renderService(); if (nw) toast(`Added “${itemTitle(item)}”`);
  return true;
}
function addToService(item){ svc().items.push({id:uid(), ...item}); save(); renderService(); toast(`Added to “${svc().name}”`); }
function renderService(){
  const s = svc(), P = $('#svcPane'), pi = planInfo(s);
  P.innerHTML = `<div class="row" style="margin-bottom:6px"><button class="sm" id="addHdr">＋ Header</button><button class="sm" id="addTxt">＋ Text slides</button><button class="sm" id="addCd" title="A countdown clock before the service">＋ Countdown</button><button class="sm" id="addCol">＋ Colour bg</button><button class="sm" id="svcTiming" title="Plan this service: start time and lengths, who does what, notes and a to-do list">📋 Plan${pi.total ? ' · ' + fmtLen(pi.total) : ''}</button></div>
    <div class="list" id="svcList">${s.items.map(it => `<div class="it ${it.type==='header'?'hdr':''} ${it.id===ui.selItemId?'sel':''} ${it.id===live.itemId?'live':''}" draggable="${volOn() && !volMay('order') ? 'false' : 'true'}" data-id="${it.id}" ${volSimple() && it.type !== 'header' ? `aria-label="${esc(itemTitle(it))}"` : ''}>
      ${it.type==='header' ? `<span class="t">${esc(itemTitle(it))}</span>` : `<span class="th" data-th="${it.id}"></span><span class="col"><span class="t">${esc(itemTitle(it))}</span><span class="nt ${it.notes ? '' : 'add'}" data-note="${it.id}" title="${it.notes ? esc(it.notes) + '\n\n' : ''}Click to ${it.notes ? 'change' : 'add'} a note for this item">${it.notes ? '✎ ' + esc(it.notes.split('\n')[0]) : '＋ notes'}</span><span class="k">${it.who ? `<span class="who" title="Who does this">👤 ${esc(it.who)}</span> · ` : ''}${+it.plan ? `<span class="pl" title="Planned${pi.at[it.id] != null && s.start ? ' start ' + planClock(s, pi.at[it.id]) + ',' : ''} length ${fmtLen(+it.plan)}">⏱ ${s.start ? planClock(s, pi.at[it.id]) + ' · ' : ''}${fmtLen(+it.plan)}</span> · ` : ''}${({presentation:'slides', scripture:'bible'})[it.type] || it.type}${it.stopAt ? ` · stops ${esc(stopClock(it.id))}` : ''}${it.type === 'song' && song(it.songId)?.number ? ` · #${esc(song(it.songId).number)}` : ''}${it.type === 'song' && song(it.songId)?.key ? ` · key ${esc(transposeKey(song(it.songId).key, +it.transpose || 0))}` : ''}</span></span>`}${it.bgMediaId && mediaItem(it.bgMediaId) ? `<span class="bgb" data-bgx="${it.id}" title="Background: ${esc(mediaItem(it.bgMediaId).name)} (click to remove)">${mediaItem(it.bgMediaId).type === 'video' ? '🎞' : '🖼'}</span>` : ''}${volSimple() && it.type !== 'header' ? (volMay('order') && it.id === ui.selItemId ? `<span class="vmv"><button data-mv="-1" title="Move up">▲</button><button data-mv="1" title="Move down">▼</button></span>` : '') + `<button class="vgo" title="Show “${esc(itemTitle(it))}” on the screens">▶</button>` : ''}<button class="sm" data-del="${it.id}" title="Remove">✕</button></div>`).join('')
      || '<div class="muted" style="padding:16px 4px">Empty schedule. Drag songs, scripture and media here from below, or use ＋.</div>'}</div>`;
  $('#addHdr').onclick = async () => { const t = await ask('Header title', 'Message'); if (t) { s.items.push({id:uid(), type:'header', title:t}); save(); renderService(); } };
  $('#addTxt').onclick = () => editText();
  $('#addCd').onclick = addCountdown;
  $('#svcTiming').onclick = () => openPlan();
  $('#addCol').onclick = async () => { const c = await ask('Background colour', '#1e3a5f', 'color'); if (c) { live.bg = {kind:'color', color:c}; live.clearBg = false; broadcast(); } };
  P.querySelectorAll('.it').forEach(el => {
    el.onclick = e => { if (e.target.dataset.del) return; if (e.target.closest('.vgo')) { ui.selItemId = el.dataset.id; goLive(el.dataset.id, 0); return; } if (e.target.dataset.mv) return svcMove(el.dataset.id, +e.target.dataset.mv);
      if (e.target.dataset.note && !volOn()) { editItemNote(s.items.find(i => i.id === e.target.dataset.note)); return; }
      if (e.target.dataset.bgx) { const it = s.items.find(i => i.id === e.target.dataset.bgx); if (confirm(`Remove the background from “${itemTitle(it)}”?`)) setItemBg(it, null); return; } const it = s.items.find(i => i.id === el.dataset.id); if (it.type === 'header') return; ui.preview = null; ui.selItemId = it.id; renderService(); renderSlides(); renderCue(); };
    el.ondblclick = e => { if (e.target.closest && e.target.closest('.vgo,.vmv')) return; const it = s.items.find(i => i.id === el.dataset.id); if (it.type !== 'header') goLive(it.id, 0); };
    el.ondragstart = e => { e.dataTransfer.setData('text/x-sanctuary-move', el.dataset.id); e.dataTransfer.effectAllowed = 'move'; };
  });
  drawItemThumbs(P);
  P.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { s.items = s.items.filter(i => i.id !== b.dataset.del); if (ui.selItemId === b.dataset.del) ui.selItemId = null; save(); renderService(); renderSlides(); });
}

// the small picture on each schedule item: its first slide over the background it will show with
function itemThumbBg(it, sl){
  if (sl?.media) return {kind: sl.media.type, mediaId: sl.media.id};
  if (sl?.yt) return {kind: 'yt'};
  if (it.type === 'media') { const m = mediaItem(it.mediaId); return m ? {kind: m.type, mediaId: m.id} : null; }
  if (it.bgMediaId && mediaItem(it.bgMediaId)) return {kind: mediaItem(it.bgMediaId).type, mediaId: it.bgMediaId};
  return themeBg(it);
}
function drawItemThumbs(P){
  P.querySelectorAll('[data-th]').forEach(async el => {
    const it = svc().items.find(i => i.id === el.dataset.th); if (!it) return;
    let sl = null; try { sl = slidesFor(it)[0] || null; } catch {}
    const th = itemTheme(it) || {}, bg = itemThumbBg(it, sl);
    if (sl && !sl.media && !sl.yt) { el.textContent = (sl.cd ? [sl.text, '0:00'].filter(Boolean).join('\n') : sl.text || '').split('\n').slice(0, 6).join('\n');
      el.style.fontFamily = th.font || ''; el.style.color = th.color || '#fff'; el.style.fontWeight = th.bold ? 700 : 400; }
    if (!bg) return;
    if (bg.kind === 'color') { el.style.background = bg.color; return; }
    if (bg.kind === 'yt') { el.style.background = '#600'; el.textContent = '▶'; el.style.fontSize = '16px'; return; }
    const u = await opMediaURL(bg.mediaId); if (!u) return;
    if (bg.kind === 'video') el.insertAdjacentHTML('afterbegin', `<video src="${u}#t=1" muted preload="metadata"></video>`);
    else { el.style.backgroundImage = `url("${u}")`; if (sl?.media?.fit === 'contain') el.style.backgroundSize = 'contain'; }
  });
}
function editItemNote(it){
  if (!it) return;
  const m = modal(`Notes · ${itemTitle(it)}`, `<p class="muted" style="margin-top:0">A note for whoever runs the screens, e.g. “Pastor reads verse 3 first” or “repeat the chorus twice”. It shows under the item in the schedule (only on this computer's main window) and travels with the schedule in <b>💾 Save</b>.</p>
    <textarea id="inText" style="width:100%;height:150px;font:14px/1.45 'Segoe UI',Arial,sans-serif" placeholder="Type a note…">${esc(it.notes || '')}</textarea>`,
    m => { const v = $('#inText', m).value.trim(); if (v) it.notes = v; else delete it.notes; save(); renderService(); }, 'Save');
  setTimeout(() => $('#inText', m).focus(), 50);
}

