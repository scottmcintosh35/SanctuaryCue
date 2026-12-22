"use strict";
/* --- Screen layouts (1.38): the designer's canvas. -------------------------------------------------------------------
   Select (click, Shift/Ctrl+click, drag a box around), move (snapping to the grid and to other elements, with guides),
   resize from 8 handles (Shift keeps the proportions), rotate (Shift: 15° steps), zoom (Ctrl+wheel, buttons) and move
   around (wheel, middle button, or dragging the grey area around the canvas). The canvas itself is drawn by
   createLayoutView; this file draws the selection, handles, grid, safe area and guides over it. --- */
const LD_HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const ldStageBox = () => { const s = $('#ldStage'); return s ? {w: s.clientWidth, h: s.clientHeight, r: s.getBoundingClientRect()} : {w: 800, h: 600, r: {left: 0, top: 0}}; };
function ldFit(onlyIfAuto){
  if (!LD || !LD.l) return; if (onlyIfAuto && LD.zoom && !LD.zoom.auto) return ldDrawOverlay();
  const c = ldBody().canvas, B = ldStageBox(), s = slFitZoom(c, B, 30);
  LD.zoom = {scale: s, ox: Math.round((B.w - c.w * s) / 2), oy: Math.round((B.h - c.h * s) / 2), auto: true}; ldApplyZoom();
}
function ldZoomTo(scale, px, py){ if (!LD.l) return; const B = ldStageBox(); LD.zoom = {...slZoomAt(LD.zoom, px ?? B.w / 2, py ?? B.h / 2, scale), auto: false}; ldApplyZoom(); }
const ldZoomBy = (f, px, py) => LD.zoom && ldZoomTo(LD.zoom.scale * f, px, py);
function ldApplyZoom(){ if (!LD.view || !LD.zoom) return; LD.view.setView(LD.zoom.scale, LD.zoom.ox, LD.zoom.oy); ldDrawOverlay(); ldTop(); }
const ldPt = ev => { const {r, w} = ldStageBox(), z = w && r.width ? w / r.width : 1; return {x: (ev.clientX - r.left) * z, y: (ev.clientY - r.top) * z}; };   // z: larger text (1.45)

