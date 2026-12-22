"use strict";
/* --- Visual presentations (1.44): shapes, tables, charts and movement. ---------------------------------------------
   What createDeckView (render.js) uses to draw the newer elements. Tables are made of plain nodes and charts of SVG
   nodes: their words only ever go in as text. A chart is drawn in the text colour of its box, with a set of series
   colours that people who are colour-blind can tell apart (each series can have its own colour instead), and always
   with its names and numbers written beside it, so nothing depends on colour alone. Loaded in every window. --- */
// Shapes as paths in a 100 × 100 box (stretched to the element; the outline keeps its thickness).
const PD_SHAPE_PATHS = {
  triangle: 'M50 0 L100 100 L0 100 Z', rtriangle: 'M0 0 L100 100 L0 100 Z', diamond: 'M50 0 L100 50 L50 100 L0 50 Z',
  pentagon: 'M50 0 L100 38 L81 100 L19 100 L0 38 Z', hexagon: 'M25 0 L75 0 L100 50 L75 100 L25 100 L0 50 Z', octagon: 'M29 0 L71 0 L100 29 L100 71 L71 100 L29 100 L0 71 L0 29 Z',
  trapezoid: 'M20 0 L80 0 L100 100 L0 100 Z', para: 'M22 0 L100 0 L78 100 L0 100 Z', star5: 'M50 0 L61.8 38.2 L100 38.2 L69.1 61.8 L80.9 100 L50 76.4 L19.1 100 L30.9 61.8 L0 38.2 L38.2 38.2 Z',
  heart: 'M50 100 C 20 74, 0 54, 0 29 C 0 11, 13 0, 27 0 C 37 0, 46 6, 50 16 C 54 6, 63 0, 73 0 C 87 0, 100 11, 100 29 C 100 54, 80 74, 50 100 Z',
  cross: 'M36 0 L64 0 L64 26 L100 26 L100 48 L64 48 L64 100 L36 100 L36 48 L0 48 L0 26 L36 26 Z',
  speech: 'M8 0 L92 0 Q100 0 100 8 L100 68 Q100 76 92 76 L42 76 L20 100 L24 76 L8 76 Q0 76 0 68 L0 8 Q0 0 8 0 Z',
  cloud: 'M24 92 C 8 92, 0 80, 0 68 C 0 55, 9 46, 19 45 C 18 24, 32 8, 50 8 C 64 8, 75 17, 79 31 C 92 32, 100 45, 100 60 C 100 78, 89 92, 74 92 Z',
  ring: 'M50 0 A50 50 0 1 1 49.99 0 Z M50 22 A28 28 0 1 0 50.01 22 Z', tag: 'M0 0 L78 0 L100 50 L78 100 L0 100 Z', pointer: 'M0 0 L78 0 L100 50 L78 100 L0 100 L22 50 Z',
};
const PD_SHAPE_NAMES = {rect: 'Rectangle', ellipse: 'Ellipse', line: 'Line', arrow: 'Arrow', triangle: 'Triangle', rtriangle: 'Corner triangle', diamond: 'Diamond', pentagon: 'Pentagon', hexagon: 'Hexagon', octagon: 'Octagon',
  trapezoid: 'Trapezium', para: 'Slanted box', star5: 'Star', heart: 'Heart', cross: 'Cross', speech: 'Speech bubble', cloud: 'Cloud', ring: 'Ring', tag: 'Tag', pointer: 'Pointer'};
// Series colours, in this order (checked for colour-blind readers on dark and light slides)
const PD_SERIES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];

