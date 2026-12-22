"use strict";
/* --- Drawing --- */
const DS_BMP = new Map();
// Decoded pictures (8 MB for a full-HD one): the 12 used last, and none once the Studio is closed (1.46).
async function dsBitmap(id){ if (!id) return null; if (DS_BMP.has(id)) { const p = DS_BMP.get(id); DS_BMP.delete(id); DS_BMP.set(id, p); return p; }
  const p = (async () => { try { const b = await idb.get(id); return b && b.type && b.type.startsWith('image') ? await createImageBitmap(b) : null; } catch { return null; } })();
  DS_BMP.set(id, p); while (DS_BMP.size > 12) DS_BMP.delete(DS_BMP.keys().next().value); return p; }
function dsFont(e, size){ return `${e.italic ? 'italic ' : ''}${e.bold ? 'bold ' : ''}${Math.max(4, size || +e.size || 60)}px ${fontCss(e.font || 'Segoe UI')}`; }
/* Text shrinks (never grows) until it fits its box, so a longer title still fits. */
function dsFit(ctx, e){ let size = Math.max(4, +e.size || 60), lines, n = 0;
  for (;;) { lines = dsLines(ctx, e, size); const lh = size * (+e.lh || 1.15), widest = Math.max(...lines.map(l => ctx.measureText(l).width));
    if ((lines.length * lh <= e.h * 1.04 && widest <= e.w * 1.01) || size <= 6 || ++n > 60) return {lines, size};
    size *= .95; } }
function dsLines(ctx, e, size){
  ctx.font = dsFont(e, size); ctx.letterSpacing = (+e.spacing || 0) * (size ? size / (+e.size || 60) : 1) + 'px';
  const out = [], txt = e.upper ? String(e.text || '').toUpperCase() : String(e.text || '');
  for (const para of txt.split('\n')) { let cur = '';
    for (const w of para.split(/\s+/).filter(Boolean)) { const t = cur ? cur + ' ' + w : w; if (cur && ctx.measureText(t).width > e.w) { out.push(cur); cur = w; } else cur = t; }
    out.push(cur); }
  return out; }