function ldDrawOverlay(){
  const ov = $('#ldOv'); if (!ov || !LD) return; if (!LD.l || !LD.zoom) { ov.innerHTML = ''; return; }
  const z = LD.zoom, c = ldBody().canvas, s = z.scale, b = ldBody();
  const box = (x, y, w, h) => `left:${z.ox + x * s}px;top:${z.oy + y * s}px;width:${w * s}px;height:${h * s}px`;
  let h = `<div class="ldFrame" style="${box(0, 0, c.w, c.h)}"></div>`;
  if (LD.showGrid && LD.grid * s >= 4) h += `<div class="ldGrid" style="${box(0, 0, c.w, c.h)};background-size:${LD.grid * s}px ${LD.grid * s}px"></div>`;
  if (LD.safe) { const sx = c.w * b.safeArea.x / 100, sy = c.h * b.safeArea.y / 100; h += `<div class="ldSafe" style="${box(sx, sy, c.w - sx * 2, c.h - sy * 2)}" title="Safe area"></div>`; }
  const sel = ldSelEls();
  for (const e of sel) h += `<div class="ldSel${e.locked ? ' locked' : ''}" style="${box(e.x, e.y, e.w, e.h)};transform:rotate(${e.rot}deg)"></div>`;
  if (sel.length > 1) { const B = slBounds(sel); h += `<div class="ldSelAll" style="${box(B.x, B.y, B.w, B.h)}"></div>`; }
  if (sel.length === 1 && !sel[0].locked) { const e = sel[0];
    h += `<div class="ldHand" style="${box(e.x, e.y, e.w, e.h)};transform:rotate(${e.rot}deg)">${LD_HANDLES.map(k => `<span class="ldH h-${k}" data-h="${k}" title="Resize (Shift keeps the proportions)"></span>`).join('')}
      <span class="ldRot" data-h="rot" title="Rotate (Shift: 15° steps)"></span></div>`; }
  for (const g of LD.lines || []) h += g.axis === 'x' ? `<div class="ldGuide v" style="left:${z.ox + g.pos * s}px"></div>` : `<div class="ldGuide h" style="top:${z.oy + g.pos * s}px"></div>`;
  if (LD.marq) { const m = LD.marq; h += `<div class="ldMarq" style="left:${Math.min(m.x0, m.x1)}px;top:${Math.min(m.y0, m.y1)}px;width:${Math.abs(m.x1 - m.x0)}px;height:${Math.abs(m.y1 - m.y0)}px"></div>`; }
  ov.innerHTML = h;
  // elements not shown on the kind of output being previewed are dimmed
  for (const e of b.elements) { const n = LD.view && LD.view.node(e.id); if (n) n.classList.toggle('layna', !e.outputs.includes(LD.kind)); }
}
function ldWireCanvas(){
  const st = $('#ldStage'); let drag = null;
  st.addEventListener('wheel', ev => { if (!LD.l) return; ev.preventDefault(); const p = ldPt(ev);
    if (ev.ctrlKey) return ldZoomBy(ev.deltaY < 0 ? 1.1 : 1 / 1.1, p.x, p.y);
    LD.zoom.ox -= ev.shiftKey ? ev.deltaY : ev.deltaX; LD.zoom.oy -= ev.shiftKey ? 0 : ev.deltaY; LD.zoom.auto = false; ldApplyZoom(); }, {passive: false});
  st.ondblclick = ev => { const n = ev.target.closest && ev.target.closest('.layel'); if (!n) return; LD.sel = [n.dataset.id]; ldPanels(); const f = $('#ldProps [data-bind="text"]'); if (f) { f.focus(); f.select?.(); } };
  st.onpointerdown = ev => {
    if (!LD.l) return; st.focus({preventScroll: true});
    const p = ldPt(ev), c = slToCanvas(p.x, p.y, LD.zoom), cv = ldBody().canvas;
    try { st.setPointerCapture(ev.pointerId); } catch {}
    const inCanvas = c.x >= 0 && c.y >= 0 && c.x <= cv.w && c.y <= cv.h;
    if (ev.button === 1 || (ev.button === 0 && !inCanvas && !ev.target.dataset.h)) { drag = {mode: 'pan', p, z: {...LD.zoom}}; ev.preventDefault(); return; }
    if (ev.button !== 0) return;
    const hk = ev.target.dataset && ev.target.dataset.h;
    if (hk && LD.sel.length === 1) { const e = ldEl(LD.sel[0]); slEnsureDraft(LD.l);
      drag = {mode: hk === 'rot' ? 'rot' : 'size', h: hk, p, e0: {...e}, id: e.id}; ev.preventDefault(); return; }
    const node = ev.target.closest && ev.target.closest('.layel'), hit = node && ldEl(node.dataset.id);
    if (hit && !hit.locked) {
      const add = ev.shiftKey || ev.ctrlKey || ev.metaKey;
      if (add) { LD.sel = LD.sel.includes(hit.id) ? LD.sel.filter(x => x !== hit.id && !(hit.group && ldEl(x)?.group === hit.group)) : slExpandGroups(ldBody().elements, [...LD.sel, hit.id]); }
      else if (!LD.sel.includes(hit.id)) LD.sel = slExpandGroups(ldBody().elements, [hit.id]);
      ldDrawOverlay(); ldPanels();
      const mv = ldSelEls().filter(e => !e.locked); if (!mv.length) return;
      drag = {mode: 'move', p, start: mv.map(e => ({id: e.id, x: e.x, y: e.y})), b0: slBounds(mv), moved: false}; ev.preventDefault(); return;
    }
    if (!ev.shiftKey) LD.sel = [];
    drag = {mode: 'marq', base: [...LD.sel]}; LD.marq = {x0: p.x, y0: p.y, x1: p.x, y1: p.y}; ldDrawOverlay(); ldPanels();
  };
  st.onpointermove = ev => {
    if (!drag) return; const p = ldPt(ev), s = LD.zoom.scale;
    if (drag.mode === 'pan') { LD.zoom = {...drag.z, ox: drag.z.ox + p.x - drag.p.x, oy: drag.z.oy + p.y - drag.p.y, auto: false}; return ldApplyZoom(); }
    if (drag.mode === 'marq') { Object.assign(LD.marq, {x1: p.x, y1: p.y}); const a = slToCanvas(Math.min(LD.marq.x0, p.x), Math.min(LD.marq.y0, p.y), LD.zoom), b = slToCanvas(Math.max(LD.marq.x0, p.x), Math.max(LD.marq.y0, p.y), LD.zoom);
      const hit = ldBody().elements.filter(e => !e.locked && e.x < b.x && e.x + e.w > a.x && e.y < b.y && e.y + e.h > a.y).map(e => e.id);
      LD.sel = slExpandGroups(ldBody().elements, [...new Set([...drag.base, ...hit])]); return ldDrawOverlay(); }
    const d = LD.l.draft || slEnsureDraft(LD.l), dx = (p.x - drag.p.x) / s, dy = (p.y - drag.p.y) / s, free = ev.altKey || !LD.snap;
    if (drag.mode === 'move') {
      if (!drag.moved && Math.hypot(p.x - drag.p.x, p.y - drag.p.y) < 3) return; drag.moved = true;
      let nx = drag.b0.x + dx, ny = drag.b0.y + dy; LD.lines = [];
      if (!free) { nx = slSnap(nx, LD.grid); ny = slSnap(ny, LD.grid);
        if (LD.guides) { const others = d.elements.filter(e => !LD.sel.includes(e.id) && !e.hidden), g = slGuides({...drag.b0, x: drag.b0.x + dx, y: drag.b0.y + dy}, others, d.canvas, 8 / s);
          if (g.lines.some(l => l.axis === 'x')) nx = drag.b0.x + dx + g.dx; if (g.lines.some(l => l.axis === 'y')) ny = drag.b0.y + dy + g.dy; LD.lines = g.lines; } }
      const mx = Math.round(nx - drag.b0.x), my = Math.round(ny - drag.b0.y);
      for (const s0 of drag.start) { const e = d.elements.find(x => x.id === s0.id); if (e) { e.x = s0.x + mx; e.y = s0.y + my; } }
    } else if (drag.mode === 'size') {
      const e = d.elements.find(x => x.id === drag.id); if (!e) return;
      const a = -(drag.e0.rot || 0) * Math.PI / 180, lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);   // the pointer in the element's own (unrotated) frame
      const keep = ev.shiftKey || e.type === 'qr';
      const r = slResize(drag.e0, drag.h, lx, ly, {keepRatio: keep || e.type === 'qr', min: 8});
      if (!free && !keep && e.type !== 'qr') { const sx = v => slSnap(v, LD.grid);
        if (drag.h.includes('e')) r.w = Math.max(8, sx(r.x + r.w) - r.x); if (drag.h.includes('s')) r.h = Math.max(8, sx(r.y + r.h) - r.y);
        if (drag.h.includes('w')) { const nx = sx(r.x); r.w += r.x - nx; r.x = nx; } if (drag.h.includes('n')) { const ny = sx(r.y); r.h += r.y - ny; r.y = ny; } }
      Object.assign(e, r);
    } else if (drag.mode === 'rot') {
      const e = d.elements.find(x => x.id === drag.id); if (!e) return; const z = LD.zoom, c = slToScreen(e.x + e.w / 2, e.y + e.h / 2, z);
      e.rot = slAngle(c.x, c.y, p.x, p.y, ev.shiftKey);
    }
    LD.view.render({canvas: d.canvas, background: d.background, elements: d.elements}, ldState()); ldDrawOverlay();
  };
  st.onpointerup = st.onpointercancel = () => {
    if (!drag) return; const m = drag; drag = null; LD.lines = [];
    if (m.mode === 'marq') { LD.marq = null; ldDrawOverlay(); return ldPanels(); }
    if (m.mode === 'pan') return;
    if (m.mode === 'move' && !m.moved) return ldDrawOverlay();
    ldChange(() => {}, m.mode + '-' + Date.now());   // each drag is its own undo step
  };
}