// How a picture is adjusted, as CSS; '' when it isn't.
function pdAdjCss(a){
  if (!a) return ''; const o = [], n = (k, f, u = '') => a[k] !== undefined && o.push(`${f}(${pdN(a[k], PD_ADJ[k][0], PD_ADJ[k][1], PD_ADJ[k][2])}${u})`);
  n('brightness', 'brightness'); n('contrast', 'contrast'); n('saturation', 'saturate'); n('gray', 'grayscale'); n('sepia', 'sepia'); n('blur', 'blur', 'px'); return o.join(' ');
}
// A cropped picture is laid out by hand once its size is known: CSS object-view-box is missing in OBS 28 to 30, and shows
// what was cut off when the picture is fitted whole
function pdCropRect(e, c, nw, nh){   // where the whole picture goes in the element's box, so that what is left of it fits as chosen
  const cw = nw * (1 - (c.l + c.r) / 100), ch = nh * (1 - (c.t + c.b) / 100), x = e.w / cw, y = e.h / ch, k = e.fit === 'contain' ? Math.min(x, y) : Math.max(x, y), sx = e.fit === 'fill' ? x : k, sy = e.fit === 'fill' ? y : k;
  return {left: (e.w - cw * sx) * pdN(e.focusX, 0, 100, 50) / 100 - nw * sx * c.l / 100, top: (e.h - ch * sy) * pdN(e.focusY, 0, 100, 50) / 100 - nh * sy * c.t / 100, width: nw * sx, height: nh * sy}; }
