"use strict";
/* --- Screen layouts (1.38): geometry for the designer. ---------------------------------------------------------------
   Rectangles are {x, y, w, h} in canvas pixels. Snapping to the grid and to other elements (smart guides), aligning,
   distributing, resizing from a handle (optionally keeping the proportions), rotating, the z-order, groups, and the
   conversion between the screen and the canvas when zoomed and panned. No page access: unit tested. --- */
const slSnap = (v, grid) => grid > 0 ? Math.round(v / grid) * grid : Math.round(v);
const slBounds = rs => { if (!rs.length) return {x: 0, y: 0, w: 0, h: 0};
  const x = Math.min(...rs.map(r => r.x)), y = Math.min(...rs.map(r => r.y)), r = Math.max(...rs.map(r => r.x + r.w)), b = Math.max(...rs.map(r => r.y + r.h));
  return {x, y, w: r - x, h: b - y}; };
// Smart guides: the moving rectangle's left / centre / right (and top / middle / bottom) against the same lines of the
// other rectangles and of the canvas. Returns the correction (dx, dy) and the lines to draw.
function slGuides(m, others, canvas, threshold = 6){
  const xs = r => [r.x, r.x + r.w / 2, r.x + r.w], ys = r => [r.y, r.y + r.h / 2, r.y + r.h];
  const targets = [{x: 0, y: 0, w: canvas.w, h: canvas.h}, ...others];
  let bx = null, by = null;
  for (const t of targets) {
    for (const a of xs(m)) for (const b of xs(t)) { const d = b - a; if (Math.abs(d) <= threshold && (!bx || Math.abs(d) < Math.abs(bx.d))) bx = {d, pos: b}; }
    for (const a of ys(m)) for (const b of ys(t)) { const d = b - a; if (Math.abs(d) <= threshold && (!by || Math.abs(d) < Math.abs(by.d))) by = {d, pos: b}; }
  }
  return {dx: bx ? bx.d : 0, dy: by ? by.d : 0, lines: [...(bx ? [{axis: 'x', pos: bx.pos}] : []), ...(by ? [{axis: 'y', pos: by.pos}] : [])]};
}
// Align: one rectangle to the canvas, several to their combined bounds. Returns new rectangles (same order).
function slAlign(rs, how, canvas){
  const B = rs.length === 1 ? {x: 0, y: 0, w: canvas.w, h: canvas.h} : slBounds(rs);
  return rs.map(r => { const n = {...r};
    if (how === 'left') n.x = B.x; else if (how === 'right') n.x = B.x + B.w - r.w; else if (how === 'hcenter') n.x = Math.round(B.x + (B.w - r.w) / 2);
    else if (how === 'top') n.y = B.y; else if (how === 'bottom') n.y = B.y + B.h - r.h; else if (how === 'vmiddle') n.y = Math.round(B.y + (B.h - r.h) / 2);
    return n; });
}
// Distribute three or more with equal gaps between them, from the first to the last along the axis.
function slDistribute(rs, axis){
  if (rs.length < 3) return rs.map(r => ({...r}));
  const P = axis === 'y' ? 'y' : 'x', S = axis === 'y' ? 'h' : 'w';
  const order = rs.map((r, i) => ({r, i})).sort((a, b) => a.r[P] - b.r[P]);
  const first = order[0].r, last = order[order.length - 1].r, total = order.reduce((s, o) => s + o.r[S], 0);
  const gap = (last[P] + last[S] - first[P] - total) / (order.length - 1);
  const out = rs.map(r => ({...r})); let at = first[P];
  for (const o of order) { out[o.i][P] = Math.round(at); at += o.r[S] + gap; }
  return out;
}
// Resize from a handle ('n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw') by (dx, dy). keepRatio: proportional (Shift, or
// a picture). min: the smallest side. The opposite edge or corner stays where it is.
function slResize(r, handle, dx, dy, {keepRatio = false, min = 4} = {}){
  let {x, y, w, h} = r; const ratio = r.w / r.h || 1;
  if (handle.includes('e')) w = r.w + dx; if (handle.includes('w')) { w = r.w - dx; }
  if (handle.includes('s')) h = r.h + dy; if (handle.includes('n')) { h = r.h - dy; }
  w = Math.max(min, w); h = Math.max(min, h);
  if (keepRatio) { const side = handle.length === 2 ? (Math.abs(dx) * r.h >= Math.abs(dy) * r.w ? 'w' : 'h') : /[ew]/.test(handle) ? 'w' : 'h';
    if (side === 'w') h = Math.max(min, w / ratio); else w = Math.max(min, h * ratio); }
  if (handle.includes('w')) x = r.x + r.w - w; else if (keepRatio && !handle.includes('e')) x = r.x + (r.w - w) / 2;
  if (handle.includes('n')) y = r.y + r.h - h; else if (keepRatio && !handle.includes('s')) y = r.y + (r.h - h) / 2;
  return {x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h)};
}
// The angle (degrees, 0 = handle straight up) from the centre (cx, cy) to the pointer; snapped to 15° when asked.
function slAngle(cx, cy, px, py, snap){ let a = Math.atan2(px - cx, cy - py) * 180 / Math.PI; if (snap) a = Math.round(a / 15) * 15; a = ((a % 360) + 360) % 360; return a > 180 ? a - 360 : a; }
// Screen ↔ canvas, for a view zoomed by `scale` with the canvas's top-left corner at (ox, oy) on the screen.
const slToCanvas = (px, py, v) => ({x: (px - v.ox) / v.scale, y: (py - v.oy) / v.scale});
const slToScreen = (cx, cy, v) => ({x: v.ox + cx * v.scale, y: v.oy + cy * v.scale});
// The zoom that fits the canvas in a box, with a margin.
const slFitZoom = (canvas, box, margin = 40) => Math.max(0.02, Math.min((box.w - margin * 2) / canvas.w, (box.h - margin * 2) / canvas.h));
// Zoom around a point on the screen (the mouse): that point stays over the same part of the canvas.
function slZoomAt(v, px, py, scale){ const c = slToCanvas(px, py, v), s = Math.max(0.02, Math.min(8, scale)); return {scale: s, ox: px - c.x * s, oy: py - c.y * s}; }
// The z-order is the list order (back to front). op: 'front', 'back', 'forward', 'backward'. Returns a new list.
function slZorder(els, ids, op){
  const sel = new Set(ids), list = [...els];
  if (op === 'front') return slRenumber([...list.filter(e => !sel.has(e.id)), ...list.filter(e => sel.has(e.id))]);
  if (op === 'back') return slRenumber([...list.filter(e => sel.has(e.id)), ...list.filter(e => !sel.has(e.id))]);
  if (op === 'forward') { for (let i = list.length - 2; i >= 0; i--) if (sel.has(list[i].id) && !sel.has(list[i + 1].id)) [list[i], list[i + 1]] = [list[i + 1], list[i]]; }
  if (op === 'backward') { for (let i = 1; i < list.length; i++) if (sel.has(list[i].id) && !sel.has(list[i - 1].id)) [list[i], list[i - 1]] = [list[i - 1], list[i]]; }
  return slRenumber(list);
}
const slRenumber = els => els.map((e, i) => (e.z === i ? e : {...e, z: i}));
// Moving to an index (the layers panel's drag): the element at `from` goes to `to`.
function slMoveTo(els, from, to){ const l = [...els]; const [e] = l.splice(from, 1); l.splice(Math.max(0, Math.min(l.length, to)), 0, e); return slRenumber(l); }
// Groups are one level deep: grouping elements already in groups puts all of them in the one new group.
function slGroup(els, ids, gid){ const sel = new Set(ids); if (sel.size < 2) return els; return els.map(e => sel.has(e.id) ? {...e, group: gid} : e); }
function slUngroup(els, ids){ const sel = new Set(ids), gs = new Set(els.filter(e => sel.has(e.id) && e.group).map(e => e.group)); return els.map(e => gs.has(e.group) ? {...e, group: ''} : e); }
// Selecting an element of a group selects the group.
function slExpandGroups(els, ids){ const gs = new Set(els.filter(e => ids.includes(e.id) && e.group).map(e => e.group));
  return els.filter(e => ids.includes(e.id) || (e.group && gs.has(e.group))).map(e => e.id); }
