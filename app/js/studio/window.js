"use strict";
/* --- The Studio window --- */
let DS = null;   // {d, sel, undo:[], redo:[], tool, dirty}
function dsNew(starter){ const B = brand(), s = STARTERS.find(x => x.k === starter) || STARTERS[0], g = s.make(B);
  return {id: uid(), name: s.k === 'blank' ? 'New design' : s.name.split(' · ')[0], w: DS_W, h: DS_H, bg: g.bg, els: g.els}; }
function openStudio(designId, starter){
  if (volOn()) return;
  const src = designId && db.designs.find(x => x.id === designId);
  DS = {d: src ? structuredClone(src) : dsNew(starter || 'curves'), sel: null, undo: [], redo: [], tool: src ? 'text' : 'templates', dirty: !src};
  let el = $('#studio'); if (!el) { el = document.createElement('div'); el.id = 'studio'; document.body.appendChild(el); }
  el.innerHTML = `<div class="dsTop"><b>🎨 Studio</b><input id="dsName" title="The name of the picture in Media">
      <select id="dsSize" title="Picture size"><option value="1920x1080">Screen 16:9 (1920 × 1080)</option><option value="1440x1080">Screen 4:3 (1440 × 1080)</option>
        <option value="1080x1080">Square post (1080 × 1080)</option><option value="1080x1920">Phone story (1080 × 1920)</option></select>
      <button class="sm" id="dsUndo" title="Undo (Ctrl+Z)">↶</button><button class="sm" id="dsRedo" title="Redo (Ctrl+Y)">↷</button><span class="grow"></span>
      <button class="sm" id="dsSet" title="Make Welcome, Offering, Closing and other pictures that match this design">✦ Make a matching set…</button>
      <button class="sm" id="dsExport" title="Save the picture as a PNG file, e.g. for the website, social media or the bulletin">⇩ Export picture…</button>
      <button class="sm acc" id="dsSave" title="Keep the picture in Media, ready for the schedule, themes and playlists">💾 Save to Media</button><button class="sm" id="dsHelp" title="How the Studio works">❓</button><button class="sm" id="dsClose">Close</button></div>
    <div class="dsBody"><div class="dsTools">${[['templates', '▦ Templates'], ['text', 'T Text'], ['shapes', '◆ Shapes'], ['image', '🖼 Pictures'], ['qr', '▣ QR code'], ['bg', '◐ Background'], ['brand', '★ Brand kit'], ['layers', '☰ Layers']]
        .map(([k, n]) => `<button data-tool="${k}">${n}</button>`).join('')}<div id="dsPane"></div></div>
      <div class="dsStage" id="dsStage"><div class="dsWrap" id="dsWrap"><canvas id="dsCv"></canvas><div id="dsOv"></div></div><div class="dsInfo" id="dsInfo"></div></div>
      <div class="dsProps" id="dsProps"></div></div>`;
  el.classList.add('open');
  $('#dsName').value = DS.d.name; $('#dsName').oninput = e => { DS.d.name = e.target.value; DS.dirty = true; };
  $('#dsSize').onchange = e => { const [w, h] = e.target.value.split('x').map(Number); dsChange(() => { const kx = w / DS.d.w, ky = h / DS.d.h, k = Math.min(kx, ky);
    for (const x of DS.d.els) { const cx = (x.x + x.w / 2) * kx, cy = (x.y + x.h / 2) * ky; x.w *= k; x.h *= k; if (x.t === 'text') x.size = Math.round(x.size * k); x.x = cx - x.w / 2; x.y = cy - x.h / 2; }
    DS.d.w = w; DS.d.h = h; }); dsLayout(); };
  $('#dsUndo').onclick = () => dsUndo(-1); $('#dsRedo').onclick = () => dsUndo(1);
  $('#dsClose').onclick = dsClose; $('#dsHelp').onclick = () => openHelp('studio'); $('#dsSave').onclick = () => dsSaveNow();
  $('#dsExport').onclick = dsExport; $('#dsSet').onclick = dsMakeSet;
  el.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => { DS.tool = DS.tool === b.dataset.tool && b.dataset.tool !== 'templates' ? DS.tool : b.dataset.tool; dsPane(); });
  dsWireStage(); dsLayout(); dsPane(); dsProps();
  if (!dsClose.keys) { dsClose.keys = true; document.addEventListener('keydown', dsKey, true); window.addEventListener('resize', () => DS && dsLayout()); }
  loadFonts().then(f => { let dl = $('#dsFonts'); if (!dl) { dl = document.createElement('datalist'); dl.id = 'dsFonts'; document.body.appendChild(dl); } dl.innerHTML = f.map(x => `<option value="${esc(x)}">`).join(''); });
}
function dsOpen(){ return !!(DS && $('#studio')?.classList.contains('open')); }
async function dsClose(){
  if (DS && DS.dirty && (DS.d.els.length || DS.d.mediaId)) {
    const r = await new Promise(res => { const m = modal('Save this design?', `<p>“${esc(DS.d.name)}” has changes that aren't in Media yet.</p>`, () => res('save'), 'Save to Media');
      const b = document.createElement('button'); b.textContent = "Don't save"; b.onclick = () => { m.classList.remove('open'); res('drop'); }; m.querySelector('.foot').prepend(b);
      const obs = new MutationObserver(() => { if (!m.classList.contains('open')) { obs.disconnect(); res('cancel'); } }); obs.observe(m, {attributes: true, attributeFilter: ['class']}); });
    if (r === 'cancel') return; if (r === 'save') await dsSaveNow(true);
  }
  $('#studio')?.classList.remove('open'); DS = null; DS_BMP.clear(); if (ui.tab === 'media') renderMedia();
}
async function dsSaveNow(quiet){
  if (!DS.d.name.trim()) DS.d.name = 'Design';
  const m = await dsSaveToMedia(DS.d); DS.dirty = false; if (ui.tab === 'media') renderMediaGrid();
  if (!quiet) toast(`Saved “${DS.d.name}” to Media. Drag it onto the schedule, or use it as a theme background.`); return m;
}
async function dsExport(){
  const blob = await dsBlob(DS.d), bytes = new Uint8Array(await blob.arrayBuffer()), name = (DS.d.name || 'design').replace(/[\\/:*?"<>|]/g, '_') + '.png';
  if (host && host.saveFile) { const w = await host.saveFile(name, bytes, 'png'); if (w) toast('Saved ' + w); }
  else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
}
/* undo inside the Studio */
function dsChange(fn, merge){ const before = JSON.stringify(DS.d);
  fn(); const after = JSON.stringify(DS.d); if (after === before) return;
  if (!(merge && DS.lastMerge === merge && Date.now() - DS.lastT < 1200)) { DS.undo.push(before); if (DS.undo.length > 80) DS.undo.shift(); }
  DS.lastMerge = merge; DS.lastT = Date.now(); DS.redo = []; DS.dirty = true; dsDrawSoon(); }
function dsUndo(dir){ const from = dir < 0 ? DS.undo : DS.redo, to = dir < 0 ? DS.redo : DS.undo; if (!from.length) return;
  to.push(JSON.stringify(DS.d)); DS.d = JSON.parse(from.pop()); DS.lastMerge = null; if (DS.sel && !dsEl(DS.sel)) DS.sel = null;
  $('#dsName').value = DS.d.name; DS.dirty = true; dsLayout(); dsPane(); dsProps(); }
const dsEl = id => DS.d.els.find(e => e.id === id);
function dsLayout(){
  const st = $('#dsStage'), cv = $('#dsCv'); if (!st) return;
  $('#dsSize').value = `${DS.d.w}x${DS.d.h}`;
  const k = Math.min((st.clientWidth - 40) / DS.d.w, (st.clientHeight - 60) / DS.d.h);
  DS.k = k; cv.width = DS.d.w; cv.height = DS.d.h; cv.style.width = $('#dsWrap').style.width = DS.d.w * k + 'px'; cv.style.height = $('#dsWrap').style.height = DS.d.h * k + 'px';
  $('#dsInfo').textContent = `${DS.d.w} × ${DS.d.h} · ${Math.round(k * 100)}%`;
  dsDrawSoon();
}
function dsDrawSoon(){ if (DS.raf) return; DS.raf = requestAnimationFrame(async () => { DS.raf = 0; const cv = $('#dsCv'); if (!cv || !DS) return;
  await dsDraw(cv.getContext('2d'), DS.d, {edit: true}); dsOverlay(); }); }
function dsOverlay(){
  const ov = $('#dsOv'), k = DS.k, e = DS.sel && dsEl(DS.sel); if (!ov) return;
  ov.innerHTML = (DS.guides || []).map(g => g.v ? `<div class="dsGuide v" style="left:${g.v * k}px"></div>` : `<div class="dsGuide h" style="top:${g.h * k}px"></div>`).join('')
    + (e ? `<div class="dsSel" style="left:${e.x * k}px;top:${e.y * k}px;width:${e.w * k}px;height:${e.h * k}px;transform:rotate(${+e.rot || 0}deg)">${e.locked ? '' : ['nw', 'ne', 'sw', 'se'].map(h => `<i data-h="${h}" class="${h}"></i>`).join('')}</div>` : '');
}
function dsHit(px, py){
  for (let i = DS.d.els.length - 1; i >= 0; i--) { const e = DS.d.els[i]; if (e.hidden) continue;
    const a = -(+e.rot || 0) * Math.PI / 180, cx = e.x + e.w / 2, cy = e.y + e.h / 2, dx = px - cx, dy = py - cy;
    const lx = dx * Math.cos(a) - dy * Math.sin(a) + cx, ly = dx * Math.sin(a) + dy * Math.cos(a) + cy, pad = 6 / DS.k;
    if (lx >= e.x - pad && lx <= e.x + e.w + pad && ly >= e.y - pad && ly <= e.y + e.h + pad) return e; }
  return null; }
function dsWireStage(){
  const ov = $('#dsOv');
  ov.onpointerdown = ev => {
    const r = ov.getBoundingClientRect(), k = DS.k * (ov.offsetWidth ? r.width / ov.offsetWidth : 1), px = (ev.clientX - r.left) / k, py = (ev.clientY - r.top) / k, h = ev.target.dataset.h;
    const e = h ? dsEl(DS.sel) : dsHit(px, py);
    if (!e) { DS.sel = null; dsOverlay(); dsProps(); return; }
    if (DS.sel !== e.id) { DS.sel = e.id; dsProps(); if (DS.tool === 'layers') dsPane(); }
    dsOverlay(); if (e.locked) return;
    const start = {x: e.x, y: e.y, w: e.w, h: e.h, size: e.size}, keep = e.t === 'qr' || e.t === 'image' || ev.shiftKey;
    ov.setPointerCapture(ev.pointerId); let moved = false;
    ov.onpointermove = mv => { const nx = (mv.clientX - r.left) / k, ny = (mv.clientY - r.top) / k, dx = nx - px, dy = ny - py;
      if (!moved && Math.hypot(dx * k, dy * k) < 3) return; moved = true;
      dsChange(() => { DS.guides = [];
        if (!h) { e.x = start.x + dx; e.y = start.y + dy;
          const snap = 10 / k, cx = e.x + e.w / 2, cy = e.y + e.h / 2;
          if (Math.abs(cx - DS.d.w / 2) < snap) { e.x = DS.d.w / 2 - e.w / 2; DS.guides.push({v: DS.d.w / 2}); }
          if (Math.abs(cy - DS.d.h / 2) < snap) { e.y = DS.d.h / 2 - e.h / 2; DS.guides.push({h: DS.d.h / 2}); }
          if (Math.abs(e.x) < snap) { e.x = 0; DS.guides.push({v: 0.5}); } if (Math.abs(e.x + e.w - DS.d.w) < snap) { e.x = DS.d.w - e.w; DS.guides.push({v: DS.d.w - .5}); }
          if (Math.abs(e.y) < snap) { e.y = 0; DS.guides.push({h: 0.5}); } if (Math.abs(e.y + e.h - DS.d.h) < snap) { e.y = DS.d.h - e.h; DS.guides.push({h: DS.d.h - .5}); }
        } else {
          let w = start.w + (h.includes('e') ? dx : -dx), hh = start.h + (h.includes('s') ? dy : -dy);
          if (keep) { const s = Math.max(w / start.w, hh / start.h); w = start.w * s; hh = start.h * s; }
          w = Math.max(10, w); hh = Math.max(4, hh);
          e.w = w; e.h = hh; e.x = h.includes('w') ? start.x + start.w - w : start.x; e.y = h.includes('n') ? start.y + start.h - hh : start.y;
        } }, 'drag' + e.id + (h || ''));
      dsPropsNumbers(); };
    ov.onpointerup = () => { ov.onpointermove = null; DS.guides = []; DS.lastMerge = null; dsOverlay(); };
  };
  ov.ondblclick = () => { const t = $('#dpText'); if (t) { t.focus(); t.select(); } };
}
function dsKey(e){
  if (!dsOpen() || $('#modal')?.classList.contains('open')) return;
  const tg = e.target, inField = tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.tagName === 'SELECT');
  if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key) && !inField) { e.preventDefault(); e.stopPropagation(); return dsUndo(e.key.toLowerCase() === 'y' || e.shiftKey ? 1 : -1); }
  if ((e.ctrlKey || e.metaKey) && /^s$/i.test(e.key)) { e.preventDefault(); e.stopPropagation(); return dsSaveNow(); }
  if (inField) { if (e.key === 'Escape') tg.blur(); e.stopPropagation(); return; }
  e.stopPropagation();
  const el = DS.sel && dsEl(DS.sel);
  if (e.key === 'Escape') { if (DS.sel) { DS.sel = null; dsOverlay(); dsProps(); } else dsClose(); return; }
  if (!el) return;
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); dsAct('del'); }
  else if ((e.ctrlKey || e.metaKey) && /^d$/i.test(e.key)) { e.preventDefault(); dsAct('dup'); }
  else if (/^Arrow/.test(e.key) && !el.locked) { e.preventDefault(); const n = e.shiftKey ? 10 : 1;
    dsChange(() => { if (e.key === 'ArrowLeft') el.x -= n; if (e.key === 'ArrowRight') el.x += n; if (e.key === 'ArrowUp') el.y -= n; if (e.key === 'ArrowDown') el.y += n; }, 'nudge'); dsPropsNumbers(); }
}
function dsAdd(e){ dsChange(() => DS.d.els.push(e)); DS.sel = e.id; dsProps(); if (DS.tool === 'layers') dsPane(); }
function dsAct(a){
  const e = dsEl(DS.sel); if (!e) return; const L = DS.d.els, i = L.indexOf(e);
  dsChange(() => {
    if (a === 'del') { L.splice(i, 1); DS.sel = null; }
    else if (a === 'dup') { const c = {...structuredClone(e), id: dsId(), x: e.x + 30, y: e.y + 30}; delete c.role; L.splice(i + 1, 0, c); DS.sel = c.id; }
    else if (a === 'up' && i < L.length - 1) [L[i], L[i + 1]] = [L[i + 1], L[i]];
    else if (a === 'down' && i > 0) [L[i], L[i - 1]] = [L[i - 1], L[i]];
    else if (a === 'top') { L.splice(i, 1); L.push(e); } else if (a === 'bottom') { L.splice(i, 1); L.unshift(e); }
    else if (a === 'cx') e.x = (DS.d.w - e.w) / 2; else if (a === 'cy') e.y = (DS.d.h - e.h) / 2;
    else if (a === 'lock') e.locked = !e.locked; else if (a === 'hide') e.hidden = !e.hidden;
  });
  dsOverlay(); dsProps(); if (DS.tool === 'layers') dsPane();
}
const dsName = e => e.t === 'text' ? '“' + (String(e.text || '').split('\n')[0].slice(0, 24) || 'Text') + '”' : {rect: 'Rectangle', ellipse: 'Circle', tri: 'Triangle', star: 'Star', cross: 'Cross', heart: 'Heart', line: 'Line', image: 'Picture', qr: 'QR code'}[e.t] || e.t;
const dsSwatches = id => `<div class="dsSw">${brand().colors.map(c => `<i data-sw="${id}" data-c="${c}" style="background:${c}" title="${c}"></i>`).join('')}</div>`;
function dsWireSwatches(root, onPick){ root.querySelectorAll('[data-sw]').forEach(s => s.onclick = () => onPick(s.dataset.sw, s.dataset.c)); }
function dsPane(){
  const P = $('#dsPane'); if (!P) return; const B = brand();
  $('#studio').querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === DS.tool));
  const cx = DS.d.w / 2, cy = DS.d.h / 2;
  if (DS.tool === 'templates') {
    P.innerHTML = `<div class="dsH">Start from</div><div class="dsGrid">${STARTERS.map(s => `<button data-st="${s.k}"><canvas data-prev="${s.k}" width="192" height="108"></canvas><span>${esc(s.name)}</span></button>`).join('')}</div>
      <p class="muted">Templates use your <b>★ Brand kit</b> colours, fonts and church name.</p>
      ${db.designs.length ? `<div class="dsH">Your designs</div><div class="dsGrid">${db.designs.slice().sort((a, b) => (b.saved || 0) - (a.saved || 0)).map(d => `<button data-open="${d.id}" title="${esc(d.name)}"><img data-thumb="${d.mediaId || ''}"><span>${esc(d.name)}</span><b data-deld="${d.id}" title="Remove this design (its picture stays in Media)">✕</b></button>`).join('')}</div>` : ''}`;
    P.querySelectorAll('[data-prev]').forEach(async c => { const s = STARTERS.find(x => x.k === c.dataset.prev), g = s.make(B);
      const x = c.getContext('2d'); x.scale(.1, .1); await dsDraw(x, {w: DS_W, h: DS_H, ...g}); });
    P.querySelectorAll('[data-thumb]').forEach(async im => { const u = await mediaPic(im.dataset.thumb); if (u) im.src = u; });
    P.querySelectorAll('[data-st]').forEach(b => b.onclick = () => { if (DS.d.els.length && DS.dirty && !confirm('Start again from this template? (↶ Undo brings your design back)')) return;
      const n = dsNew(b.dataset.st); dsChange(() => { DS.d.bg = n.bg; DS.d.els = n.els; if (!DS.d.mediaId) { DS.d.name = n.name; $('#dsName').value = n.name; } const [w, h] = [DS.d.w, DS.d.h]; if (w !== DS_W || h !== DS_H) { DS.d.w = DS_W; DS.d.h = DS_H; } });
      DS.sel = null; dsLayout(); dsProps(); });
    P.querySelectorAll('[data-open]').forEach(b => b.onclick = async e => { if (e.target.dataset.deld) return;
      if (DS.dirty && (DS.d.els.length) && !confirm('Open another design? Changes to this one that aren’t saved will be lost.')) return; openStudio(b.dataset.open); });
    P.querySelectorAll('[data-deld]').forEach(x => x.onclick = e => { e.stopPropagation(); const d = db.designs.find(y => y.id === x.dataset.deld);
      if (!d || !confirm(`Remove the design “${d.name}”? Its picture stays in Media; you just can't edit it in the Studio any more.`)) return;
      db.designs = db.designs.filter(y => y !== d); const m = mediaItem(d.mediaId); if (m) delete m.designId; save(); dsPane(); });
  } else if (DS.tool === 'text') {
    P.innerHTML = `<div class="dsH">Add text</div>
      <button class="dsAddBtn" data-tx="h" style="font:bold 22px ${esc(fontCss(B.head))}">Add a heading</button>
      <button class="dsAddBtn" data-tx="s" style="font:16px ${esc(fontCss(B.body))}">Add a subheading</button>
      <button class="dsAddBtn" data-tx="b" style="font:13px ${esc(fontCss(B.body))}">Add a line of text</button>
      <p class="muted">Double-click text on the picture to change the words. Text gets smaller by itself to fit its box: drag the box bigger for larger text.</p>`;
    P.querySelectorAll('[data-tx]').forEach(b => b.onclick = () => { const k = b.dataset.tx, size = k === 'h' ? 140 : k === 's' ? 64 : 40, w = Math.min(DS.d.w - 200, k === 'h' ? 1400 : 1100), h = size * 1.5;
      dsAdd(T(k === 'h' ? 'Heading' : k === 's' ? 'Subheading' : 'A line of text', cx - w / 2, cy - h / 2, w, h, {font: k === 'h' ? B.head : B.body, size, bold: k === 'h', color: B.colors[1] === DS.d.bg.color ? B.colors[0] : B.colors[1]}));
      setTimeout(() => { $('#dpText')?.focus(); $('#dpText')?.select(); }); });
  } else if (DS.tool === 'shapes') {
    const SH = [['rect', '▬', 'Rectangle'], ['round', '▢', 'Rounded'], ['ellipse', '●', 'Circle'], ['tri', '▲', 'Triangle'], ['star', '★', 'Star'], ['cross', '✝', 'Cross'], ['heart', '♥', 'Heart'], ['line', '—', 'Line']];
    P.innerHTML = `<div class="dsH">Add a shape</div><div class="dsShapes">${SH.map(([k, i, n]) => `<button data-sh="${k}" title="${n}"><span>${i}</span>${n}</button>`).join('')}</div>`;
    P.querySelectorAll('[data-sh]').forEach(b => b.onclick = () => { const k = b.dataset.sh, s = k === 'line' ? [800, 8] : k === 'cross' ? [140, 220] : k === 'rect' || k === 'round' ? [600, 340] : [360, 360];
      dsAdd(S(k === 'round' ? 'rect' : k === 'line' ? 'rect' : k, cx - s[0] / 2, cy - s[1] / 2, s[0], s[1], {fill: B.colors[2], radius: k === 'round' ? 40 : 0})); });
  } else if (DS.tool === 'image') {
    const pics = db.media.filter(m => m.type === 'image' && !m.designId);
    P.innerHTML = `<div class="dsH">Add a picture from Media</div>${pics.length ? `<div class="dsPics">${pics.map(m => `<img data-pic="${m.id}" title="${esc(m.name)}">`).join('')}</div>` : '<p class="muted">No pictures in Media yet. Add some on the Media tab first.</p>'}
      ${B.logoMediaId && mediaItem(B.logoMediaId) ? '<button class="sm" id="dsLogo" style="margin-top:8px;width:100%">★ Add the church logo</button>' : ''}
      <p class="muted">Click a picture to add it. To use one behind everything, choose <b>◐ Background</b>.</p>`;
    P.querySelectorAll('[data-pic]').forEach(async im => { const u = await mediaPic(im.dataset.pic); if (u) im.src = u;
      im.onclick = async () => { const b = await dsBitmap(im.dataset.pic), r = b ? b.width / b.height : 1.5, w = Math.min(800, DS.d.w * .5), h = w / r;
        dsAdd({id: dsId(), t: 'image', mediaId: im.dataset.pic, x: cx - w / 2, y: cy - h / 2, w, h, rot: 0, op: 1, fit: 'cover', mask: 'none'}); }; });
    if ($('#dsLogo')) $('#dsLogo').onclick = async () => { const b = await dsBitmap(B.logoMediaId), r = b ? b.width / b.height : 1, h = 220, w = h * r;
      dsAdd({id: dsId(), t: 'image', mediaId: B.logoMediaId, x: cx - w / 2, y: 80, w, h, rot: 0, op: 1, fit: 'contain', mask: 'none'}); };
  } else if (DS.tool === 'qr') {
    P.innerHTML = `<div class="dsH">QR code</div><p class="muted">People point their phone camera at it to open a web page: giving, a connect card, the website, an event sign-up.</p>
      <input id="dsQrIn" style="width:100%" placeholder="https://…" value="${esc(B.web || '')}"><button class="acc" id="dsQrAdd" style="width:100%;margin-top:8px">＋ Add the QR code</button>
      <p class="muted">Keep it large and dark on light: from the back of the room it needs to be about a quarter of the screen's height.</p>`;
    $('#dsQrAdd').onclick = () => { const v = $('#dsQrIn').value.trim(); if (!v) return toast('Type the web address first'); if (!QR.encode(v)) return toast('That address is too long for a QR code');
      const s = Math.round(DS.d.h * .4); dsAdd({id: dsId(), t: 'qr', data: v, x: cx - s / 2, y: cy - s / 2, w: s, h: s, rot: 0, op: 1, dark: '#000000', light: '#ffffff'}); };
  } else if (DS.tool === 'bg') {
    const bg = DS.d.bg, pics = db.media.filter(m => m.type === 'image' && !m.designId);
    P.innerHTML = `<div class="dsH">Background</div>
      <select id="dbKind" style="width:100%"><option value="color">Colour</option><option value="gradient">Gradient</option><option value="image">Picture</option></select>
      <div id="dbOpts" style="margin-top:8px"></div>`;
    $('#dbKind').value = bg.kind || 'color';
    const opts = () => { const b = DS.d.bg, O = $('#dbOpts');
      if (b.kind === 'gradient') O.innerHTML = `<label>From</label><input type="color" id="dbC1" value="${b.c1 || '#000000'}">${dsSwatches('c1')}<label>To</label><input type="color" id="dbC2" value="${b.c2 || '#333333'}">${dsSwatches('c2')}
          <label>Direction <span class="muted" id="dbAv">${b.angle || 135}°</span></label><input type="range" id="dbAng" min="0" max="360" step="15" value="${b.angle || 135}" style="width:100%">`;
      else if (b.kind === 'image') O.innerHTML = pics.length ? `<div class="dsPics">${pics.map(m => `<img data-bgp="${m.id}" class="${b.mediaId === m.id ? 'on' : ''}" title="${esc(m.name)}">`).join('')}</div>
          <label>Darken <span class="muted">${Math.round((+b.dim || 0) * 100)}%</span></label><input type="range" id="dbDim" min="0" max=".8" step=".05" value="${+b.dim || 0}" style="width:100%">
          <label>Soften (blur)</label><input type="range" id="dbBlur" min="0" max="30" step="1" value="${+b.blur || 0}" style="width:100%">` : '<p class="muted">No pictures in Media yet.</p>';
      else O.innerHTML = `<input type="color" id="dbC" value="${b.color || '#000000'}">${dsSwatches('c')}`;
      const set = (k, v, m) => dsChange(() => DS.d.bg[k] = v, m);
      if ($('#dbC')) $('#dbC').oninput = e => set('color', e.target.value, 'bgc');
      if ($('#dbC1')) { $('#dbC1').oninput = e => set('c1', e.target.value, 'bg1'); $('#dbC2').oninput = e => set('c2', e.target.value, 'bg2');
        $('#dbAng').oninput = e => { set('angle', +e.target.value, 'bga'); $('#dbAv').textContent = e.target.value + '°'; }; }
      dsWireSwatches(O, (k, c) => { set(k === 'c' ? 'color' : k, c); opts(); });
      O.querySelectorAll('[data-bgp]').forEach(async im => { const u = await mediaPic(im.dataset.bgp); if (u) im.src = u; im.onclick = () => { set('mediaId', im.dataset.bgp); opts(); }; });
      if ($('#dbDim')) { $('#dbDim').oninput = e => { set('dim', +e.target.value, 'bgd'); e.target.previousElementSibling.lastElementChild.textContent = Math.round(e.target.value * 100) + '%'; };
        $('#dbBlur').oninput = e => set('blur', +e.target.value, 'bgb'); } };
    $('#dbKind').onchange = e => { dsChange(() => { const b = DS.d.bg; b.kind = e.target.value; if (b.kind === 'gradient') { b.c1 ||= B.colors[3]; b.c2 ||= B.colors[0]; } if (b.kind === 'color') b.color ||= B.colors[0];
      if (b.kind === 'image' && !b.mediaId) { b.mediaId = pics[0]?.id || ''; b.dim ??= .35; } }); opts(); };
    opts();
  } else if (DS.tool === 'brand') {
    P.innerHTML = `<div class="dsH">Brand kit</div><p class="muted">Your church's colours, fonts, logo and web address. Templates and new text use them, and every colour box offers them.</p>
      <label>Church name</label><input id="bkName" style="width:100%" value="${esc(db.settings.churchName || '')}">
      <label>Colours</label><div class="dsBk">${B.colors.map((c, i) => `<input type="color" data-bkc="${i}" value="${c}">`).join('')}</div>
      <label>Heading font</label><input id="bkHead" list="dsFonts" style="width:100%" value="${esc(B.head)}">
      <label>Body font</label><input id="bkBody" list="dsFonts" style="width:100%" value="${esc(B.body)}">
      <label>Web address <span class="muted">(for QR codes)</span></label><input id="bkWeb" style="width:100%" placeholder="https://" value="${esc(B.web)}">
      <label>Logo</label><select id="bkLogo" style="width:100%"><option value="">None</option>${db.media.filter(m => m.type === 'image').map(m => `<option value="${m.id}" ${B.logoMediaId === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select>
      <button class="sm" id="bkApply" style="width:100%;margin-top:10px" title="Change this design's fonts and text colours to the brand kit">Apply the brand fonts to this design</button>`;
    const upd = () => { const b = db.settings.brand = {...brand()}; b.colors = [...P.querySelectorAll('[data-bkc]')].map(x => x.value); b.head = $('#bkHead').value.trim() || 'Georgia';
      b.body = $('#bkBody').value.trim() || 'Segoe UI'; b.web = $('#bkWeb').value.trim(); b.logoMediaId = $('#bkLogo').value; const n = $('#bkName').value.trim(); if (n) db.settings.churchName = n; save(); };
    P.querySelectorAll('input,select').forEach(x => x.onchange = () => { upd(); dsProps(); });
    $('#bkApply').onclick = () => { upd(); const b = brand(); dsChange(() => DS.d.els.forEach(e => { if (e.t === 'text') e.font = e.role === 'title' || +e.size >= 110 ? b.head : b.body; })); dsProps(); };
  } else if (DS.tool === 'layers') {
    P.innerHTML = `<div class="dsH">Layers <span class="muted">(top is in front)</span></div><div class="dsLayers">${DS.d.els.slice().reverse().map(e => `<div data-ly="${e.id}" class="${DS.sel === e.id ? 'on' : ''}">
      <span class="grow">${esc(dsName(e))}</span><b data-lyh="${e.id}" title="Show or hide">${e.hidden ? '◌' : '●'}</b><b data-lyl="${e.id}" title="Lock so it can't be moved">${e.locked ? '🔒' : '🔓'}</b></div>`).join('') || '<p class="muted">Nothing here yet.</p>'}</div>`;
    P.querySelectorAll('[data-ly]').forEach(d => d.onclick = ev => { DS.sel = d.dataset.ly; if (ev.target.dataset.lyh) dsAct('hide'); else if (ev.target.dataset.lyl) dsAct('lock'); else { dsOverlay(); dsProps(); dsPane(); } });
  }
}
function dsPropsNumbers(){ const e = DS.sel && dsEl(DS.sel); if (!e) return; for (const k of ['x', 'y', 'w', 'h']) { const i = $('#dp_' + k); if (i && document.activeElement !== i) i.value = Math.round(e[k]); } }
function dsProps(){
  const P = $('#dsProps'); if (!P) return; const e = DS.sel && dsEl(DS.sel);
  if (!e) { P.innerHTML = `<div class="dsH">Design</div><p class="muted">Click something on the picture to change it. Drag to move it; drag a corner to resize (hold Shift to keep its shape).</p>
      <p class="muted">Arrow keys nudge · Delete removes · Ctrl+D duplicates · Ctrl+Z undoes · Ctrl+S saves</p>
      ${DS.d.mediaId && mediaItem(DS.d.mediaId) ? `<p class="muted">Saved in Media as “${esc(mediaItem(DS.d.mediaId).name)}”. Saving again updates it everywhere it's used.</p>` : ''}`; return; }
  const col = (k, label) => `<label>${label}</label><div class="row"><input type="color" data-p="${k}" value="${/^#[0-9a-f]{6}$/i.test(e[k] || '') ? e[k] : '#ffffff'}">${k === 'fill2' || k === 'stroke' ? `<button class="sm" data-clr="${k}" title="None">✕</button>` : ''}</div>${dsSwatches(k)}`;
  const num = (k, label, min, max, step = 1) => `<label>${label}</label><input type="number" data-p="${k}" min="${min}" max="${max}" step="${step}" value="${+e[k] || 0}" style="width:100%">`;
  let h = `<div class="dsH">${esc(dsName(e))}</div>`;
  if (e.t === 'text') h += `<textarea id="dpText" data-p="text" rows="3" style="width:100%">${esc(e.text)}</textarea>
      <label>Font</label><input data-p="font" list="dsFonts" style="width:100%" value="${esc(e.font)}">
      <div class="dsRow2">${num('size', 'Largest size', 8, 600)}${num('spacing', 'Letter spacing', -10, 60)}</div>
      <div class="dsToggles"><button data-tg="bold" class="${e.bold ? 'on' : ''}" style="font-weight:bold">B</button><button data-tg="italic" class="${e.italic ? 'on' : ''}" style="font-style:italic">I</button>
        <button data-tg="upper" class="${e.upper ? 'on' : ''}" title="CAPITALS">AA</button><button data-tg="shadow" class="${e.shadow ? 'on' : ''}" title="Shadow">☁</button>
        ${['left', 'center', 'right'].map(a => `<button data-al="${a}" class="${(e.align || 'center') === a ? 'on' : ''}" title="Align ${a}">${a === 'left' ? '⇤' : a === 'right' ? '⇥' : '↔'}</button>`).join('')}</div>
      ${col('color', 'Colour')}${num('lh', 'Line spacing', .7, 3, .05)}
      <label>Used in matching sets as</label><select data-p="role" style="width:100%"><option value="">Stays the same</option><option value="title">The title (Welcome, Offering…)</option><option value="sub">The line under the title</option><option value="church">The church name</option></select>`;
  else if (e.t === 'image') h += `<label>Shape</label><select data-p="mask" style="width:100%"><option value="none">As it is</option><option value="round">Rounded corners</option><option value="circle">Circle</option></select>
      <label>Fit</label><select data-p="fit" style="width:100%"><option value="cover">Fill the box</option><option value="contain">Whole picture</option></select>`;
  else if (e.t === 'qr') h += `<label>Web address</label><input data-p="data" style="width:100%" value="${esc(e.data)}">${col('dark', 'Dark squares')}${col('light', 'Light squares')}
      <p class="muted">${e.data && QR.encode(e.data) ? 'Check it with your phone camera before Sunday.' : 'Type a web address that fits in a QR code.'}</p>`;
  else h += `${col('fill', 'Fill')}${col('fill2', 'Gradient to')}${e.t === 'rect' ? num('radius', 'Corner rounding', 0, 500) : ''}${col('stroke', 'Outline')}${num('sw', 'Outline width', 0, 80)}`;
  h += `<label>Transparency <span class="muted">${Math.round((1 - (e.op ?? 1)) * 100)}%</span></label><input type="range" data-p="op" min=".05" max="1" step=".05" value="${e.op ?? 1}" style="width:100%;direction:rtl">
    ${num('rot', 'Rotate (degrees)', -180, 180)}
    <div class="dsRow2"><div><label>Left</label><input type="number" id="dp_x" data-p="x" value="${Math.round(e.x)}"></div><div><label>Top</label><input type="number" id="dp_y" data-p="y" value="${Math.round(e.y)}"></div>
      <div><label>Width</label><input type="number" id="dp_w" data-p="w" value="${Math.round(e.w)}"></div><div><label>Height</label><input type="number" id="dp_h" data-p="h" value="${Math.round(e.h)}"></div></div>
    <div class="dsActs"><button data-a="cx" title="Centre left to right">↔ Centre</button><button data-a="cy" title="Centre top to bottom">↕ Centre</button>
      <button data-a="top" title="Bring to the front">⤒ Front</button><button data-a="bottom" title="Send to the back">⤓ Back</button>
      <button data-a="dup" title="Ctrl+D">⧉ Duplicate</button><button data-a="lock">${e.locked ? '🔓 Unlock' : '🔒 Lock'}</button><button data-a="del" class="dsDel">🗑 Delete</button></div>`;
  P.innerHTML = h;
  P.querySelectorAll('select[data-p]').forEach(s => s.value = e[s.dataset.p] || s.options[0].value);
  const NUM = new Set(['size', 'spacing', 'lh', 'op', 'rot', 'x', 'y', 'w', 'h', 'radius', 'sw']);
  P.querySelectorAll('[data-p]').forEach(i => i[i.tagName === 'SELECT' ? 'onchange' : 'oninput'] = () => {
    const k = i.dataset.p, v = NUM.has(k) ? +i.value : i.value; if (NUM.has(k) && !isFinite(v)) return;
    dsChange(() => { if (k === 'role' && v) DS.d.els.forEach(x => { if (x !== e && x.role === v) delete x.role; });
      if (k === 'role' && !v) delete e.role; else e[k] = v; if (k === 'w' && e.t === 'qr') e.h = v; if (k === 'h' && e.t === 'qr') e.w = v; }, 'p' + k + e.id);
    if (k === 'op') i.previousElementSibling.lastElementChild.textContent = Math.round((1 - v) * 100) + '%';
    if (k === 'data' && e.t === 'qr') P.querySelector('.muted').textContent = e.data && QR.encode(e.data) ? 'Check it with your phone camera before Sunday.' : 'Type a web address that fits in a QR code.';
    if (k === 'text' && DS.tool === 'layers') dsPane(); });
  P.querySelectorAll('[data-tg]').forEach(b => b.onclick = () => { dsChange(() => e[b.dataset.tg] = !e[b.dataset.tg]); b.classList.toggle('on', !!e[b.dataset.tg]); });
  P.querySelectorAll('[data-al]').forEach(b => b.onclick = () => { dsChange(() => e.align = b.dataset.al); P.querySelectorAll('[data-al]').forEach(x => x.classList.toggle('on', x === b)); });
  P.querySelectorAll('[data-clr]').forEach(b => b.onclick = () => dsChange(() => e[b.dataset.clr] = ''));
  dsWireSwatches(P, (k, c) => { dsChange(() => e[k] = c); const i = P.querySelector(`input[type=color][data-p="${k}"]`); if (i) i.value = c; });
  P.querySelectorAll('[data-a]').forEach(b => b.onclick = () => dsAct(b.dataset.a));
}