function pdCropPlace(el, e, c){
  el.style.visibility = 'hidden';
  const place = () => { const nw = el.naturalWidth || el.videoWidth, nh = el.naturalHeight || el.videoHeight; if (!nw || !nh) return; const p = el.parentNode || {}, w = p.clientWidth || e.w, h = p.clientHeight || e.h, r = pdCropRect({...e, w, h}, c, nw, nh);
    Object.assign(el.style, {position: 'absolute', maxWidth: 'none', objectFit: 'fill', visibility: '', clipPath: `inset(${c.t}% ${c.r}% ${c.b}% ${c.l}%)`, left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', transformOrigin: `${w / 2 - r.left}px ${h / 2 - r.top}px`}); };
  el.addEventListener(el.tagName === 'VIDEO' ? 'loadedmetadata' : 'load', place, {once: true}); }
function pdPictureStyle(el, e){   // the crop, the adjustments and the flips of a picture or video element
  if (e.crop) { const c = {l: 0, t: 0, r: 0, b: 0}; for (const k of Object.keys(c)) c[k] = pdN(e.crop[k], 0, 95, 0);
    pdCropPlace(el, e, c); }
  if (e.adj) { el.style.filter = pdAdjCss(e.adj); if (e.adj.flipH || e.adj.flipV) el.style.transform = `scale(${e.adj.flipH ? -1 : 1}, ${e.adj.flipV ? -1 : 1})`; }
}
const pdLooksNumber = s => /^[\s$€£+\-−(]*\d[\d.,\s]*[%)\s]*$/.test(s);
// A table: a grid of cells whose rows share the height; the words' size is set on the box, like any text (fitText).
function pdTableNodes(e){
  const g = document.createElement('div'); g.className = 'pdtable'; const n = e.cells[0].length, lw = pdN(e.lineWidth, 0, 20, 2), lc = pdHex(e.lineColor, '#8a93a3');
  g.style.gridTemplateColumns = e.colW.map(v => `minmax(0,${pdN(v, 0.2, 10, 1)}fr)`).join(' '); g.style.setProperty('--pad', pdN(e.cellPad, 0, 100, 14) + 'px');
  g.setAttribute('role', 'table');
  const numeric = Array.from({length: n}, (_, c) => { const l = e.cells.slice(e.head ? 1 : 0).map(r => r[c].trim()).filter(Boolean); return !!l.length && l.every(pdLooksNumber); });   // a column of numbers lines up on the right
  e.cells.forEach((row, r) => row.forEach((t, c) => { const d = document.createElement('div'), head = e.head && r === 0; d.className = 'pdcell' + (head ? ' hd' : '') + (e.headCol && c === 0 ? ' hc' : ''); d.setAttribute('role', head ? 'columnheader' : 'cell'); d.textContent = t;
    const s = d.style; if (numeric[c] && !(e.headCol && c === 0)) s.textAlign = 'right';
    if (head) { if (pdHex(e.headFill)) s.background = e.headFill; if (pdHex(e.headColor)) s.color = e.headColor; } else if (pdHex(e.stripe) && (r - (e.head ? 1 : 0)) % 2 === 1) s.background = e.stripe;
    if (s.background && c < n - 1) s.boxShadow = `1px 0 0 ${s.backgroundColor}`;   // no hairline between two filled cells
    if (lw && r < e.cells.length - 1) s.borderBottom = `${head ? lw * 1.5 : lw}px solid ${lc}`; g.appendChild(d); }));
  return g;
}
// Round numbers for an axis: from 0 (or below) to the largest value, in 3 to 6 steps.
function pdTicks(lo, hi){
  lo = Math.min(0, lo); hi = Math.max(0, hi); if (lo === hi) hi = 1; const raw = (hi - lo) / 4, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(k => k * p).find(k => k >= raw * 0.999), out = [];
  for (let i = Math.floor(lo / step + 1e-9); i <= Math.ceil(hi / step - 1e-9); i++) out.push(+(i * step).toPrecision(12)); return out;
}
function pdChartNode(e){
  const W = pdN(e.w, 4, 20000, 100), H = pdN(e.h, 4, 20000, 100), b = e.box || {}, pad = pdN(b.padding, 0, 400, 0), D = e.data, S = Math.max(8, Math.min(pdN(b.size, 8, 600, 34), H / 7, W / 14)), ink = pdHex(b.color, '#ffffff');
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('width', '100%'); svg.setAttribute('height', '100%'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', pdChartText(e));
  const el = (n, a, t) => { const x = document.createElementNS(NS, n); for (const [k, v] of Object.entries(a)) x.setAttribute(k, typeof v === 'number' ? String(Math.round(v * 100) / 100) : v); if (t !== undefined) x.textContent = t; svg.appendChild(x); return x; };
  const cx = pdChartNode.cx ||= document.createElement('canvas').getContext('2d'), fam = b.font || '"Segoe UI", Arial, sans-serif', wide = (t, s = S, w = b.bold ? 700 : 400) => { cx.font = `${w} ${s}px ${fam}`; return cx.measureText(t).width; };
  const cut = (t, max, s = S, w) => { if (wide(t, s, w) <= max) return t; let n = t.length; while (n > 1 && wide(t.slice(0, n) + '…', s, w) > max) n--; return t.slice(0, n) + '…'; };
  const text = (x, y, t, a = {}) => el('text', {x, y, 'font-size': S, fill: ink, ...a}, t), colour = i => pdHex(D.series[i] && D.series[i].color) || PD_SERIES[i % PD_SERIES.length], f = v => pdFmt(v, e);
  let x0 = pad, y0 = pad, x1 = W - pad, y1 = H - pad;
  if (e.title) { const s = S * 1.25; text(x0, y0 + s * 0.95, cut(e.title, x1 - x0, s, 700), {'font-size': s, 'font-weight': 700, 'data-t': 'title'}); y0 += s * 1.65; }
  const all = D.series.flatMap(s => s.values).filter(v => v !== null);
  if (!all.length) { text((x0 + x1) / 2, (y0 + y1) / 2, 'No numbers yet', {'text-anchor': 'middle', opacity: 0.6}); return svg; }
  if (e.kind === 'goal') {   // one number against its goal: a bar on a track of the same colour
    const v = D.series[0].values.find(x => x !== null) || 0, goal = e.goal || 1, k = Math.max(0, Math.min(1, v / goal)), c = colour(0), of = `${Math.round(v / goal * 100)}% of ${f(e.goal)}`,
      need = (wide(f(v), S * 2.2, 700) + S + wide(of)) / (x1 - x0), tall = S * (2.75 + 1.3 + (D.labels[0] ? 1.6 : 0)) / (y1 - y0), q = 1 / Math.max(1, need, tall), s = S * q, big = s * 2.2, h = Math.max(6, s * 1.3), y = y0 + big * 1.25;
    text(x0, y0 + big * 0.85, f(v), {'font-size': big, 'font-weight': 700}); text(x1, y0 + big * 0.85, of, {'text-anchor': 'end', 'font-size': s});
    el('rect', {x: x0, y, width: x1 - x0, height: h, rx: h / 2, fill: c, 'fill-opacity': 0.25}); if (k > 0) el('rect', {x: x0, y, width: Math.max(h, (x1 - x0) * k), height: h, rx: h / 2, fill: c, 'data-v': v});
    if (D.labels[0]) text(x0, y + h + s * 1.2, cut(D.labels[0], x1 - x0, s), {'font-size': s}); return svg;
  }
  if (e.kind === 'pie') {   // parts of a whole: the first series; what is beyond the sixth part is added together as Other
    let l = D.labels.map((n, i) => ({n, v: Math.max(0, D.series[0].values[i] || 0)})).filter(x => x.v > 0); if (l.length > 6) l = [...l.slice(0, 5), {n: 'Other', v: l.slice(5).reduce((s, x) => s + x.v, 0)}];
    const sum = l.reduce((s, x) => s + x.v, 0); if (!sum) { text((x0 + x1) / 2, (y0 + y1) / 2, 'No numbers yet', {'text-anchor': 'middle', opacity: 0.6}); return svg; }
    const R = Math.max(4, Math.min((y1 - y0) / 2, (x1 - x0) * 0.25)), mx = x0 + R, my = (y0 + y1) / 2, gap = Math.max(1, S * 0.07); let a = -Math.PI / 2;
    l.forEach((p, i) => { const a2 = a + p.v / sum * Math.PI * 2, P = (r, t) => `${(mx + r * Math.cos(t)).toFixed(2)} ${(my + r * Math.sin(t)).toFixed(2)}`, big = a2 - a > Math.PI ? 1 : 0, r = R * 0.56, g1 = l.length > 1 ? gap / R : 0, g2 = l.length > 1 ? gap / r : 0, z = l.length > 1 ? 0 : 1e-4;
      if (a2 - a > g2 * 2) el('path', {d: `M${P(R, a + g1)} A${R} ${R} 0 ${big} 1 ${P(R, a2 - g1 - z)} L${P(r, a2 - g2 - z)} A${r} ${r} 0 ${big} 0 ${P(r, a + g2)} Z`, fill: PD_SERIES[i % PD_SERIES.length], 'data-v': p.v}); a = a2; });
    const lh = Math.min(S * 1.6, (y1 - y0) / l.length), lx = mx + R + S, rt = p => `${e.values ? f(p.v) + ' · ' : ''}${Math.round(p.v / sum * 100)}%`, need = Math.max(...l.map(p => wide(p.n || '–') + wide(rt(p), S, 700))) + S * 1.9, s = Math.min(S, lh * 0.8, Math.max(S * 0.5, S * (x1 - lx) / need)); let ly = my - lh * l.length / 2 + lh / 2;
    l.forEach((p, i) => { const right = rt(p), rw = wide(right, s, 700); el('rect', {x: lx, y: ly - s * 0.36, width: s * 0.72, height: s * 0.72, rx: s * 0.14, fill: PD_SERIES[i % PD_SERIES.length]});
      text(lx + s * 1.1, ly + s * 0.35, cut(p.n || '–', x1 - lx - s * 1.8 - rw, s), {'font-size': s}); text(x1, ly + s * 0.35, right, {'font-size': s, 'font-weight': 700, 'text-anchor': 'end'}); ly += lh; });
    return svg;
  }
  // columns, bars and lines: names of the series above when there is more than one, then the axis
  const many = D.series.length > 1; let sm = S * 0.85;
  if (many) { const ws = D.series.map((s, i) => wide(s.name || 'Series ' + (i + 1), sm) + sm * 2.4), total = ws.reduce((a, c) => a + c, 0), k = Math.min(1, (x1 - x0) / total); let x = x0; const s2 = sm * k;
    D.series.forEach((s, i) => { el('rect', {x, y: y0 + s2 * 0.2, width: s2 * 0.75, height: s2 * 0.75, rx: s2 * 0.15, fill: colour(i)}); text(x + s2 * 1.1, y0 + s2 * 0.88, s.name || 'Series ' + (i + 1), {'font-size': s2}); x += ws[i] * k; }); y0 += sm * 1.9; }
  const ticks = pdTicks(Math.min(...all), Math.max(...all)), lo = ticks[0], hi = ticks[ticks.length - 1], direct = !many && e.values, n = D.labels.length, grid = (a) => el('line', {stroke: ink, 'stroke-opacity': 0.22, 'stroke-width': Math.max(1, S * 0.05), ...a}), base = a => el('line', {stroke: ink, 'stroke-opacity': 0.6, 'stroke-width': Math.max(1, S * 0.07), ...a});
  if (e.kind === 'bar') {
    const lmax = Math.max(1, ...D.labels.map(l => wide(l))), lw = Math.min((x1 - x0) * 0.42, lmax + S * 0.6), ln = Math.max(S * 0.6, Math.min(S, S * (lw - S * 0.5) / lmax)), vw = direct ? Math.max(...all.map(v => wide(f(v), S, 700))) + S * 0.5 : 0, bx0 = x0 + lw + (direct && lo < 0 ? vw : 0), bx1 = x1 - (direct ? vw : wide(f(hi), sm) / 2), by1 = y1 - (direct ? 0 : sm * 1.5), X = v => bx0 + (v - lo) / (hi - lo) * (bx1 - bx0), band = (by1 - y0) / n, th = Math.min(band * 0.68, S * 2.4) / D.series.length, s = Math.min(S, band * 0.8);
    if (!direct) for (const t of ticks) { grid({x1: X(t), x2: X(t), y1: y0, y2: by1}); text(X(t), y1 - sm * 0.2, f(t), {'font-size': sm, 'text-anchor': 'middle', opacity: 0.8}); }
    D.labels.forEach((l, i) => { const m = y0 + band * (i + 0.5); text(x0 + lw - S * 0.5, m + s * 0.35, cut(l, lw - S * 0.5, Math.min(s, ln)), {'font-size': Math.min(s, ln), 'text-anchor': 'end'});
      D.series.forEach((q, j) => { const v = q.values[i]; if (v === null) return; const y = m - th * D.series.length / 2 + th * j; el('path', {d: pdBarPath(X(0), y + th * 0.04, X(v) - X(0), th * 0.92, 'x'), fill: colour(j), 'data-v': v}); if (direct) text(X(v) + (v < 0 ? -1 : 1) * S * 0.3, m + s * 0.35, f(v), {'font-size': s, 'font-weight': 700, 'text-anchor': v < 0 ? 'end' : 'start'}); }); });
    base({x1: X(0), x2: X(0), y1: y0, y2: by1}); return svg;
  }
  const aw = direct && e.kind === 'column' ? 0 : Math.max(...ticks.map(t => wide(f(t), sm))) + sm * 0.6, by0 = y0 + (direct ? S * 1.2 : sm * 0.5), by1 = y1 - S * 1.6 - (direct && lo < 0 ? S : 0), px0 = x0 + aw, band = (x1 - px0) / n, Y = v => by1 - (v - lo) / (hi - lo) * (by1 - by0), mid = i => px0 + band * (i + 0.5);
  if (aw) for (const t of ticks) { grid({x1: px0, x2: x1, y1: Y(t), y2: Y(t)}); text(px0 - sm * 0.5, Y(t) + sm * 0.35, f(t), {'font-size': sm, 'text-anchor': 'end', opacity: 0.8}); }
  const ls = Math.min(S, Math.max(S * 0.6, S * band * 0.94 / Math.max(1, ...D.labels.map(l => wide(l)))));   // the labels as large as the widest allows
  D.labels.forEach((l, i) => text(mid(i), y1 - S * 0.3, cut(l, band * 0.96, ls), {'font-size': ls, 'text-anchor': 'middle'}));
  if (e.kind === 'column') { const th = Math.min(band * 0.68, S * 3.2 * Math.sqrt(D.series.length)) / D.series.length, vs = Math.min(S, S * band * 0.94 / Math.max(1, ...all.map(v => wide(f(v), S, 700))));
    D.series.forEach((q, j) => q.values.forEach((v, i) => { if (v === null) return; const x = mid(i) - th * D.series.length / 2 + th * j; el('path', {d: pdBarPath(x + th * 0.04, Y(0), th * 0.92, Y(v) - Y(0), 'y'), fill: colour(j), 'data-v': v}); if (direct) text(mid(i), v < 0 ? Y(v) + vs : Y(v) - vs * 0.35, f(v), {'font-size': vs, 'font-weight': 700, 'text-anchor': 'middle'}); }));
  } else D.series.forEach((q, j) => { let d = '', on = false; q.values.forEach((v, i) => { if (v === null) { on = false; return; } d += `${on ? 'L' : 'M'}${mid(i).toFixed(1)} ${Y(v).toFixed(1)} `; on = true; });
    el('path', {d, fill: 'none', stroke: colour(j), 'stroke-width': Math.max(2, S * 0.14), 'stroke-linejoin': 'round', 'stroke-linecap': 'round'}); q.values.forEach((v, i) => { if (v === null) return; el('circle', {cx: mid(i), cy: Y(v), r: Math.max(3, S * 0.2), fill: colour(j), 'data-v': v}); if (direct && (n <= 6 || i === n - 1 || i === 0)) text(mid(i), Y(v) - S * 0.5, f(v), {'font-weight': 700, 'text-anchor': 'middle'}); }); });
  base({x1: px0, x2: x1, y1: Y(0), y2: Y(0)}); return svg;
}
// A bar from the base line: square there, rounded at the end of the value. len may be negative.
function pdBarPath(x, y, w, h, axis){
  const len = axis === 'x' ? w : h, th = axis === 'x' ? h : w, r = Math.min(Math.abs(len), th / 2, th * 0.16), s = Math.sign(len) || 1, n = v => v.toFixed(2);
  return axis === 'x' ? `M${n(x)} ${n(y)} H${n(x + len - s * r)} Q${n(x + len)} ${n(y)} ${n(x + len)} ${n(y + r)} V${n(y + th - r)} Q${n(x + len)} ${n(y + th)} ${n(x + len - s * r)} ${n(y + th)} H${n(x)} Z`
    : `M${n(x)} ${n(y)} V${n(y + len - s * r)} Q${n(x)} ${n(y + len)} ${n(x + r)} ${n(y + len)} H${n(x + th - r)} Q${n(x + th)} ${n(y + len)} ${n(x + th)} ${n(y + len - s * r)} V${n(y)} Z`;
}
/* Movement: an element's inside is moved, so its own place, turn and opacity stay as they are. */
function pdAnimFrames(e, x, way, canvas){
  let away;
  if (x.kind === 'fade') away = {opacity: 0};
  else if (x.kind === 'zoom') away = {opacity: 0, transform: way === 'in' ? 'scale(.6)' : 'scale(1.35)'};
  else { const r = Math.hypot(e.w, e.h) / 2, mx = e.x + e.w / 2, my = e.y + e.h / 2, D = {left: [-(mx + r), 0], right: [canvas.w - mx + r, 0], up: [0, -(my + r)], down: [0, canvas.h - my + r]}[x.dir] || [-(mx + r), 0];   // from (or to) beyond that edge of the slide
    const a = -(+e.rot || 0) * Math.PI / 180, dx = D[0] * Math.cos(a) - D[1] * Math.sin(a), dy = D[0] * Math.sin(a) + D[1] * Math.cos(a); away = {transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`}; }
  const home = {}; if ('opacity' in away) home.opacity = 1; if ('transform' in away) home.transform = 'none';
  return way === 'in' ? [away, home] : [home, away];
}
