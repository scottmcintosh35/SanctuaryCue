"use strict";
/* --- The layout editor (control window): start from a ready-made layout, then drag and resize the boxes and choose
   what each one shows, its framing, corners, border, shadow and crop. Changes reach the screens as you make them
   when the layout is on one. Saved layouts are db.layouts:
     {id, name, back, backFrame, boxes: [{src, frame, x, y, w, h, r, bw, bc, shadow, crop: {l, r, t, b}}]}
   where back and src are a camera id, 'slide', a colour '#rrggbb' or '' (black). --- */
const LAY_STARTS = [
  ['pip', 'Picture in picture', 'A second camera in the corner over the first, words over both'],
  ['side', 'Side by side', 'Two cameras next to each other'],
  ['camslide', 'Camera over the slides', 'The slide fills the screen, with a camera in the corner'],
  ['slidecam', 'Slide beside the camera', 'A big camera picture and the slide next to it'],
  ['wideclose', 'Wide and close-up', 'One camera twice: the whole room and a close-up'],
  ['blank', 'Empty', 'Start from nothing'],
];
function layStart(kind){
  const a = db.cameras[0]?.id || '', b = db.cameras[1]?.id || a, card = {r: 18, bw: 4, bc: '#ffffff', shadow: true};
  const name = LAY_STARTS.find(x => x[0] === kind)[1];
  const L = {id: 'lay' + uid(), name, back: '', boxes: []};
  if (kind === 'pip') Object.assign(L, {back: a, boxes: [{src: b, x: .66, y: .63, w: .3, h: .3, ...card}]});
  if (kind === 'side') Object.assign(L, {back: '#0d0f14', boxes: [{src: a, x: .02, y: .265, w: .47, h: .47, r: 12}, {src: b, x: .51, y: .265, w: .47, h: .47, r: 12}]});
  if (kind === 'camslide') Object.assign(L, {back: 'slide', boxes: [{src: a, x: .7, y: .05, w: .26, h: .26, ...card}]});
  if (kind === 'slidecam') Object.assign(L, {back: '#0d0f14', boxes: [{src: a, x: .02, y: .18, w: .64, h: .64, r: 12}, {src: 'slide', x: .68, y: .32, w: .3, h: .3, r: 12, bw: 2, bc: '#ffffff'}]});
  if (kind === 'wideclose') Object.assign(L, {back: a, boxes: [{src: a, frame: {z: 2.5, x: 0, y: -.2}, x: .64, y: .05, w: .32, h: .32, ...card}]});
  return L;
}
function layoutLive(id){ return CAM_SCREENS.some(([k]) => live.cams?.[k]?.camId === id || live.cams?.[k]?.mix?.camId === id) || live.prod?.preview === id; }
let layPushT = 0;
function layPush(id){   // send changes to the screens (at most 20 times a second while dragging)
  if (!layoutLive(id) || layPushT) return;
  layPushT = setTimeout(() => { layPushT = 0; broadcast(); }, 50);
}
function openLayouts(selId){
  if (volNo('setup')) return;
  const E = {sel: selId || db.layouts[0]?.id || null, box: 0};
  const m = modal('▦ Layouts', `<div class="camwin"><div class="camleft"><div class="side-h" style="margin-top:0">Your layouts</div><div id="lyList"></div>
      <div class="side-h">New layout</div><div id="lyNew"></div></div><div class="camright" id="lyDetail"></div></div>`);
  m.querySelector('.card').classList.add('wide');
  const srcOpts = (v, withBlack) => [...(withBlack ? [['', 'Black'], ['#0d0f14', 'Dark grey'], ['#ffffff', 'White']] : []), ['slide', '📄 The slide (words and background)'],
    ...db.cameras.map(c => [c.id, '📷 ' + c.name]), ...db.media.filter(x => x.type === 'image' || x.type === 'video').map(x => ['media:' + x.id, (x.type === 'video' ? '🎞 ' : '🖼 ') + x.name])].map(([k, n]) => `<option value="${esc(k)}" ${k === (v || '') ? 'selected' : ''}>${esc(n)}</option>`).join('')
    + (v && v.startsWith('#') && !['#0d0f14', '#ffffff'].includes(v) ? `<option value="${esc(v)}" selected>Colour ${esc(v)}</option>` : '');
  const drawNew = () => { $('#lyNew', m).innerHTML = LAY_STARTS.map(([k, n, d]) => `<button class="sm laynew" data-lnew="${k}" title="${esc(d)}">＋ ${esc(n)}</button>`).join('')
      + (db.cameras.length ? '' : '<p class="muted" style="font-size:12px">Add cameras first (⚙ Cameras…) so the boxes have something to show.</p>');
    m.querySelectorAll('[data-lnew]').forEach(b => b.onclick = () => { const L = layStart(b.dataset.lnew); db.layouts.push(L); save(); E.sel = L.id; E.box = 0; drawList(); drawDetail(); broadcast(); }); };
  const drawList = () => { const el = $('#lyList', m);
    el.innerHTML = db.layouts.length ? db.layouts.map(l => `<div class="camcard ${l.id === E.sel ? 'sel' : ''}" data-lsel="${l.id}"><div class="camth"></div><div class="camnm">${esc(l.name)}
      <span class="muted">${layoutLive(l.id) ? 'on a screen' : ''}</span></div></div>`).join('') : '<p class="muted">None yet: start one below.</p>';
    el.querySelectorAll('[data-lsel]').forEach(c => { const l = layById(c.dataset.lsel);
      c.querySelector('.camth').appendChild(layoutPicture(srcOut(l.id).layout, {label: false, mediaURL: opMediaURL}));
      c.onclick = () => { if (E.sel !== l.id) { E.sel = l.id; E.box = 0; drawList(); drawDetail(); } }; }); };
  const drawDetail = () => { const D = $('#lyDetail', m), L = layById(E.sel);
    if (!L) { D.innerHTML = '<p class="muted" style="margin-top:40px;text-align:center">Start a layout on the left: picture in picture, side by side, camera over the slides…</p>'; return; }
    E.box = Math.min(E.box, L.boxes.length - 1);
    const b = L.boxes[E.box];
    D.innerHTML = `<div class="grid3"><div><label>Name</label><input id="lyName" value="${esc(L.name)}"></div>
        <div><label>Behind the boxes</label><select id="lyBack">${srcOpts(L.back, true)}</select></div>
        <div class="row" style="gap:6px;align-items:end"><button class="sm" id="lyPrev" title="Put this layout on Preview in the Production window">🎬 To Preview</button><button class="sm" id="lyDup">Copy</button><button class="sm" id="lyDel">Delete</button></div></div>
      <div class="laystage" id="lyStage"><div class="layhost" id="lyHost"></div><div class="layedit" id="lyEdit"></div></div>
      <div class="row" style="margin-top:6px;flex-wrap:wrap;gap:4px"><span class="muted">Boxes</span>${L.boxes.map((x, i) => `<button class="sm ${i === E.box ? 'on' : ''}" data-lbox="${i}">${i + 1}. ${esc(layName(x.src))}</button>`).join('')}
        <button class="sm acc" id="lyAdd">＋ Box</button><span class="grow"></span><span class="muted" style="font-size:12px">Drag a box to move it, its corner to resize it.</span></div>
      ${b ? `<div class="laygrid">
        <div><label>Shows</label><select id="lbSrc">${srcOpts(b.src)}</select></div>
        <div><label>Framing</label><select id="lbFr">${layFrameOpts(b)}</select></div>
        <div><label>Corners</label><input type="range" id="lbR" min="0" max="80" value="${b.r || 0}"></div>
        <div><label>Border</label><div class="row" style="gap:4px"><input type="range" id="lbBw" min="0" max="20" value="${b.bw || 0}" class="grow"><input type="color" id="lbBc" value="${esc(b.bc || '#ffffff')}"></div></div>
        <div><label class="chk"><input type="checkbox" id="lbSh" ${b.shadow ? 'checked' : ''}> Shadow</label><label class="chk"><input type="checkbox" id="lbKeep" ${b.free ? '' : 'checked'}> Keep 16:9</label></div>
        <div><label>Crop left / right</label><div class="row" style="gap:4px"><input type="range" id="lbCl" min="0" max="45" value="${Math.round((b.crop?.l || 0) * 100)}"><input type="range" id="lbCr" min="0" max="45" value="${Math.round((b.crop?.r || 0) * 100)}"></div></div>
        <div><label>Crop top / bottom</label><div class="row" style="gap:4px"><input type="range" id="lbCt" min="0" max="45" value="${Math.round((b.crop?.t || 0) * 100)}"><input type="range" id="lbCb" min="0" max="45" value="${Math.round((b.crop?.b || 0) * 100)}"></div></div>
        <div class="row" style="gap:4px;align-items:end"><button class="sm" id="lbUp" title="In front of the other boxes">To front</button><button class="sm" id="lbDn" title="Behind the other boxes">To back</button><button class="sm" id="lbDel">Remove box</button></div>
      </div>` : '<p class="muted">No boxes: the layout shows only what is behind the boxes. ＋ Box adds one.</p>'}`;
    // the live picture, and outlines to drag on top of it
    const st = createStage($('#lyHost', m), opMediaURL);
    const draw = () => { const sp = srcOut(L.id).layout, sl = layUsesSlide({kind: 'layout', ...sp});
      st.render({aspect: '16:9', bg: {kind: 'layout', ...sp, slide: sl ? {...livePayload(), aspect: '16:9', lt: null, message: '', ticker: null, logo: {}, bug: {}, timer: {showOnOutput: false}, cams: {}} : undefined},
        slide: sl ? null : livePayload().slide, theme: livePayload().theme, clearBg: false, transition: 0, timer: {showOnOutput: false}, logo: {}, bug: {}});
      outlines(); layPush(L.id); };
    const outlines = () => { const ed = $('#lyEdit', m);
      ed.innerHTML = L.boxes.map((x, i) => `<div class="layol ${i === E.box ? 'sel' : ''}" data-ol="${i}" style="left:${x.x * 100}%;top:${x.y * 100}%;width:${x.w * 100}%;height:${x.h * 100}%"><span>${i + 1}</span><i data-rs="${i}"></i></div>`).join('');
      ed.querySelectorAll('[data-ol]').forEach(o => o.onpointerdown = e => { const i = +o.dataset.ol, x = L.boxes[i], r = ed.getBoundingClientRect(), s0 = {...x}, x0 = e.clientX, y0 = e.clientY, rs = !!e.target.dataset.rs;
        e.preventDefault(); if (E.box !== i) { E.box = i; drawDetail(); return; }
        o.setPointerCapture(e.pointerId);
        o.onpointermove = ev => { const dx = (ev.clientX - x0) / r.width, dy = (ev.clientY - y0) / r.height;
          if (rs) { x.w = Math.max(.05, Math.min(1 - x.x, s0.w + dx)); x.h = x.free ? Math.max(.05, Math.min(1 - x.y, s0.h + dy)) : Math.min(1 - x.y, x.w); if (!x.free) x.w = x.h; }
          else { x.x = Math.max(0, Math.min(1 - x.w, s0.x + dx)); x.y = Math.max(0, Math.min(1 - x.h, s0.y + dy)); }
          const sn = v => Math.abs(v - .5) < .01 ? .5 : Math.round(v * 1000) / 1000; x.x = sn(x.x); x.y = sn(x.y);
          draw(); };
        o.onpointerup = () => { o.onpointermove = null; save(); }; }); };
    draw();
    const re = () => { save(); draw(); };
    $('#lyName', m).oninput = e => { L.name = e.target.value || 'Layout'; save(); };
    $('#lyName', m).onchange = () => { drawList(); broadcast(); };
    $('#lyBack', m).onchange = e => { L.back = e.target.value; re(); drawList(); };
    $('#lyPrev', m).onclick = () => { prodState().preview = L.id; broadcast(); if (!prodWinOpen()) openProduction(); toast(`${L.name} is on Preview`); };
    $('#lyDup', m).onclick = () => { const c = JSON.parse(JSON.stringify(L)); c.id = 'lay' + uid(); c.name = L.name + ' (copy)'; db.layouts.push(c); save(); E.sel = c.id; drawList(); drawDetail(); broadcast(); };
    $('#lyDel', m).onclick = () => { if (!confirm(`Delete the layout “${L.name}”?`)) return;
      for (const [k] of CAM_SCREENS) if (live.cams?.[k]?.camId === L.id) live.cams[k] = null;
      const P = live.prod; if (P) for (const f of ['preview', 'program', 'prev']) if (P[f] === L.id) P[f] = null;
      db.layouts = db.layouts.filter(x => x !== L); E.sel = db.layouts[0]?.id || null; save(); broadcast(); renderCamBox(); drawList(); drawDetail(); };
    m.querySelectorAll('[data-lbox]').forEach(x => x.onclick = () => { E.box = +x.dataset.lbox; drawDetail(); });
    $('#lyAdd', m).onclick = () => { L.boxes.push({src: db.cameras[0]?.id || 'slide', x: .35, y: .35, w: .3, h: .3, r: 12, bw: 0, bc: '#ffffff'}); E.box = L.boxes.length - 1; save(); drawDetail(); };
    if (!b) return;
    $('#lbSrc', m).onchange = e => { b.src = e.target.value; delete b.frame; save(); drawDetail(); };
    $('#lbFr', m).onchange = e => { const c = camById(b.src), p = c && (c.presets || []).find(x => x.id === e.target.value);
      if (p) b.frame = {z: p.z, x: p.x, y: p.y}; else delete b.frame; re(); };
    $('#lbR', m).oninput = e => { b.r = +e.target.value; draw(); };
    $('#lbBw', m).oninput = e => { b.bw = +e.target.value; draw(); };
    $('#lbBc', m).oninput = e => { b.bc = e.target.value; draw(); };
    $('#lbSh', m).onchange = e => { b.shadow = e.target.checked; re(); };
    $('#lbKeep', m).onchange = e => { b.free = !e.target.checked; if (!b.free) { b.h = Math.min(b.w, 1 - b.y); b.w = b.h; } re(); };
    for (const [id, k] of [['#lbCl', 'l'], ['#lbCr', 'r'], ['#lbCt', 't'], ['#lbCb', 'b']]) $(id, m).oninput = e => { b.crop = {...(b.crop || {}), [k]: +e.target.value / 100}; draw(); };
    m.querySelectorAll('.laygrid input[type=range], .laygrid input[type=color]').forEach(i => i.onchange = () => save());
    $('#lbUp', m).onclick = () => { L.boxes.splice(E.box, 1); L.boxes.push(b); E.box = L.boxes.length - 1; save(); drawDetail(); };
    $('#lbDn', m).onclick = () => { L.boxes.splice(E.box, 1); L.boxes.unshift(b); E.box = 0; save(); drawDetail(); };
    $('#lbDel', m).onclick = () => { L.boxes.splice(E.box, 1); E.box = Math.max(0, E.box - 1); save(); drawDetail(); };
  };
  drawNew(); drawList(); drawDetail();
  return m;
}
const layName = v => v === 'slide' ? 'Slide' : camById(v)?.name || (v ? 'Colour' : 'Black');
function layFrameOpts(b){
  const c = camById(b.src); if (!c) return '<option>—</option>';
  const on = p => b.frame && camSameFrame(b.frame, p);
  return `<option value="">Full picture</option>` + (c.presets || []).map(p => `<option value="${p.id}" ${on(p) ? 'selected' : ''}>${esc(p.name)}</option>`).join('')
    + (b.frame && !(c.presets || []).some(on) ? '<option selected>Own framing</option>' : '');
}
