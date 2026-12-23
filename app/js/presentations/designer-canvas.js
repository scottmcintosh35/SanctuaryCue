"use strict";
/* --- Visual presentations (1.39): the designer's canvas. --------------------------------------------------------
   The slide is drawn by createDeckView; this file draws the selection, handles, grid, safe area and guides over it,
   and turns the pointer into changes: select (click, Shift/Ctrl+click, drag a box), move (snapping to the grid and
   to other elements, with guides), resize (8 handles; Shift keeps proportions), rotate (Shift: 15° steps), zoom
   (Ctrl+wheel) and move around (wheel, middle button, the grey area). The geometry is layouts/geometry.js, the look
   the Layout Designer's (layouts.css), so both designers work the same way. --- */
const pdStageBox = () => { const s = $('#pdStage'); return s ? {w: s.clientWidth, h: s.clientHeight, r: s.getBoundingClientRect()} : {w: 800, h: 450, r: {left: 0, top: 0}}; };
function pdFit(onlyIfAuto){
  if (!PD || !PD.view) return; if (onlyIfAuto && PD.zoom && !PD.zoom.auto) return pdDrawOverlay();
  const c = PD.deck.canvas, B = pdStageBox(), s = slFitZoom(c, B, 24);
  PD.zoom = {scale: s, ox: Math.round((B.w - c.w * s) / 2), oy: Math.round((B.h - c.h * s) / 2), auto: true}; pdApplyZoom();
}
function pdZoomTo(scale, px, py){ if (!PD.zoom) return; const B = pdStageBox(); PD.zoom = {...slZoomAt(PD.zoom, px ?? B.w / 2, py ?? B.h / 2, scale), auto: false}; pdApplyZoom(); }
const pdZoomBy = (f, px, py) => PD.zoom && pdZoomTo(PD.zoom.scale * f, px, py);
function pdApplyZoom(){ if (!PD || !PD.view || !PD.zoom) return; PD.view.setView(PD.zoom.scale, PD.zoom.ox, PD.zoom.oy); pdDrawOverlay(); pdRichPlace(); const z = $('#pdZv'); if (z) z.textContent = Math.round(PD.zoom.scale * 100) + '%'; }
const pdPt = ev => { const {r, w} = pdStageBox(), z = w && r.width ? w / r.width : 1; return {x: (ev.clientX - r.left) * z, y: (ev.clientY - r.top) * z}; };   // z: larger text (1.45)
const pdMovable = e => e && !e.locked && !e.master;
function pdDrawOverlay(){
  const ov = $('#pdOv'); if (!ov || !PD) return; if (!PD.zoom) { ov.innerHTML = ''; return; }
  const z = PD.zoom, c = PD.deck.canvas, s = z.scale;
  const box = (x, y, w, h) => `left:${z.ox + x * s}px;top:${z.oy + y * s}px;width:${w * s}px;height:${h * s}px`;
  let h = `<div class="ldFrame" style="${box(0, 0, c.w, c.h)}"></div>`;
  if (PD.showGrid && PD.grid * s >= 4) h += `<div class="ldGrid" style="${box(0, 0, c.w, c.h)};background-size:${PD.grid * s}px ${PD.grid * s}px"></div>`;
  if (PD.safe) { const sx = c.w * 0.05, sy = c.h * 0.05; h += `<div class="ldSafe" style="${box(sx, sy, c.w - sx * 2, c.h - sy * 2)}" title="Safe area"></div>`; }
  const sel = pdSelEls();
  for (const e of sel) h += `<div class="ldSel${e.locked || e.master ? ' locked' : ''}" style="${box(e.x, e.y, e.w, e.h)};transform:rotate(${e.rot || 0}deg)"></div>`;
  if (sel.length > 1) { const B = slBounds(sel); h += `<div class="ldSelAll" style="${box(B.x, B.y, B.w, B.h)}"></div>`; }
  if (sel.length === 1 && pdMovable(sel[0]) && !PD.rich) { const e = sel[0];
    h += `<div class="ldHand" style="${box(e.x, e.y, e.w, e.h)};transform:rotate(${e.rot || 0}deg)">${LD_HANDLES.map(k => `<span class="ldH h-${k}" data-h="${k}" title="Resize (Shift keeps the proportions)"></span>`).join('')}
      <span class="ldRot" data-h="rot" title="Rotate (Shift: 15° steps)"></span></div>`; }
  if ((PD.over || []).length) for (const e of pdResolved().elements) if (PD.over.includes(e.id)) h += `<div class="pdOver" style="left:${z.ox + e.x * s}px;top:${z.oy + (e.y + e.h) * s}px" title="These words don't fit, even at their smallest size">⚠ Too many words</div>`;   // 1.44
  for (const g of PD.lines || []) h += g.axis === 'x' ? `<div class="ldGuide v" style="left:${z.ox + g.pos * s}px"></div>` : `<div class="ldGuide h" style="top:${z.oy + g.pos * s}px"></div>`;
  if (PD.marq) { const m = PD.marq; h += `<div class="ldMarq" style="left:${Math.min(m.x0, m.x1)}px;top:${Math.min(m.y0, m.y1)}px;width:${Math.abs(m.x1 - m.x0)}px;height:${Math.abs(m.y1 - m.y0)}px"></div>`; }
  ov.innerHTML = h;
}
// the elements under a canvas point, front first (rotation ignored: the box is close enough to pick)
// hidden ones too: the designer shows them faded
function pdHitAt(c){ const els = pdResolved()?.elements || []; for (let i = els.length - 1; i >= 0; i--) { const e = els[i]; if (c.x >= e.x && c.x <= e.x + e.w && c.y >= e.y && c.y <= e.y + e.h) return e; } return null; }
function pdWireCanvas(){
  const st = $('#pdStage'); let drag = null, work = null;
  st.addEventListener('wheel', ev => { if (!PD || !PD.zoom || PD.rich) return; ev.preventDefault(); const p = pdPt(ev);
    if (ev.ctrlKey) return pdZoomBy(ev.deltaY < 0 ? 1.1 : 1 / 1.1, p.x, p.y);
    PD.zoom.ox -= ev.shiftKey ? ev.deltaY : ev.deltaX; PD.zoom.oy -= ev.shiftKey ? 0 : ev.deltaY; PD.zoom.auto = false; pdApplyZoom(); }, {passive: false});
  st.ondblclick = ev => { if (PD.rich) return; const c = slToCanvas(pdPt(ev).x, pdPt(ev).y, PD.zoom), e = pdHitAt(c); if (!e || e.master) return;
    PD.sel = [e.id]; pdPanels(); pdEditSel(e.id); };
  st.onpointerdown = ev => {
    if (!PD || !PD.zoom) return; if (PD.rich && ev.target.closest && ev.target.closest('.pdRich')) return;
    if (PD.rich) pdRichStop();
    st.focus({preventScroll: true});
    const p = pdPt(ev), c = slToCanvas(p.x, p.y, PD.zoom), cv = PD.deck.canvas, inCanvas = c.x >= 0 && c.y >= 0 && c.x <= cv.w && c.y <= cv.h;
    try { st.setPointerCapture(ev.pointerId); } catch {}
    if (ev.button === 1 || (ev.button === 0 && !inCanvas && !ev.target.dataset.h)) { drag = {mode: 'pan', p, z: {...PD.zoom}}; ev.preventDefault(); return; }
    if (ev.button !== 0) return;
    const hk = ev.target.dataset && ev.target.dataset.h;
    if (hk && PD.sel.length === 1) { const e = pdEl(PD.sel[0]); if (!pdMovable(e)) return; work = pdResolved().elements.map(x => ({...x}));
      drag = {mode: hk === 'rot' ? 'rot' : 'size', h: hk, p, e0: {...e}, id: e.id}; ev.preventDefault(); return; }
    const hit = pdHitAt(c);
    if (hit && !hit.master) {
      const add = ev.shiftKey || ev.ctrlKey || ev.metaKey, els = pdResolved().elements;
      if (add) PD.sel = PD.sel.includes(hit.id) ? PD.sel.filter(x => x !== hit.id && !(hit.group && pdEl(x)?.group === hit.group)) : slExpandGroups(els, [...PD.sel, hit.id]);
      else if (!PD.sel.includes(hit.id)) PD.sel = slExpandGroups(els, [hit.id]);
      pdDrawOverlay(); pdPanels();
      const mv = pdSelEls().filter(pdMovable); if (!mv.length) return;
      work = els.map(x => ({...x}));
      drag = {mode: 'move', p, start: mv.map(e => ({id: e.id, x: e.x, y: e.y})), b0: slBounds(mv), moved: false}; ev.preventDefault(); return;
    }
    if (!ev.shiftKey) PD.sel = [];
    drag = {mode: 'marq', base: [...PD.sel]}; PD.marq = {x0: p.x, y0: p.y, x1: p.x, y1: p.y}; pdDrawOverlay(); pdPanels();
  };
  st.onpointermove = ev => {
    if (!drag) return; const p = pdPt(ev), s = PD.zoom.scale;
    if (drag.mode === 'pan') { PD.zoom = {...drag.z, ox: drag.z.ox + p.x - drag.p.x, oy: drag.z.oy + p.y - drag.p.y, auto: false}; return pdApplyZoom(); }
    if (drag.mode === 'marq') { Object.assign(PD.marq, {x1: p.x, y1: p.y}); const a = slToCanvas(Math.min(PD.marq.x0, p.x), Math.min(PD.marq.y0, p.y), PD.zoom), b = slToCanvas(Math.max(PD.marq.x0, p.x), Math.max(PD.marq.y0, p.y), PD.zoom);
      const els = pdResolved().elements, hit = els.filter(e => pdMovable(e) && e.x < b.x && e.x + e.w > a.x && e.y < b.y && e.y + e.h > a.y).map(e => e.id);
      PD.sel = slExpandGroups(els, [...new Set([...drag.base, ...hit])]); return pdDrawOverlay(); }
    const dx = (p.x - drag.p.x) / s, dy = (p.y - drag.p.y) / s, free = ev.altKey || !PD.snap;
    if (drag.mode === 'move') {
      if (!drag.moved && Math.hypot(p.x - drag.p.x, p.y - drag.p.y) < 3) return; drag.moved = true;
      let nx = drag.b0.x + dx, ny = drag.b0.y + dy; PD.lines = [];
      if (!free) { if (PD.showGrid) { nx = slSnap(nx, PD.grid); ny = slSnap(ny, PD.grid); }
        if (PD.guides) { const others = work.filter(e => !PD.sel.includes(e.id) && !e.hidden), g = slGuides({...drag.b0, x: drag.b0.x + dx, y: drag.b0.y + dy}, others, PD.deck.canvas, 8 / s);
          if (g.lines.some(l => l.axis === 'x')) nx = drag.b0.x + dx + g.dx; if (g.lines.some(l => l.axis === 'y')) ny = drag.b0.y + dy + g.dy; PD.lines = g.lines; } }
      const mx = Math.round(nx - drag.b0.x), my = Math.round(ny - drag.b0.y);
      for (const s0 of drag.start) { const e = work.find(x => x.id === s0.id); if (e) { e.x = s0.x + mx; e.y = s0.y + my; } }
      drag.mx = mx; drag.my = my;
    } else if (drag.mode === 'size') {
      const e = work.find(x => x.id === drag.id); if (!e) return;
      const a = -(drag.e0.rot || 0) * Math.PI / 180, lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
      const keep = ev.shiftKey || e.type === 'qr' || e.aspect, r = slResize(drag.e0, drag.h, lx, ly, {keepRatio: keep, min: 8});
      if (!free && !keep && PD.showGrid) { const sx = v => slSnap(v, PD.grid);
        if (drag.h.includes('e')) r.w = Math.max(8, sx(r.x + r.w) - r.x); if (drag.h.includes('s')) r.h = Math.max(8, sx(r.y + r.h) - r.y);
        if (drag.h.includes('w')) { const nx = sx(r.x); r.w += r.x - nx; r.x = nx; } if (drag.h.includes('n')) { const ny = sx(r.y); r.h += r.y - ny; r.y = ny; } }
      Object.assign(e, {x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h)}); drag.r = {x: e.x, y: e.y, w: e.w, h: e.h};
    } else if (drag.mode === 'rot') {
      const e = work.find(x => x.id === drag.id); if (!e) return; const c = slToScreen(e.x + e.w / 2, e.y + e.h / 2, PD.zoom);
      e.rot = Math.round(slAngle(c.x, c.y, p.x, p.y, ev.shiftKey)); drag.rot = e.rot;
    }
    // drawn as it moves; kept (one undo step) when the pointer is let go
    const r = pdResolved(); PD.view.render({...r, elements: work}, PD.cur); pdDrawOverlayWith(work);
  };
  st.onpointerup = st.onpointercancel = () => {
    if (!drag) return; const m = drag; drag = null; PD.lines = [];
    if (m.mode === 'marq') { PD.marq = null; pdDrawOverlay(); return pdPanels(); }
    if (m.mode === 'pan') return;
    if (m.mode === 'move') { if (!m.moved) return pdDrawOverlay(); const by = new Map(m.start.map(s => [s.id, s]));
      return pdSetEl([...by.keys()], e => { const s = by.get(e.id); e.x = s.x + (m.mx || 0); e.y = s.y + (m.my || 0); }, 'move-' + Date.now()); }
    if (m.mode === 'size' && m.r) return pdSetEl([m.id], e => Object.assign(e, m.r), 'size-' + Date.now());
    if (m.mode === 'rot' && m.rot !== undefined) return pdSetEl([m.id], e => { e.rot = m.rot; }, 'rot-' + Date.now());
    pdRenderCanvas();
  };
}
// the overlay while dragging: from the elements as they are being moved
function pdDrawOverlayWith(work){
  const ov = $('#pdOv'); if (!ov) return; const z = PD.zoom, s = z.scale, box = (x, y, w, h) => `left:${z.ox + x * s}px;top:${z.oy + y * s}px;width:${w * s}px;height:${h * s}px`;
  let h = `<div class="ldFrame" style="${box(0, 0, PD.deck.canvas.w, PD.deck.canvas.h)}"></div>`;
  for (const e of work.filter(e => PD.sel.includes(e.id))) h += `<div class="ldSel" style="${box(e.x, e.y, e.w, e.h)};transform:rotate(${e.rot || 0}deg)"></div>`;
  for (const g of PD.lines || []) h += g.axis === 'x' ? `<div class="ldGuide v" style="left:${z.ox + g.pos * s}px"></div>` : `<div class="ldGuide h" style="top:${z.oy + g.pos * s}px"></div>`;
  ov.innerHTML = h; }