function dsFill(ctx, e, color, color2){
  if (!color2) return color;
  const a = ((+e.gAng || 135) - 90) * Math.PI / 180, cx = e.x + e.w / 2, cy = e.y + e.h / 2, r = Math.hypot(e.w, e.h) / 2;
  const g = ctx.createLinearGradient(cx - Math.cos(a) * r, cy - Math.sin(a) * r, cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  g.addColorStop(0, color); g.addColorStop(1, color2); return g; }
function dsPath(ctx, e){
  const {x, y, w, h} = e; ctx.beginPath();
  if (e.t === 'ellipse') ctx.ellipse(x + w / 2, y + h / 2, Math.abs(w / 2), Math.abs(h / 2), 0, 0, Math.PI * 2);
  else if (e.t === 'tri') { ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.closePath(); }
  else if (e.t === 'star') { for (let i = 0; i < 10; i++) { const r = i % 2 ? .4 : 1, a = -Math.PI / 2 + i * Math.PI / 5; ctx.lineTo(x + w / 2 + Math.cos(a) * w / 2 * r, y + h / 2 + Math.sin(a) * h / 2 * r); } ctx.closePath(); }
  else if (e.t === 'cross') { const t = w * .3, ay = y + h * .28; ctx.rect(x + (w - t) / 2, y, t, h); ctx.rect(x - w * .35, ay - t / 2, w * 1.7, t); }
  else if (e.t === 'heart') { const cx = x + w / 2; ctx.moveTo(cx, y + h); ctx.bezierCurveTo(x - w * .1, y + h * .55, x, y - h * .1, cx, y + h * .25); ctx.bezierCurveTo(x + w, y - h * .1, x + w * 1.1, y + h * .55, cx, y + h); ctx.closePath(); }
  else ctx.roundRect(x, y, w, h, Math.min(+e.radius || 0, Math.abs(w) / 2, Math.abs(h) / 2)); }
async function dsDraw(ctx, d, opts = {}){
  const W = d.w || DS_W, H = d.h || DS_H, bg = d.bg || {};
  ctx.save(); ctx.clearRect(0, 0, W, H); ctx.globalAlpha = 1;
  if (bg.kind === 'gradient') { const a = ((+bg.angle || 135) - 90) * Math.PI / 180, r = Math.hypot(W, H) / 2;
    const g = ctx.createLinearGradient(W / 2 - Math.cos(a) * r, H / 2 - Math.sin(a) * r, W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r);
    g.addColorStop(0, bg.c1 || '#000'); g.addColorStop(1, bg.c2 || '#333'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
  else { ctx.fillStyle = bg.kind === 'image' ? '#000' : bg.color || '#000'; ctx.fillRect(0, 0, W, H); }
  if (bg.kind === 'image') { const b = await dsBitmap(bg.mediaId);
    if (b) { const s = Math.max(W / b.width, H / b.height); if (+bg.blur) ctx.filter = `blur(${+bg.blur}px)`; ctx.drawImage(b, (W - b.width * s) / 2, (H - b.height * s) / 2, b.width * s, b.height * s); ctx.filter = 'none'; }
    if (+bg.dim) { ctx.fillStyle = `rgba(0,0,0,${+bg.dim})`; ctx.fillRect(0, 0, W, H); } }
  for (const e of d.els || []) {
    if (e.hidden) continue;
    ctx.save(); ctx.globalAlpha = Math.max(0, Math.min(1, e.op ?? 1));
    if (+e.rot) { ctx.translate(e.x + e.w / 2, e.y + e.h / 2); ctx.rotate(+e.rot * Math.PI / 180); ctx.translate(-(e.x + e.w / 2), -(e.y + e.h / 2)); }
    if (e.t === 'text') {
      const {lines, size} = dsFit(ctx, e), lh = size * (+e.lh || 1.15);
      ctx.fillStyle = e.color || '#fff'; ctx.textBaseline = 'middle'; ctx.textAlign = e.align || 'center';
      if (e.shadow) { ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = size * .12; ctx.shadowOffsetY = size * .04; }
      const x = e.align === 'left' ? e.x : e.align === 'right' ? e.x + e.w : e.x + e.w / 2;
      lines.forEach((l, i) => ctx.fillText(l, x, e.y + e.h / 2 + (i - (lines.length - 1) / 2) * lh));
    } else if (e.t === 'image') {
      const b = await dsBitmap(e.mediaId);
      if (e.mask === 'circle') { ctx.beginPath(); ctx.ellipse(e.x + e.w / 2, e.y + e.h / 2, e.w / 2, e.h / 2, 0, 0, Math.PI * 2); ctx.clip(); }
      else if (e.mask === 'round') { ctx.beginPath(); ctx.roundRect(e.x, e.y, e.w, e.h, Math.min(e.w, e.h) * .08); ctx.clip(); }
      if (b) { const s = (e.fit === 'contain' ? Math.min : Math.max)(e.w / b.width, e.h / b.height);
        if (e.fit === 'contain') ctx.drawImage(b, e.x + (e.w - b.width * s) / 2, e.y + (e.h - b.height * s) / 2, b.width * s, b.height * s);
        else { ctx.beginPath(); ctx.rect(e.x, e.y, e.w, e.h); ctx.clip(); ctx.drawImage(b, e.x + (e.w - b.width * s) / 2, e.y + (e.h - b.height * s) / 2, b.width * s, b.height * s); } }
      else if (opts.edit) { ctx.fillStyle = '#ffffff22'; ctx.fillRect(e.x, e.y, e.w, e.h); }
    } else if (e.t === 'qr') {
      const m = e.data ? QR.encode(e.data) : null, s = Math.min(e.w, e.h), x0 = e.x + (e.w - s) / 2, y0 = e.y + (e.h - s) / 2;
      ctx.fillStyle = e.light || '#ffffff'; ctx.fillRect(x0, y0, s, s);
      if (m) { const n = m.length + 4, c = s / n; ctx.fillStyle = e.dark || '#000';
        m.forEach((r, y) => r.forEach((v, x) => { if (v) ctx.fillRect(Math.floor(x0 + (x + 2) * c), Math.floor(y0 + (y + 2) * c), Math.ceil(c), Math.ceil(c)); })); }
      else if (opts.edit) { ctx.fillStyle = e.dark || '#000'; ctx.font = `${Math.round(s / 12)}px "Segoe UI", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(e.data ? 'Too long for a QR code' : 'Type a web address', x0 + s / 2, y0 + s / 2); }
    } else {
      dsPath(ctx, e);
      if (e.fill) { ctx.fillStyle = dsFill(ctx, e, e.fill, e.fill2); ctx.fill('nonzero'); }
      if (+e.sw && e.stroke) { ctx.lineWidth = +e.sw; ctx.strokeStyle = e.stroke; ctx.stroke(); }
    }
    ctx.restore();
  }
  ctx.restore();
}
async function dsRender(d, scale = 1){
  const c = document.createElement('canvas'); c.width = Math.round((d.w || DS_W) * scale); c.height = Math.round((d.h || DS_H) * scale);
  const x = c.getContext('2d'); x.scale(scale, scale); await dsDraw(x, d); return c; }
const dsBlob = async d => { const c = await dsRender(d); return new Promise(r => c.toBlob(r, 'image/png')); };

/* Save a design's picture into Media (a new picture, or the same one updated everywhere it's used). */
async function dsSaveToMedia(d, tags){
  const blob = await dsBlob(d); let m = d.mediaId && mediaItem(d.mediaId);
  if (m) { await idb.put(m.id, blob); m.name = d.name; if (opMediaCache[m.id]) { URL.revokeObjectURL(opMediaCache[m.id]); delete opMediaCache[m.id]; } send({type: 'forget', id: m.id}); }
  else { m = {id: uid(), name: d.name, type: 'image', tags: ['Studio'], added: Date.now()}; await idb.put(m.id, blob); db.media.push(m); d.mediaId = m.id; }
  m.designId = d.id; if (tags) m.tags = [...new Set([...(m.tags || []), ...tags])];
  DS_BMP.delete(m.id);
  const i = db.designs.findIndex(x => x.id === d.id); const copy = structuredClone(d); copy.saved = Date.now();
  if (i >= 0) db.designs[i] = copy; else db.designs.push(copy);
  save(); broadcast(); return m;
}

